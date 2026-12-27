import pathfindingConfig from "../../../shared-data/pathfinding.json";
import { BlockType } from "./BlockType";
import { OpenList } from "./OpenList";
import { PropType, isBlockingProp } from "./PropType";
import { VoxelGrid } from "./VoxelGrid";

export interface GridPos {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** How a route treats sand trails. Normal walkers ignore them; carriers use RequireTrail. */
export enum PathMode {
  /** Any walkable cell costs the same as before trails existed. */
  Any = 0,
  /** Trails are cheaper, but the search may cut across sand when that is shorter. */
  PreferTrail = 1,
  /** Only cells carrying a usable trail are entered (the starting cell is exempt). */
  RequireTrail = 2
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
  // Generation stamps avoid clearing grid-sized buffers on every search.
  private readonly gStamp: Uint16Array;
  private readonly closedStamp: Uint16Array;
  private searchGeneration = 0;
  private readonly open: OpenList;

  constructor(private readonly grid: VoxelGrid) {
    const cfg = pathfindingConfig;
    this.minStepCost = Math.min(
      cfg.walkStepCost, cfg.climbStepCost, cfg.trailWalkStepCost, cfg.trailClimbStepCost
    );
    this.gScore = new Int32Array(grid.totalCells);
    this.cameFrom = new Int32Array(grid.totalCells);
    this.gStamp = new Uint16Array(grid.totalCells);
    this.closedStamp = new Uint16Array(grid.totalCells);
    this.open = new OpenList(Math.min(grid.totalCells, 256));
  }

  /** Cell indices from start to goal inclusive, or null when there is no route. */
  public findPath(start: GridPos, goal: GridPos, mode: PathMode = PathMode.Any): Int32Array | null {
    if (!this.grid.isStandable(start.x, start.y, start.z)) return null;
    if (!this.grid.isStandable(goal.x, goal.y, goal.z)) return null;
    if (this.grid.hasBlockingProp(start.x, start.y, start.z)) return null;
    if (this.grid.hasBlockingProp(goal.x, goal.y, goal.z)) return null;

    if (mode === PathMode.RequireTrail) return this.search(start, goal, true, true);
    if (mode === PathMode.PreferTrail) return this.search(start, goal, false, true);
    return this.search(start, goal, false, false);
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

  private search(
    start: GridPos, goal: GridPos, trailOnly: boolean, useTrailCost: boolean
  ): Int32Array | null {
    this.searchGeneration++;
    if (this.searchGeneration > 0xffff) {
      this.searchGeneration = 1;
      this.gStamp.fill(0);
      this.closedStamp.fill(0);
    }
    const generation = this.searchGeneration;
    this.open.clear();

    const startIdx = this.grid.getIndex(start.x, start.y, start.z);
    const goalIdx = this.grid.getIndex(goal.x, goal.y, goal.z);
    this.gStamp[startIdx] = generation;
    this.gScore[startIdx] = 0;
    this.cameFrom[startIdx] = NONE;
    const startH = this.heuristic(start.x, start.z, goal);
    this.open.push(startIdx, startH, startH);

    while (this.open.count > 0) {
      const current = this.open.pop();
      if (this.closedStamp[current] === generation) continue;
      if (current === goalIdx) return this.reconstruct(goalIdx);
      this.closedStamp[current] = generation;
      this.expand(current, goal, trailOnly, useTrailCost, generation);
    }
    return null;
  }

  private expand(
    current: number, goal: GridPos, trailOnly: boolean, useTrailCost: boolean, generation: number
  ): void {
    const grid = this.grid;
    const x = grid.getX(current);
    const y = grid.getY(current);
    const z = grid.getZ(current);
    const g = this.gScore[current];
    const cfg = pathfindingConfig;

    for (let d = 0; d < DIR_X.length; d++) {
      const nx = x + DIR_X[d];
      const nz = z + DIR_Z[d];
      const h = this.heuristic(nx, nz, goal);

      for (let s = 0; s < STEP_DY.length; s++) {
        const dy = STEP_DY[s];
        const ny = y + dy;
        if (ny < 1 || ny >= grid.height) continue;
        // Cliff rock is never traversable, even across a zero or one level step.
        if (grid.blockType[grid.getIndex(nx, ny - 1, nz)] === BlockType.CliffRock) continue;
        if (!grid.canStep(x, y, z, nx, ny, nz)) continue;

        const nIdx = grid.getIndex(nx, ny, nz);
        // Trees and boulders occupy the cell they stand in: walkers must route around them.
        if (isBlockingProp(grid.propType[nIdx] as PropType)) continue;
        const onTrail = grid.isTrailIndex(nIdx);
        if (trailOnly && !onTrail) continue;

        let stepCost: number;
        if (useTrailCost && onTrail) {
          stepCost = dy === 0 ? cfg.trailWalkStepCost : cfg.trailClimbStepCost;
        } else {
          stepCost = dy === 0 ? cfg.walkStepCost : cfg.climbStepCost;
        }
        const gNew = g + stepCost;
        if (this.gStamp[nIdx] === generation && gNew >= this.gScore[nIdx]) continue;

        this.gStamp[nIdx] = generation;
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
