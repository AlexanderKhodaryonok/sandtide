import { BuildingManager } from "../economy/buildings/BuildingManager";
import { BlockDamageCause, BlockEditor } from "../grid/BlockEditor";
import { Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { MoveStatus } from "../units/Walker";
import { CombatEvent, DamageCause } from "./CombatEvents";
import { distanceSq } from "./CombatTargets";
import { EnemyGoalKind, EnemySquad } from "./EnemySquad";
import { EnemyGoals } from "./EnemyGoals";
import { EnemyManager } from "./EnemyManager";
import { EnemySquadType } from "./EnemySquadTypes";
import { SiegeConfig } from "./SiegeConfig";
import { SquadCombat } from "./SquadCombat";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";
import { SquadManager } from "./SquadManager";

const RETRY_TICKS = 20;

/** Moves hostile squads: musketeers towards the town hall, bombers towards walls. Goals are picked by EnemyGoals. */
export class EnemyAI {
  private readonly goals: EnemyGoals;

  constructor(
    private readonly grid: VoxelGrid,
    pathfinder: Pathfinder,
    private readonly enemyManager: EnemyManager,
    private readonly squadManager: SquadManager,
    private readonly buildings: BuildingManager,
    private readonly config: SiegeConfig,
    private readonly blockEditor: BlockEditor,
    private readonly combat: SquadCombat
  ) {
    this.goals = new EnemyGoals(grid, pathfinder, buildings);
  }

  public step(tickMs: number, tick: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    const enemies = this.enemyManager.getAll().slice();
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive || this.enemyManager.get(enemy.id) === null) continue;
      if (enemy.type === EnemySquadType.Bombers) this.stepBomber(enemy, tickMs, tick, events);
      else this.stepMusketeer(enemy, tickMs, tick);
    }
    return events;
  }

  private stepMusketeer(enemy: EnemySquad, tickMs: number, tick: number): void {
    if (this.combat.rangedTargetFor(enemy) !== null || this.combat.enemyAtTownHall(enemy)) return;
    if (enemy.isMoving) {
      enemy.step(tickMs);
      return;
    }
    if (this.hasTownHallGoal(enemy) && this.isAtGoal(enemy)) return;
    if (!this.hasTownHallGoal(enemy)) {
      if (tick < enemy.aiNextThinkTick) return;
      if (!this.goals.chooseTownHallGoal(enemy)) {
        enemy.aiNextThinkTick = tick + RETRY_TICKS;
        return;
      }
    }
    const goal = this.standCell(enemy);
    if (goal === null) return;
    const status = enemy.orderMove(goal.x, goal.y, goal.z, this.facingTo(enemy, goal.x, goal.z));
    if (status === MoveStatus.Rejected) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      enemy.aiNextThinkTick = tick + RETRY_TICKS;
      return;
    }
    if (status !== MoveStatus.Arrived) enemy.step(tickMs);
  }

  private stepBomber(enemy: EnemySquad, tickMs: number, tick: number, events: CombatEvent[]): void {
    if (!this.bomberTargetValid(enemy)) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      if (enemy.isMoving) enemy.displaceTo(enemy.x, enemy.y, enemy.z);
    }
    if (enemy.aiGoalKind === EnemyGoalKind.None) {
      if (tick < enemy.aiNextThinkTick) return;
      if (!this.goals.chooseBomberGoal(enemy)) {
        enemy.aiNextThinkTick = tick + RETRY_TICKS;
        return;
      }
    }
    if (this.inBlastRange(enemy)) {
      this.detonate(enemy, events);
      return;
    }
    if (enemy.isMoving) {
      enemy.step(tickMs);
      return;
    }
    const goal = this.standCell(enemy);
    if (goal === null) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      return;
    }
    if (enemy.x === goal.x && enemy.y === goal.y && enemy.z === goal.z) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      return;
    }
    const status = enemy.orderMove(goal.x, goal.y, goal.z, this.facingTo(enemy, goal.x, goal.z));
    if (status === MoveStatus.Rejected) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      enemy.aiNextThinkTick = tick + RETRY_TICKS;
      return;
    }
    if (status !== MoveStatus.Arrived) enemy.step(tickMs);
  }

  private bomberTargetValid(enemy: EnemySquad): boolean {
    if (enemy.aiGoalKind === EnemyGoalKind.Wall) {
      if (enemy.aiTargetY < 1) return false;
      const idx = this.grid.getIndex(enemy.aiTargetX, enemy.aiTargetY, enemy.aiTargetZ);
      return this.goals.isBomberBlock(idx);
    }
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall) {
      const townHall = this.buildings.townHall;
      return townHall !== null && townHall.isAlive;
    }
    return false;
  }

  private inBlastRange(enemy: EnemySquad): boolean {
    if (enemy.aiGoalKind === EnemyGoalKind.None) return false;
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall && this.combat.enemyAtTownHall(enemy)) return true;
    const radius = this.config.bomber.blastRadiusCells;
    return distanceSq(enemy.x, enemy.y, enemy.z, enemy.aiTargetX, enemy.aiTargetY, enemy.aiTargetZ)
      <= radius * radius + 1e-9;
  }

  private detonate(enemy: EnemySquad, events: CombatEvent[]): void {
    const fallbackTownHall = enemy.aiGoalKind === EnemyGoalKind.TownHall;
    this.blockEditor.applyExplosion(
      enemy.x, enemy.y, enemy.z,
      this.config.bomber.blastRadiusCells, this.config.bomber.blockDamage, BlockDamageCause.Explosion
    );
    events.push({
      type: "BOMB_EXPLODED",
      enemyId: enemy.id,
      x: enemy.x, y: enemy.y, z: enemy.z,
      radius: this.config.bomber.blastRadiusCells,
      hitTownHall: fallbackTownHall
    });
    if (fallbackTownHall) events.push(...this.combat.damageTownHall(this.config.bomber.blockDamage));
    enemy.killAll();
    const destroyed = this.enemyManager.destroy(enemy.id, DamageCause.Bomb);
    if (destroyed !== null) events.push(destroyed);
  }

  private hasTownHallGoal(enemy: EnemySquad): boolean {
    return enemy.aiGoalKind === EnemyGoalKind.TownHall && enemy.aiStandX >= 0;
  }

  private isAtGoal(enemy: EnemySquad): boolean {
    return enemy.x === enemy.aiStandX && enemy.y === enemy.aiStandY && enemy.z === enemy.aiStandZ;
  }

  private standCell(enemy: EnemySquad): { x: number; y: number; z: number } | null {
    if (enemy.aiStandX < 0) return null;
    return { x: enemy.aiStandX, y: enemy.aiStandY, z: enemy.aiStandZ };
  }

  private facingTo(enemy: EnemySquad, x: number, z: number): SquadFacing {
    return squadFacingFromVector(x - enemy.x, z - enemy.z) ?? enemy.facing;
  }
}
