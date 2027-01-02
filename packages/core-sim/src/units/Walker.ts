import { CARRIER_CONFIG } from "../economy/logistics/LogisticsConfig";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { canWalkStep } from "../world/WorldRules";
import { WorldState } from "../world/WorldState";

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

/** Cell on the heightmap, identified by x/z only. */
export interface WalkerPos {
  readonly x: number;
  readonly z: number;
}

/**
 * A unit that walks the heightmap along HeightmapPathfinder routes. It moves
 * one cell per step, timed by the carrier speed profile from economy.json.
 * Height is derived from the terrain rather than stored in the unit.
 */
export class Walker {
  /** Cell the unit stands in: the last one it reached. While it walks, the one it is leaving. */
  public x: number;
  public z: number;

  /** Cell the current step leads to. The same as x, z while the unit stands still. */
  public nextX: number;
  public nextZ: number;

  /** Time already put into the current step and time the whole step takes. */
  public stepElapsedMs: number = 0;
  public stepDurationMs: number = 0;

  /** Goal of the latest move order. */
  public goalX: number;
  public goalZ: number;

  private path: Int32Array | null = null;
  private pathIndex: number = 0;
  private readonly walkMsPerCell: number;
  private readonly climbMsPerCell: number;

  constructor(
    protected readonly world: WorldState,
    protected readonly objects: NaturalObjectManager,
    protected readonly pathfinder: HeightmapPathfinder,
    spawn: WalkerPos,
    speed?: WalkerSpeed
  ) {
    this.walkMsPerCell = speed?.walkMsPerCell ??
      Math.round(MS_PER_SECOND / CARRIER_CONFIG.walkSpeedCellsPerSec);
    this.climbMsPerCell = speed?.climbMsPerCell ??
      Math.round(MS_PER_SECOND / CARRIER_CONFIG.climbSpeedCellsPerSec);
    this.x = spawn.x;
    this.z = spawn.z;
    this.nextX = spawn.x;
    this.nextZ = spawn.z;
    this.goalX = spawn.x;
    this.goalZ = spawn.z;
  }

  public get isMoving(): boolean {
    return this.path !== null;
  }

  public get elevation(): number {
    return this.world.elevationFlat(this.world.flatIndex(this.x, this.z));
  }

  public get nextElevation(): number {
    return this.world.elevationFlat(this.world.flatIndex(this.nextX, this.nextZ));
  }

  public get goalElevation(): number {
    return this.world.elevationFlat(this.world.flatIndex(this.goalX, this.goalZ));
  }

  /** Share of the current step that is done, 0..1. Zero while the unit stands still. */
  public get stepProgress(): number {
    return this.stepDurationMs > 0 ? this.stepElapsedMs / this.stepDurationMs : 0;
  }

  /**
   * Orders the unit to the goal. A unit caught in the middle of a step finishes that
   * step first, so its new route starts at the cell it is entering.
   */
  public moveTo(x: number, z: number): MoveStatus {
    const stepping = this.isMoving;
    const fromX = stepping ? this.nextX : this.x;
    const fromZ = stepping ? this.nextZ : this.z;
    const path = this.pathfinder.findPath(fromX, fromZ, x, z);
    if (path === null) return MoveStatus.Rejected;

    this.goalX = x;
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

  /** Puts the unit on a cell at once, cancelling any route (knockback, teleport, tests). */
  public displaceTo(x: number, z: number): void {
    this.x = x;
    this.z = z;
    this.goalX = x;
    this.goalZ = z;
    this.stop();
    this.nextX = x;
    this.nextZ = z;
  }

  /** Advances the unit by one tick. */
  public step(tickMs: number): MoveStatus {
    const path = this.path;
    if (path === null) return MoveStatus.None;

    if (!this.canStep(this.x, this.z, this.nextX, this.nextZ)) {
      // The step became impossible while it was being made: a building or tree appeared.
      this.stop();
      return this.reroute();
    }

    this.stepElapsedMs += tickMs;
    if (this.stepElapsedMs < this.stepDurationMs) return MoveStatus.None;

    // The step is done; the time left over counts towards the next one.
    this.stepElapsedMs -= this.stepDurationMs;
    this.x = this.nextX;
    this.z = this.nextZ;
    this.pathIndex++;
    if (this.pathIndex >= path.length) {
      this.stop();
      return MoveStatus.Arrived;
    }

    const nextIdx = path[this.pathIndex];
    const nextX = this.world.xOf(nextIdx);
    const nextZ = this.world.zOf(nextIdx);
    if (!this.canStep(this.x, this.z, nextX, nextZ)) {
      return this.reroute();
    }
    this.startStep();
    return MoveStatus.None;
  }

  /** Looks for a new route from the cell the unit is in. Without one the unit stops. */
  private reroute(): MoveStatus {
    const path = this.pathfinder.findPath(this.x, this.z, this.goalX, this.goalZ);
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

  private canStep(fromX: number, fromZ: number, toX: number, toZ: number): boolean {
    if (!this.world.inBounds(fromX, fromZ) || !this.world.inBounds(toX, toZ)) return false;
    return canWalkStep(
      this.world, this.objects,
      this.world.flatIndex(fromX, fromZ), this.world.flatIndex(toX, toZ)
    );
  }

  /** Points the unit at path[pathIndex]; the step takes longer when it changes level. */
  private startStep(): void {
    const path = this.path;
    if (path === null) return;

    const idx = path[this.pathIndex];
    this.nextX = this.world.xOf(idx);
    this.nextZ = this.world.zOf(idx);
    const current = this.world.flatIndex(this.x, this.z);
    this.stepDurationMs =
      this.world.elevationFlat(idx) === this.world.elevationFlat(current)
        ? this.walkMsPerCell : this.climbMsPerCell;
  }

  private stop(): void {
    this.path = null;
    this.pathIndex = 0;
    this.nextX = this.x;
    this.nextZ = this.z;
    this.stepElapsedMs = 0;
    this.stepDurationMs = 0;
  }
}
