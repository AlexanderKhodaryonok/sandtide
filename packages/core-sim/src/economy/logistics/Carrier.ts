import unitsConfig from "../../../../shared-data/units.json";
import { Building } from "../buildings/Building";
import { BuildingManager } from "../buildings/BuildingManager";
import { ResourceType } from "../resources/Resources";
import { GridPos, Pathfinder } from "../../grid/Pathfinder";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { MoveStatus, Walker } from "../../units/Walker";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";

export enum CarrierState {
  /** Standing idle, waiting for a request. */
  Idle = 0,
  /** On the way to the building the goods are taken from. */
  ToSource = 1,
  /** At that building, taking the goods up. */
  Loading = 2,
  /** Carrying the goods to the building they are brought to. */
  ToTarget = 3,
  /** At that building, putting the goods down. */
  Unloading = 4
}

/** What the cargo getter returns while the carrier carries nothing. */
export const NO_RESOURCE = -1;

/** A cell a carrier can stand in to be at a building, with what decides which one it walks to. */
interface AccessCell {
  readonly index: number;
  readonly distance: number;
  readonly order: number;
}

/** Nearest first; cells equally far in the order they were listed. */
function nearestFirst(a: AccessCell, b: AccessCell): number {
  return a.distance - b.distance || a.order - b.order;
}

/**
 * A crab carrier: a Walker that sees to delivery requests. It walks to the building
 * the goods are taken from, loads for loadTicks ticks, walks them to the building
 * they are brought to, unloads for as long, and is idle again. Time only enters
 * through step(tickMs).
 */
export class Carrier extends Walker {
  public state: CarrierState = CarrierState.Idle;

  private job: DeliveryRequest | null = null;
  private timerTicks: number = 0;
  private readonly loadTicks: number = unitsConfig.carrier.loadTicks;

  constructor(
    grid: VoxelGrid,
    pathfinder: Pathfinder,
    spawn: GridPos,
    public readonly id: number,
    private readonly buildings: BuildingManager
  ) {
    super(grid, pathfinder, spawn);
  }

  /** The resource on the carrier's back, NO_RESOURCE when it carries nothing. */
  public get cargo(): number {
    if (this.job === null || (this.state !== CarrierState.ToTarget && this.state !== CarrierState.Unloading)) {
      return NO_RESOURCE;
    }
    return this.job.resource;
  }

  /** Whether the carrier has a job that brings goods to the building. */
  public bringsTo(buildingId: number): boolean {
    return this.job !== null && this.job.to === buildingId;
  }

  /** Whether the carrier is still on its way to the source: the goods it will take are reserved there. */
  public reservesFrom(buildingId: number, resource: ResourceType): boolean {
    return (
      this.job !== null &&
      this.job.from === buildingId &&
      this.job.resource === resource &&
      (this.state === CarrierState.ToSource || this.state === CarrierState.Loading)
    );
  }

  /**
   * Hands a request to the idle carrier and sends it off. False when the carrier is
   * busy, or has no route to the goods.
   */
  public take(request: DeliveryRequest): boolean {
    if (this.job !== null) return false;

    const source = this.buildings.get(request.from);
    this.job = request;
    this.state = CarrierState.ToSource;
    if (this.isAt(source) || this.approach(source)) return true;

    this.finish();
    return false;
  }

  /** Advances the carrier by one tick; the event comes in the tick goods are put down. */
  public advance(tickMs: number): DeliveryEvent | null {
    const respawns = this.respawnCount;
    super.step(tickMs);
    if (this.respawnCount !== respawns) {
      // The ground gave way under the carrier and it was put back elsewhere: the trip is off.
      const dropped = this.job;
      if (dropped !== null && this.cargo !== NO_RESOURCE) {
        this.buildings.get(dropped.from).returnGoods(dropped.resource, dropped.amount);
      }
      this.finish();
      return null;
    }

    const job = this.job;
    if (job === null) return null;

    if (this.state === CarrierState.Loading) {
      if (--this.timerTicks > 0) return null;
      this.load(job);
      return null;
    }
    if (this.state === CarrierState.Unloading) {
      if (--this.timerTicks > 0) return null;
      return this.unload(job);
    }

    if (this.isMoving) return null;
    const toSource = this.state === CarrierState.ToSource;
    const target = this.buildings.get(toSource ? job.from : job.to);
    if (this.isAt(target)) {
      this.state = toSource ? CarrierState.Loading : CarrierState.Unloading;
      this.timerTicks = this.loadTicks;
    } else if (toSource && !job.isValid(this.buildings)) {
      // The route is broken, and the goods are gone or have nowhere to go: no use waiting.
      this.finish();
    } else {
      // The route broke on the way: stand here and try again until one opens.
      this.approach(target);
    }
    return null;
  }

  private isAt(building: Building): boolean {
    return building.isAccessCell(this.x, this.y, this.z);
  }

  /** Sets off for the access cell of the building nearest from here. False when none can be reached. */
  private approach(building: Building): boolean {
    const grid = this.grid;
    const cells = building.getAccessCells(grid);
    const candidates: AccessCell[] = [];
    for (let i = 0; i < cells.length; i++) {
      const index = cells[i];
      candidates.push({
        index,
        distance: Math.abs(grid.getX(index) - this.x) + Math.abs(grid.getZ(index) - this.z),
        order: i
      });
    }
    candidates.sort(nearestFirst);

    const y = building.y;
    for (let i = 0; i < candidates.length; i++) {
      const index = candidates[i].index;
      if (this.moveTo(grid.getX(index), y, grid.getZ(index)) !== MoveStatus.Rejected) return true;
    }
    return false;
  }

  private load(job: DeliveryRequest): void {
    if (!this.buildings.get(job.from).takeGoods(job.resource, job.amount)) {
      // Another carrier got the goods first: a request can outlive what it was made for.
      this.finish();
      return;
    }
    this.state = CarrierState.ToTarget;
    // Without a route the carrier waits here with the goods and looks for one every tick.
    this.approach(this.buildings.get(job.to));
  }

  private unload(job: DeliveryRequest): DeliveryEvent | null {
    if (!this.buildings.get(job.to).receiveGoods(job.resource, job.amount)) {
      // Room is kept for every trip, so this does not happen; should it anyway, the goods go back.
      this.buildings.get(job.from).returnGoods(job.resource, job.amount);
      this.finish();
      return null;
    }

    const event: DeliveryEvent = {
      type: "RESOURCE_DELIVERED",
      carrier: this.id,
      building: job.to,
      resource: job.resource,
      amount: job.amount
    };
    this.finish();
    return event;
  }

  /** Drops the request. The buildings ask again next tick for whatever still needs moving. */
  private finish(): void {
    this.job = null;
    this.state = CarrierState.Idle;
    this.timerTicks = 0;
  }
}
