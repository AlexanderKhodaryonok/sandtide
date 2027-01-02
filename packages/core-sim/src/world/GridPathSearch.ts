import { OpenList } from "../grid/OpenList";

export interface CellPredicate {
  (flat: number): boolean;
}

export interface CellMovePredicate {
  (fromFlat: number, toFlat: number): boolean;
}

export interface CellCostFunction {
  (fromFlat: number, toFlat: number): number;
}

const DIR_X: readonly number[] = [1, -1, 0, 0];
const DIR_Z: readonly number[] = [0, 0, 1, -1];
const NONE = -1;

/**
 * Deterministic cell A* over flat x/z indices. Ties resolve by f, h and flat index.
 * Working buffers are reused through generation stamps.
 */
export class GridPathSearch {
  private readonly gScore: Int32Array;
  private readonly cameFrom: Int32Array;
  private readonly gStamp: Uint16Array;
  private readonly closedStamp: Uint16Array;
  private readonly open: OpenList;
  private generation = 0;

  constructor(
    private readonly width: number,
    private readonly depth: number,
    totalCells: number
  ) {
    this.gScore = new Int32Array(totalCells);
    this.cameFrom = new Int32Array(totalCells);
    this.gStamp = new Uint16Array(totalCells);
    this.closedStamp = new Uint16Array(totalCells);
    this.open = new OpenList(Math.min(totalCells, 256));
  }

  public find(
    startFlat: number, goalFlat: number,
    canEnter: CellPredicate, canMove: CellMovePredicate,
    stepCost: CellCostFunction, minStepCost: number
  ): Int32Array | null {
    if (
      startFlat < 0 || goalFlat < 0 ||
      startFlat >= this.gScore.length || goalFlat >= this.gScore.length
    ) return null;
    if (!canEnter(startFlat) || !canEnter(goalFlat)) return null;
    this.nextGeneration();
    const generation = this.generation;
    this.open.clear();
    this.gStamp[startFlat] = generation;
    this.gScore[startFlat] = 0;
    this.cameFrom[startFlat] = NONE;
    const startH = this.heuristic(startFlat, goalFlat, minStepCost);
    this.open.push(startFlat, startH, startH);
    while (this.open.count > 0) {
      const current = this.open.pop();
      if (this.closedStamp[current] === generation) continue;
      if (current === goalFlat) return this.reconstruct(goalFlat);
      this.closedStamp[current] = generation;
      this.expand(current, goalFlat, generation, canEnter, canMove, stepCost, minStepCost);
    }
    return null;
  }

  public validate(
    path: Int32Array, canEnter: CellPredicate, canMove: CellMovePredicate
  ): number {
    for (let i = 0; i < path.length; i++) {
      const flat = path[i];
      if (flat < 0 || flat >= this.gScore.length || !canEnter(flat)) return i;
      if (i > 0 && !canMove(path[i - 1], flat)) return i;
    }
    return -1;
  }

  private nextGeneration(): void {
    this.generation++;
    if (this.generation > 0xffff) {
      this.generation = 1;
      this.gStamp.fill(0);
      this.closedStamp.fill(0);
    }
  }

  private expand(
    current: number, goalFlat: number, generation: number,
    canEnter: CellPredicate, canMove: CellMovePredicate,
    stepCost: CellCostFunction, minStepCost: number
  ): void {
    const x = current % this.width;
    const z = (current / this.width) | 0;
    const g = this.gScore[current];
    for (let d = 0; d < 4; d++) {
      const nx = x + DIR_X[d];
      const nz = z + DIR_Z[d];
      if (nx < 0 || nz < 0 || nx >= this.width || nz >= this.depth) continue;
      const next = nx + nz * this.width;
      if (!canEnter(next) || !canMove(current, next)) continue;
      if (this.closedStamp[next] === generation) continue;
      const gNew = g + stepCost(current, next);
      if (this.gStamp[next] === generation && gNew >= this.gScore[next]) continue;
      this.gStamp[next] = generation;
      this.gScore[next] = gNew;
      this.cameFrom[next] = current;
      const h = this.heuristic(next, goalFlat, minStepCost);
      this.open.push(next, gNew + h, h);
    }
  }

  private heuristic(fromFlat: number, goalFlat: number, minStepCost: number): number {
    const fx = fromFlat % this.width;
    const fz = (fromFlat / this.width) | 0;
    const gx = goalFlat % this.width;
    const gz = (goalFlat / this.width) | 0;
    return (Math.abs(fx - gx) + Math.abs(fz - gz)) * minStepCost;
  }

  private reconstruct(goalFlat: number): Int32Array {
    let length = 1;
    for (let idx = goalFlat; this.cameFrom[idx] !== NONE; idx = this.cameFrom[idx]) {
      length++;
    }
    const path = new Int32Array(length);
    let idx = goalFlat;
    for (let i = length - 1; i >= 0; i--) {
      path[i] = idx;
      idx = this.cameFrom[idx];
    }
    return path;
  }
}
