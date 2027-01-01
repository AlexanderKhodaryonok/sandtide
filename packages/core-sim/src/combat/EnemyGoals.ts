import { BuildingManager } from "../economy/buildings/BuildingManager";
import { TownHall } from "../economy/buildings/TownHall";
import { isSolidBlock, BlockType } from "../grid/BlockType";
import { Pathfinder } from "../grid/Pathfinder";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { distanceSq } from "./CombatTargets";
import { EnemyGoalKind, EnemySquad } from "./EnemySquad";

const SIDE_DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const STEP_DY: readonly number[] = [0, 1, -1];

/** Picks what hostile squads march to: bombers to the nearest wall block, everyone else to the town hall. */
export class EnemyGoals {
  constructor(
    private readonly grid: VoxelGrid,
    private readonly pathfinder: Pathfinder,
    private readonly buildings: BuildingManager
  ) {}

  /** Breadth-first search from the bomber to the nearest reachable solid block above ground. */
  public chooseBomberGoal(enemy: EnemySquad): boolean {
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
  public chooseTownHallGoal(enemy: EnemySquad): boolean {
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

  /** A solid block outside every building footprint: what bombers aim at. */
  public isBomberBlock(idx: number): boolean {
    const grid = this.grid;
    if (grid.buildingId[idx] !== NO_BUILDING) return false;
    return isSolidBlock(grid.blockType[idx] as BlockType);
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
}
