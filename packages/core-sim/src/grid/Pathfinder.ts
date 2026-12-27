import pathfindingConfig from "../../../shared-data/pathfinding.json";
import { OpenList } from "./OpenList";
import { VoxelGrid } from "./VoxelGrid";

export interface GridPos {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

// Neighbours are always tried in this order: 4 horizontal directions, each on the
// same level, then one level up (climb), then one level down (descend).
const DIR_X: readonly number[] = [1, -1, 0, 0];
const DIR_Z: readonly number[] = [0, 0, 1, -1];
const STEP_DY: readonly number[] = [0, 1, -1];
const NONE = -1;

/**
 * A* over the surfaces of a VoxelGrid. Step costs are positive integers from
 * shared-data/pathfinding.json. The result depends only on the grid contents:
 * no randomness, no time, and working buffers are reset before every search.
 */
export class Pathfinder {
  private readonly minStepCost: number;
  private readonly gScore: Int32Array;
  private readonly cameFrom: Int32Array;
  private readonly closed: Uint8Array;
  private readonly open: OpenList;

  constructor(private readonly grid: VoxelGrid) {
    this.minStepCost = Math.min(pathfindingConfig.walkStepCost, pathfindingConfig.climbStepCost);
    this.gScore = new Int32Array(grid.totalCells);
    this.cameFrom = new Int32Array(grid.totalCells);
    this.closed = new Uint8Array(grid.totalCells);
    this.open = new OpenList(grid.totalCells);
  }

  /** Cell indices from start to goal inclusive, or null when there is no route. */
  public findPath(start: GridPos, goal: GridPos): Int32Array | null {
    if (!this.grid.isStandable(start.x, start.y, start.z)) return null;
    if (!this.grid.isStandable(goal.x, goal.y, goal.z)) return null;

    this.gScore.fill(NONE);
    this.cameFrom.fill(NONE);
    this.closed.fill(0);
    this.open.clear();

    const startIdx = this.grid.getIndex(start.x, start.y, start.z);
    const goalIdx = this.grid.getIndex(goal.x, goal.y, goal.z);
    this.gScore[startIdx] = 0;
    const startH = this.heuristic(start.x, start.z, goal);
    this.open.push(startIdx, startH, startH);

    while (this.open.count > 0) {
      const current = this.open.pop();
      if (this.closed[current] === 1) continue;
      if (current === goalIdx) return this.reconstruct(goalIdx);
      this.closed[current] = 1;
      this.expand(current, goal);
    }
    return null;
  }

  /**
   * Checks that a route can still be walked with the grid in its current state
   * (a plank may have eroded or collapsed since the route was built).
   * Returns the index of the first cell that cannot be reached, or -1 when the
   * whole route is legal.
   */
  public validatePath(path: Int32Array): number {
    let fromX = 0;
    let fromY = 0;
    let fromZ = 0;
    for (let i = 0; i < path.length; i++) {
      const idx = path[i];
      if (idx < 0 || idx >= this.grid.totalCells) return i;

      const x = this.grid.getX(idx);
      const y = this.grid.getY(idx);
      const z = this.grid.getZ(idx);
      if (!this.grid.isStandable(x, y, z)) return i;
      if (i > 0 && !this.grid.canStep(fromX, fromY, fromZ, x, y, z)) return i;

      fromX = x;
      fromY = y;
      fromZ = z;
    }
    return -1;
  }

  private expand(current: number, goal: GridPos): void {
    const x = this.grid.getX(current);
    const y = this.grid.getY(current);
    const z = this.grid.getZ(current);
    const g = this.gScore[current];

    for (let d = 0; d < DIR_X.length; d++) {
      const nx = x + DIR_X[d];
      const nz = z + DIR_Z[d];
      const h = this.heuristic(nx, nz, goal);

      for (let s = 0; s < STEP_DY.length; s++) {
        const dy = STEP_DY[s];
        const ny = y + dy;
        if (!this.grid.canStep(x, y, z, nx, ny, nz)) continue;

        const nIdx = this.grid.getIndex(nx, ny, nz);
        const gNew = g + (dy === 0 ? pathfindingConfig.walkStepCost : pathfindingConfig.climbStepCost);
        const gOld = this.gScore[nIdx];
        if (gOld !== NONE && gNew >= gOld) continue;

        this.gScore[nIdx] = gNew;
        this.cameFrom[nIdx] = current;
        this.open.push(nIdx, gNew + h, h);
      }
    }
  }

  // Manhattan distance in the horizontal plane: every step moves exactly one cell
  // sideways and costs at least minStepCost, so the estimate never overestimates.
  private heuristic(x: number, z: number, goal: GridPos): number {
    return (Math.abs(x - goal.x) + Math.abs(z - goal.z)) * this.minStepCost;
  }

  private reconstruct(goalIdx: number): Int32Array {
    let length = 1;
    for (let idx = goalIdx; this.cameFrom[idx] !== NONE; idx = this.cameFrom[idx]) {
      length++;
    }

    const path = new Int32Array(length);
    let idx = goalIdx;
    for (let i = length - 1; i >= 0; i--) {
      path[i] = idx;
      idx = this.cameFrom[idx];
    }
    return path;
  }
}
