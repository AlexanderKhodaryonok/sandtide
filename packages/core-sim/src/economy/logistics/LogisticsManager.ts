import unitsConfig from "../../../../shared-data/units.json";
import { GridPos, Pathfinder } from "../../grid/Pathfinder";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { Building } from "../buildings/Building";
import { BuildingManager } from "../buildings/BuildingManager";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Carrier } from "./Carrier";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";

/** Most carriers the island can ever field; renderers size their instance buffers by it. */
export const MAX_CARRIERS: number = unitsConfig.carrier.count;

/**
 * The island's transport: the queue of delivery requests and the carriers that see to
 * them. Every tick the buildings' needs go into the queue, idle carriers take the requests
 * they can reach (oldest first), and every carrier on the road moves on. Goods go straight
 * from the building that makes them to one that needs them; what is left (or cannot be
 * taken) goes to the warehouse, and the warehouse supplies what local producers cannot.
 * One carrier load per request.
 */
export class LogisticsManager {
  public readonly carriers: Carrier[] = [];

  private readonly queue: DeliveryRequest[] = [];
  private readonly deliveries: DeliveryEvent[] = [];
  private readonly tripAmount: number = unitsConfig.carrier.capacity;

  constructor(
    private readonly grid: VoxelGrid,
    private readonly pathfinder: Pathfinder,
    private readonly buildings: BuildingManager
  ) {
    this.ensureCarriers();
  }

  /** Requests waiting for a carrier. */
  public get queueLength(): number {
    return this.queue.length;
  }

  /** Advances the transport by one tick. The list holds this tick's deliveries; it is reused next tick. */
  public step(tickMs: number): readonly DeliveryEvent[] {
    this.deliveries.length = 0;
    this.ensureCarriers();
    this.collectRequests();
    this.dispatch();

    for (let i = 0; i < this.carriers.length; i++) {
      const event = this.carriers[i].advance(tickMs);
      if (event !== null) this.deliveries.push(event);
    }
    return this.deliveries;
  }

  /**
   * Queues requests in priority order: first straight from a producer to a consumer that
   * has room, then from the warehouse to cover what consumers still lack, and last from
   * producers to the warehouse for the leftovers. The reservation in request() keeps the
   * three passes from promising the same goods or room twice.
   */
  /** Spawns the carrier crew at the warehouse the first time one stands on the island. */
  public ensureCarriers(): void {
    if (this.carriers.length > 0) return;
    const hub = this.buildings.hub;
    if (hub === null) return;
    const cells = hub.getAccessCells(this.grid);
    for (let i = 0; i < MAX_CARRIERS && cells.length > 0; i++) {
      const index = cells[i % cells.length];
      const spawn: GridPos = {
        x: this.grid.getX(index), y: this.grid.getY(index), z: this.grid.getZ(index)
      };
      this.carriers.push(new Carrier(this.grid, this.pathfinder, spawn, i, this.buildings));
    }
  }

  private collectRequests(): void {
    const hub = this.buildings.hub;
    if (hub === null) return;

    // Direct trips first: what one building makes and another consumes goes straight there.
    for (let i = 0; i < this.buildings.count; i++) {
      const from = this.buildings.get(i);
      if (from === hub) continue;
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        const resource = r as ResourceType;
        if (from.def.outputs[resource] <= 0) continue;
        for (let j = 0; j < this.buildings.count; j++) {
          const to = this.buildings.get(j);
          if (to === hub || to === from || to.def.inputs[resource] <= 0) continue;
          const needed = Math.min(from.getGoodsCount(resource), to.getReceiveRoom());
          this.request(from, to, resource, needed);
        }
      }
    }

    // What consumers still lack comes from the warehouse.
    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      if (building === hub) continue;
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        const resource = r as ResourceType;
        if (building.def.inputs[resource] <= 0) continue;
        const missing = Math.min(building.getReceiveRoom(), hub.getGoodsCount(resource));
        this.request(hub, building, resource, missing);
      }
    }

    // What is left of a building's output goes to the warehouse.
    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      if (building === hub) continue;
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        const resource = r as ResourceType;
        if (building.def.outputs[resource] <= 0) continue;
        this.request(building, hub, resource, building.getGoodsCount(resource));
      }
    }
  }

  /**
   * Queues trips for as many loads as are needed, the target has room for, and the
   * source has unreserved, less those already underway.
   */
  private request(from: Building, to: Building, resource: ResourceType, needed: number): void {
    const amount = this.tripAmount;
    // Room in the target and goods in the source are shared between resources, so each
    // load reserves both: room until it is delivered, goods until they are picked up.
    const targetRoom = to.getReceiveRoom() - this.countToward(to.id) * amount;
    const sourceGoods = from.getGoodsCount(resource) - this.countFrom(from.id, resource) * amount;
    const available = Math.min(needed, targetRoom, sourceGoods);
    for (let left = available; left >= amount; left -= amount) {
      this.queue.push(new DeliveryRequest(from.id, to.id, resource, amount));
    }
  }

  /** Queued requests and carrier jobs that bring goods to the building, whatever the resource. */
  private countToward(buildingId: number): number {
    let count = 0;
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].to === buildingId) count++;
    }
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].bringsTo(buildingId)) count++;
    }
    return count;
  }

  /** Queued requests and carriers still on their way to take the resource from the building. */
  private countFrom(buildingId: number, resource: ResourceType): number {
    let count = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const request = this.queue[i];
      if (request.from === buildingId && request.resource === resource) count++;
    }
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].reservesFrom(buildingId, resource)) count++;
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
