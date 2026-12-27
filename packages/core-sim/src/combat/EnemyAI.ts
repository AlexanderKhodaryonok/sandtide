import { BuildingManager } from "../economy/buildings/BuildingManager";
import { TownHall } from "../economy/buildings/TownHall";
import { BlockDamageCause, BlockEditor } from "../grid/BlockEditor";
import { isSolidBlock, BlockType } from "../grid/BlockType";
import { Pathfinder } from "../grid/Pathfinder";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { MoveStatus } from "../units/Walker";
import { CombatEvent, DamageCause } from "./CombatEvents";
import { distanceSq } from "./CombatTargets";
import { EnemyGoalKind, EnemySquad } from "./EnemySquad";
import { EnemyManager } from "./EnemyManager";
import { EnemySquadType } from "./EnemySquadTypes";
import { SiegeConfig } from "./SiegeConfig";
import { SquadCombat } from "./SquadCombat";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";
import { SquadManager } from "./SquadManager";

const SIDE_DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const STEP_DY: readonly number[] = [0, 1, -1];
const RETRY_TICKS = 20;

/** Moves hostile squads: musketeers towards the town hall, bombers towards walls. */
export class EnemyAI {
  constructor(
    private readonly grid: VoxelGrid,
    private readonly pathfinder: Pathfinder,
    private readonly enemyManager: EnemyManager,
    private readonly squadManager: SquadManager,
    private readonly buildings: BuildingManager,
    private readonly config: SiegeConfig,
    private readonly blockEditor: BlockEditor,
    private readonly combat: SquadCombat
  ) {}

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
      if (!this.chooseTownHallGoal(enemy)) {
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
      if (!this.chooseBomberGoal(enemy)) {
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
      return this.isBomberBlock(idx);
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

  /** Breadth-first search from the bomber to the nearest reachable solid block above ground. */
  private chooseBomberGoal(enemy: EnemySquad): boolean {
    const grid = this.grid;
    if (!grid.isStandable(enemy.x, enemy.y, enemy.z)) return this.chooseTownHallGoal(enemy);
    const visited = new Uint8Array(grid.totalCells);
    const queue = new Int32Array(grid.totalCells);
    let head = 0;
    let tail = 0;
    const start = grid.getIndex(enemy.x, enemy.y, enemy.z);
    queue[tail++] = start;
    visited[start] = 1;

    while (head < tail) {
      const idx = queue[head++];
      const x = grid.getX(idx);
      const y = grid.getY(idx);
      const z = grid.getZ(idx);
      for (let d = 0; d < SIDE_DIRS.length; d++) {
        const bx = x + SIDE_DIRS[d][0];
        const bz = z + SIDE_DIRS[d][1];
        if (y < 1 || !grid.isInBounds(bx, y, bz)) continue;
        if (this.isBomberBlock(grid.getIndex(bx, y, bz))) {
          enemy.aiGoalKind = EnemyGoalKind.Wall;
          enemy.aiTargetX = bx;
          enemy.aiTargetY = y;
          enemy.aiTargetZ = bz;
          enemy.aiStandX = x;
          enemy.aiStandY = y;
          enemy.aiStandZ = z;
          return true;
        }
      }
      for (let d = 0; d < SIDE_DIRS.length; d++) {
        const nx = x + SIDE_DIRS[d][0];
        const nz = z + SIDE_DIRS[d][1];
        for (let s = 0; s < STEP_DY.length; s++) {
          const ny = y + STEP_DY[s];
          if (!grid.canStep(x, y, z, nx, ny, nz)) continue;
          const nIdx = grid.getIndex(nx, ny, nz);
          if (visited[nIdx] !== 0) continue;
          visited[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      }
    }
    return this.chooseTownHallGoal(enemy);
  }

  /** Picks the nearest reachable standable cell around the town hall footprint. */
  private chooseTownHallGoal(enemy: EnemySquad): boolean {
    const townHall = this.buildings.townHall;
    if (townHall === null || !townHall.isAlive) return false;
    const size = townHall.def.size;
    let best: { x: number; y: number; z: number } | null = null;
    let bestLength = Infinity;
    const from = { x: enemy.x, y: enemy.y, z: enemy.z };
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= size; dz++) {
        for (let dx = -1; dx <= size; dx++) {
          if (dx >= 0 && dx < size && dz >= 0 && dz < size) continue;
          const x = townHall.x + dx;
          const y = townHall.y + dy;
          const z = townHall.z + dz;
          if (!this.grid.isStandable(x, y, z)) continue;
          const path = this.pathfinder.findPath(from, { x, y, z });
          if (path === null || path.length >= bestLength) continue;
          bestLength = path.length;
          best = { x, y, z };
        }
      }
    }
    if (best === null) return false;
    const target = this.nearestTownHallCell(townHall, best.x, best.y, best.z);
    enemy.aiGoalKind = EnemyGoalKind.TownHall;
    enemy.aiTargetX = target.x;
    enemy.aiTargetY = target.y;
    enemy.aiTargetZ = target.z;
    enemy.aiStandX = best.x;
    enemy.aiStandY = best.y;
    enemy.aiStandZ = best.z;
    return true;
  }

  /** Nearest cell of the town hall body to the given cell, used for blast range. */
  private nearestTownHallCell(
    townHall: TownHall, x: number, y: number, z: number
  ): { x: number; y: number; z: number } {
    const size = townHall.def.size;
    let best = { x: townHall.x, y: townHall.y, z: townHall.z };
    let bestDistance = Infinity;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dz = 0; dz < size; dz++) {
        for (let dx = 0; dx < size; dx++) {
          const cx = townHall.x + dx;
          const cy = townHall.y + dy;
          const cz = townHall.z + dz;
          const distance = distanceSq(x, y, z, cx, cy, cz);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { x: cx, y: cy, z: cz };
          }
        }
      }
    }
    return best;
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

  private isBomberBlock(idx: number): boolean {
    const grid = this.grid;
    if (grid.buildingId[idx] !== NO_BUILDING) return false;
    return isSolidBlock(grid.blockType[idx] as BlockType);
  }
}
