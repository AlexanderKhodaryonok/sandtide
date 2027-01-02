import { BuildingManager } from "../economy/buildings/BuildingManager";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { MoveStatus } from "../units/Walker";
import { WorldState } from "../world/WorldState";
import { distanceSqToRect } from "../world/FootprintMath";
import { CombatConfig } from "./CombatConfig";
import { CombatEvent } from "./CombatEvents";
import { EnemyGoalKind, EnemySquad } from "./EnemySquad";
import { EnemyGoals } from "./EnemyGoals";
import { EnemyManager } from "./EnemyManager";
import { EnemySquadType } from "./EnemySquadTypes";
import { SquadCombat } from "./SquadCombat";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";

const RETRY_TICKS = 20;

/** Moves hostile squads to reachable building or natural-object goals. */
export class EnemyAI {
  private readonly goals: EnemyGoals;

  constructor(
    world: WorldState,
    objects: NaturalObjectManager,
    pathfinder: HeightmapPathfinder,
    private readonly enemyManager: EnemyManager,
    buildings: BuildingManager,
    private readonly config: CombatConfig,
    private readonly combat: SquadCombat
  ) {
    this.goals = new EnemyGoals(world, objects, pathfinder, buildings);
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
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall && this.isAtGoal(enemy)) return;
    if (enemy.aiGoalKind !== EnemyGoalKind.TownHall || !this.goals.isTargetValid(enemy)) {
      if (tick < enemy.aiNextThinkTick) return;
      if (!this.goals.chooseTownHallGoal(enemy)) {
        enemy.aiNextThinkTick = tick + RETRY_TICKS;
        return;
      }
    }
    this.moveToStandCell(enemy, tickMs, tick);
  }

  private stepBomber(enemy: EnemySquad, tickMs: number, tick: number, events: CombatEvent[]): void {
    if (enemy.aiGoalKind !== EnemyGoalKind.None && !this.goals.isTargetValid(enemy)) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      enemy.aiTargetId = -1;
      if (enemy.isMoving) enemy.displaceTo(enemy.x, enemy.z);
    }
    if (enemy.aiGoalKind === EnemyGoalKind.None) {
      if (tick < enemy.aiNextThinkTick) return;
      if (!this.goals.chooseBomberGoal(enemy)) {
        enemy.aiNextThinkTick = tick + RETRY_TICKS;
        return;
      }
    }
    if (this.inBlastRange(enemy)) {
      this.pushEvents(events, this.combat.explodeBomber(
        enemy, this.config.bomber.blastRadiusCells, this.config.bomber.damage
      ));
      return;
    }
    if (enemy.isMoving) {
      enemy.step(tickMs);
      return;
    }
    this.moveToStandCell(enemy, tickMs, tick);
  }

  private moveToStandCell(enemy: EnemySquad, tickMs: number, tick: number): void {
    const goalX = enemy.aiStandX;
    const goalZ = enemy.aiStandZ;
    if (goalX < 0 || goalZ < 0) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      return;
    }
    if (enemy.x === goalX && enemy.z === goalZ) {
      if (enemy.type === EnemySquadType.Bombers) enemy.aiGoalKind = EnemyGoalKind.None;
      return;
    }
    const status = enemy.orderMove(goalX, goalZ, this.facingTo(enemy, goalX, goalZ));
    if (status === MoveStatus.Rejected) {
      enemy.aiGoalKind = EnemyGoalKind.None;
      enemy.aiTargetId = -1;
      enemy.aiNextThinkTick = tick + RETRY_TICKS;
      return;
    }
    if (status !== MoveStatus.Arrived) enemy.step(tickMs);
  }

  private inBlastRange(enemy: EnemySquad): boolean {
    if (enemy.aiGoalKind === EnemyGoalKind.None) return false;
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall && this.combat.enemyAtTownHall(enemy)) return true;
    const target = this.goals.targetFootprint(enemy);
    if (target === null) return false;
    const radius = this.config.bomber.blastRadiusCells;
    const distance = distanceSqToRect(
      enemy.x, enemy.z, target.x, target.z, target.width, target.depth
    );
    return distance <= radius * radius + 1e-9;
  }

  private isAtGoal(enemy: EnemySquad): boolean {
    return enemy.x === enemy.aiStandX && enemy.z === enemy.aiStandZ;
  }

  private facingTo(enemy: EnemySquad, x: number, z: number): SquadFacing {
    return squadFacingFromVector(x - enemy.x, z - enemy.z) ?? enemy.facing;
  }

  private pushEvents(target: CombatEvent[], added: readonly CombatEvent[]): void {
    for (let i = 0; i < added.length; i++) target.push(added[i]);
  }
}
