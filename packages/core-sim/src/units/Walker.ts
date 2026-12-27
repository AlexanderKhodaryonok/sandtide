import unitsConfig from "../../../shared-data/units.json";
import { BlockType } from "../grid/BlockType";
import { GridPos, Pathfinder, PathMode } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";

const MS_PER_SECOND = 1000;

/** What became of a move order: when it was given, or in the tick that ended it. */
export enum MoveStatus {
  /** Nothing changed in this tick. */
  None = 0,
  /** The order was accepted and the unit set off. */
  Started = 1,
  /** The unit is standing on the goal. */
  Arrived = 2,
  /** The route became impassable and there was no other: the unit stopped where it was. */
  Blocked = 3,
  /** The order was refused: there is no route from the unit to the goal. */
  Rejected = 4
}

/** Time one cell takes with the walker's own movement profile. */
export interface WalkerSpeed {
  readonly walkMsPerCell: number;
  readonly climbMsPerCell: number;
}

/**
 * A unit that walks the surfaces of a VoxelGrid along Pathfinder routes. It moves
 * one cell per step, timed by the speed profile from shared-data/units.json. Where
 * it is inside the current step is stepElapsedMs / stepDurationMs; time only enters
 * through step(tickMs), so the result depends on the ticks alone.
 */
export class Walker {
  /** Cell the unit stands in: the last one it reached. While it walks, the one it is leaving. */
  public x: number;
  public y: number;
  public z: number;

  /** Cell the current step leads to. The same as x, y, z while the unit stands still. */
  public nextX: number;
  public nextY: number;
  public nextZ: number;

  /** Time already put into the current step and time the whole step takes. */
  public stepElapsedMs: number = 0;
  public stepDurationMs: number = 0;

  /** Goal of the latest move order. */
  public goalX: number;
  public goalY: number;
  public goalZ: number;

  /** How many times the unit has been put back on solid ground because its own gave way. */
  public respawnCount: number = 0;

  private path: Int32Array | null = null;
  private pathIndex: number = 0;
  private readonly walkMsPerCell: number;
  private readonly climbMsPerCell: number;
  private readonly pathMode: PathMode;
  private readonly spawnX: number;
  private readonly spawnY: number;
  private readonly spawnZ: number;

  constructor(
    protected readonly grid: VoxelGrid,
    protected readonly pathfinder: Pathfinder,
    spawn: GridPos,
    speed?: WalkerSpeed,
    pathMode: PathMode = PathMode.Any
  ) {
    this.walkMsPerCell = speed?.walkMsPerCell ??
      Math.round(MS_PER_SECOND / unitsConfig.carrier.walkSpeedCellsPerSec);
    this.climbMsPerCell = speed?.climbMsPerCell ??
      Math.round(MS_PER_SECOND / unitsConfig.carrier.climbSpeedCellsPerSec);
    this.pathMode = pathMode;

    this.spawnX = spawn.x;
    this.spawnY = spawn.y;
    this.spawnZ = spawn.z;
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.nextX = spawn.x;
    this.nextY = spawn.y;
    this.nextZ = spawn.z;
    this.goalX = spawn.x;
    this.goalY = spawn.y;
    this.goalZ = spawn.z;
  }

  public get isMoving(): boolean {
    return this.path !== null;
  }

  /** Share of the current step that is done, 0..1. Zero while the unit stands still. */
  public get stepProgress(): number {
    return this.stepDurationMs > 0 ? this.stepElapsedMs / this.stepDurationMs : 0;
  }

  /**
   * Orders the unit to the goal. A unit caught in the middle of a step finishes that
   * step first, so its new route starts at the cell it is entering.
   */
  public moveTo(x: number, y: number, z: number, mode?: PathMode): MoveStatus {
    const stepping = this.isMoving;
    const fromX = stepping ? this.nextX : this.x;
    const fromY = stepping ? this.nextY : this.y;
    const fromZ = stepping ? this.nextZ : this.z;
    const path = this.pathfinder.findPath(
      { x: fromX, y: fromY, z: fromZ }, { x, y, z }, mode ?? this.pathMode
    );
    if (path === null) return MoveStatus.Rejected;

    this.goalX = x;
    this.goalY = y;
    this.goalZ = z;
    if (stepping) {
      // path[0] is the cell the running step leads to; the new route carries on from there.
      this.path = path;
      this.pathIndex = 0;
      return MoveStatus.Started;
    }
    if (path.length === 1) return MoveStatus.Arrived;

    this.path = path;
    this.pathIndex = 1;
    this.startStep();
    return MoveStatus.Started;
  }

  /** Puts the unit on a cell at once, cancelling any route (knockback, wave, tests). */
  public displaceTo(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.goalX = x;
    this.goalY = y;
    this.goalZ = z;
    this.stop();
    this.nextX = x;
    this.nextY = y;
    this.nextZ = z;
  }

  /** Advances the unit by one tick. */
  public step(tickMs: number): MoveStatus {
    const path = this.path;
    if (!this.settle()) {
      // Nothing left to stand on in this column (the ground under the unit was dug away).
      this.respawn();
      return path !== null ? MoveStatus.Blocked : MoveStatus.None;
    }
    if (path === null) return MoveStatus.None;

    if (this.pathMode === PathMode.RequireTrail && !this.trailRouteIntact(path)) {
      // A trail cell on the way was erased: stop where the unit stands and look for
      // another trail route; when none exists it waits here until the trail returns.
      this.stop();
      return this.reroute();
    }

    if (!this.grid.canStep(this.x, this.y, this.z, this.nextX, this.nextY, this.nextZ)) {
      // The step became impossible while it was being made: a block appeared in front of
      // the unit or the ground shifted under it. Stand still and look for another way.
      this.stop();
      return this.reroute();
    }

    this.stepElapsedMs += tickMs;
    if (this.stepElapsedMs < this.stepDurationMs) return MoveStatus.None;

    // The step is done; the time left over counts towards the next one.
    this.stepElapsedMs -= this.stepDurationMs;
    this.x = this.nextX;
    this.y = this.nextY;
    this.z = this.nextZ;
    this.pathIndex++;
    if (this.pathIndex >= path.length) {
      this.stop();
      return MoveStatus.Arrived;
    }

    const nextIdx = path[this.pathIndex];
    const nextX = this.grid.getX(nextIdx);
    const nextY = this.grid.getY(nextIdx);
    const nextZ = this.grid.getZ(nextIdx);
    if (!this.grid.canStep(this.x, this.y, this.z, nextX, nextY, nextZ)) {
      // The route can no longer be walked from here (a plank eroded, a block was placed).
      return this.reroute();
    }
    this.startStep();
    return MoveStatus.None;
  }

  /** Whether every cell left on the route (including the one being entered) still has a usable trail. */
  private trailRouteIntact(path: Int32Array): boolean {
    for (let i = this.pathIndex; i < path.length; i++) {
      if (!this.grid.isTrailIndex(path[i])) return false;
    }
    return true;
  }

  /** Looks for a new route from the cell the unit is in. Without one the unit stops. */
  private reroute(): MoveStatus {
    const path = this.pathfinder.findPath(
      { x: this.x, y: this.y, z: this.z },
      { x: this.goalX, y: this.goalY, z: this.goalZ },
      this.pathMode
    );
    if (path === null) {
      this.stop();
      return MoveStatus.Blocked;
    }

    this.path = path;
    this.pathIndex = 1;
    if (path.length === 1) {
      this.stop();
      return MoveStatus.Arrived;
    }
    this.startStep();
    return MoveStatus.None;
  }

  /** Points the unit at path[pathIndex]; the step takes longer when it changes level. */
  private startStep(): void {
    const path = this.path;
    if (path === null) return;

    const idx = path[this.pathIndex];
    const y = this.grid.getY(idx);
    this.nextX = this.grid.getX(idx);
    this.nextY = y;
    this.nextZ = this.grid.getZ(idx);
    this.stepDurationMs = y === this.y ? this.walkMsPerCell : this.climbMsPerCell;
  }

  private stop(): void {
    this.path = null;
    this.pathIndex = 0;
    this.nextX = this.x;
    this.nextY = this.y;
    this.nextZ = this.z;
    this.stepElapsedMs = 0;
    this.stepDurationMs = 0;
  }

  /**
   * Puts the unit back on solid ground after the terrain changed in its cell: on top
   * of a block placed into it, or down to the surface when its support is gone.
   * Returns false when nothing in the column can be stood on.
   */
  private settle(): boolean {
    while (this.grid.hasSolidBlock(this.x, this.y, this.z)) this.y++;
    while (this.y >= 1 && !this.grid.isStandable(this.x, this.y, this.z)) this.y--;
    if (this.path === null) this.nextY = this.y;
    return this.y >= 1;
  }

  /**
   * Puts the unit back on its spawn point, or on the first surface left in the grid
   * when that has been dug away as well. Drops whatever order it was carrying out.
   */
  private respawn(): void {
    this.respawnCount++;
    if (this.grid.isStandable(this.spawnX, this.spawnY, this.spawnZ)) {
      this.placeAt(this.spawnX, this.spawnY, this.spawnZ);
      return;
    }

    for (let idx = 0; idx < this.grid.totalCells; idx++) {
      const x = this.grid.getX(idx);
      const y = this.grid.getY(idx);
      const z = this.grid.getZ(idx);
      if (this.grid.isStandable(x, y, z)) {
        this.placeAt(x, y, z);
        return;
      }
    }
    this.stop();
  }

  private placeAt(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.stop();
  }
}
