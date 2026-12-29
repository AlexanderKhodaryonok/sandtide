import { VoxelGrid } from "../../grid/VoxelGrid";

export enum CaneFarmerState {
  Idle = 0,
  MovingToPlant = 1,
  Planting = 2,
  MovingToHarvest = 3,
  Harvesting = 4,
  ReturningCrop = 5,
  ReturningHome = 6,
  Inside = 7
}

const MILLI_PER_CELL = 1000;

function abs(value: number): number {
  return value < 0 ? -value : value;
}

function axisStep(from: number, target: number, budget: number): number {
  const delta = target - from;
  if (delta === 0) return 0;
  const distance = abs(delta);
  const move = budget < distance ? budget : distance;
  return delta > 0 ? move : -move;
}

/**
 * Farm worker state and deterministic cell-path movement. Coordinates are kept in
 * thousandths of a cell so renders can interpolate between economy ticks while the
 * simulation only advances through step().
 */
export class CaneFarmer {
  public state: CaneFarmerState = CaneFarmerState.Idle;
  public carryingCrop: boolean = false;
  private xMilli: number;
  private yMilli: number;
  private zMilli: number;
  private prevXMilli: number;
  private prevYMilli: number;
  private prevZMilli: number;
  private pathValue: Int32Array = new Int32Array(0);
  /** Index of the path cell the worker is currently walking toward. */
  private nextPathIndex: number = 0;
  private readonly speedMilliPerTick: number;

  constructor(
    private readonly grid: VoxelGrid,
    speedCellsPerSec: number,
    tickMs: number,
    x: number, y: number, z: number
  ) {
    this.speedMilliPerTick = Math.max(
      1, Math.round(speedCellsPerSec * MILLI_PER_CELL * tickMs / 1000)
    );
    this.xMilli = x * MILLI_PER_CELL;
    this.yMilli = y * MILLI_PER_CELL;
    this.zMilli = z * MILLI_PER_CELL;
    this.prevXMilli = this.xMilli;
    this.prevYMilli = this.yMilli;
    this.prevZMilli = this.zMilli;
  }

  public get x(): number { return Math.round(this.xMilli / MILLI_PER_CELL); }
  public get y(): number { return Math.round(this.yMilli / MILLI_PER_CELL); }
  public get z(): number { return Math.round(this.zMilli / MILLI_PER_CELL); }
  public get path(): Int32Array { return this.pathValue; }
  public get pathIndex(): number { return this.nextPathIndex; }

  /** True while the worker is still walking toward a path cell. */
  public get isMoving(): boolean {
    return this.nextPathIndex < this.pathValue.length;
  }

  /** True when a path was assigned and the worker has reached its final cell. */
  public get hasArrivedPath(): boolean {
    return this.pathValue.length > 0 && this.nextPathIndex >= this.pathValue.length;
  }

  public hasPath(): boolean {
    return this.pathValue.length > 0;
  }

  /** Saves the tick-start position for render interpolation. */
  public beginTick(): void {
    this.prevXMilli = this.xMilli;
    this.prevYMilli = this.yMilli;
    this.prevZMilli = this.zMilli;
  }

  /** Assigns a route and starts with the first step after the starting cell. */
  public setPath(path: Int32Array): void {
    this.pathValue = path;
    this.nextPathIndex = path.length <= 1 ? path.length : 1;
  }

  public clearPath(): void {
    this.pathValue = new Int32Array(0);
    this.nextPathIndex = 0;
  }

  /** Moves along the assigned path by the configured speed for one economy tick. */
  public advance(): void {
    let budget = this.speedMilliPerTick;
    while (budget > 0 && this.nextPathIndex < this.pathValue.length) {
      const idx = this.pathValue[this.nextPathIndex];
      const tx = this.grid.getX(idx) * MILLI_PER_CELL;
      const ty = this.grid.getY(idx) * MILLI_PER_CELL;
      const tz = this.grid.getZ(idx) * MILLI_PER_CELL;
      const remaining = abs(tx - this.xMilli) + abs(ty - this.yMilli) + abs(tz - this.zMilli);
      const move = budget < remaining ? budget : remaining;
      if (move <= 0) {
        this.nextPathIndex++;
        continue;
      }
      const dx = axisStep(this.xMilli, tx, move);
      if (dx !== 0) {
        this.xMilli += dx;
      } else {
        const dy = axisStep(this.yMilli, ty, move);
        if (dy !== 0) {
          this.yMilli += dy;
        } else {
          this.zMilli += axisStep(this.zMilli, tz, move);
        }
      }
      budget -= move;
      if (this.xMilli === tx && this.yMilli === ty && this.zMilli === tz) {
        this.nextPathIndex++;
      }
    }
  }

  /** Continuous render position in cell units between the previous and current tick. */
  public renderX(progress: number): number { return this.renderAxis(this.prevXMilli, this.xMilli, progress); }
  public renderY(progress: number): number { return this.renderAxis(this.prevYMilli, this.yMilli, progress); }
  public renderZ(progress: number): number { return this.renderAxis(this.prevZMilli, this.zMilli, progress); }

  private renderAxis(previous: number, current: number, progress: number): number {
    const t = progress < 0 ? 0 : progress > 1 ? 1 : progress;
    return (previous + (current - previous) * t) / MILLI_PER_CELL;
  }
}
