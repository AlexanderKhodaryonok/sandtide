import unitsConfig from "../../../shared-data/units.json";
import { GridPos, Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { Carrier } from "../units/Carrier";
import { Building } from "./Building";
import { BuildingManager } from "./BuildingManager";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";
import { RESOURCE_COUNT, ResourceType } from "./EconomyConfig";

/**
 * The island's transport: the queue of delivery requests and the carriers that see to
 * them. Every tick the buildings' needs go into the queue, idle carriers take the requests
 * they can reach (oldest first), and every carrier on the road moves on. Goods only move
 * between the warehouse and the other buildings, one carrier load per request.
 */
export class LogisticsManager {
  public readonly carriers: readonly Carrier[];

  private readonly queue: DeliveryRequest[] = [];
  private readonly deliveries: DeliveryEvent[] = [];
  private readonly tripAmount: number = unitsConfig.carrier.capacity;

  constructor(
    private readonly grid: VoxelGrid,
    pathfinder: Pathfinder,
    private readonly buildings: BuildingManager
  ) {
    const cells = buildings.hub.getAccessCells(grid);
    const carriers: Carrier[] = [];
    for (let i = 0; i < unitsConfig.carrier.count && cells.length > 0; i++) {
      const index = cells[i % cells.length];
      const spawn: GridPos = { x: grid.getX(index), y: grid.getY(index), z: grid.getZ(index) };
      carriers.push(new Carrier(grid, pathfinder, spawn, i, buildings));
    }
    this.carriers = carriers;
  }

  /** Requests waiting for a carrier. */
  public get queueLength(): number {
    return this.queue.length;
  }

  /** Advances the transport by one tick. The list holds this tick's deliveries; it is reused next tick. */
  public step(tickMs: number): readonly DeliveryEvent[] {
    this.deliveries.length = 0;
    this.collectRequests();
    this.dispatch();

    for (let i = 0; i < this.carriers.length; i++) {
      const event = this.carriers[i].advance(tickMs);
      if (event !== null) this.deliveries.push(event);
    }
    return this.deliveries;
  }

  /**
   * Queues a trip for every load the building still needs (or gives up) and no trip is
   * underway for: what it consumes comes from the warehouse, what it makes goes there.
   */
  private collectRequests(): void {
    const hub = this.buildings.hub;
    const amount = this.tripAmount;

    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      if (building === hub) continue;

      for (let r = 0; r < RESOURCE_COUNT; r++) {
        const resource = r as ResourceType;
        if (building.def.inputs[resource] > 0) {
          const missing = Math.min(building.getReceiveRoom(), hub.getGoodsCount(resource));
          this.request(hub, building, resource, missing);
        }
        if (building.def.outputs[resource] > 0) {
          this.request(building, hub, resource, building.getGoodsCount(resource));
        }
      }
    }
  }

  /** Queues trips for as many loads as are needed and the target has room for, less those already underway. */
  private request(from: Building, to: Building, resource: ResourceType, needed: number): void {
    const amount = this.tripAmount;
    const underway = this.countUnderway(to.id, resource) * amount;
    for (let left = Math.min(needed, to.getReceiveRoom()) - underway; left >= amount; left -= amount) {
      this.queue.push(new DeliveryRequest(from.id, to.id, resource, amount));
    }
  }

  /** Requests in the queue and trips in hand that bring the resource to the building. */
  private countUnderway(buildingId: number, resource: ResourceType): number {
    let count = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const request = this.queue[i];
      if (request.to === buildingId && request.resource === resource) count++;
    }
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].bringsTo(buildingId, resource)) count++;
    }
    return count;
  }

  /** Hands queued requests to idle carriers, oldest first; the rest wait for the next tick. */
  private dispatch(): void {
    for (let i = 0; i < this.queue.length; ) {
      const request = this.queue[i];
      if (!request.isValid(this.buildings)) {
        this.queue.splice(i, 1);
        continue;
      }

      let taken = false;
      for (let c = 0; c < this.carriers.length && !taken; c++) {
        taken = this.carriers[c].take(request);
      }
      if (taken) this.queue.splice(i, 1);
      else i++;
    }
  }
}
