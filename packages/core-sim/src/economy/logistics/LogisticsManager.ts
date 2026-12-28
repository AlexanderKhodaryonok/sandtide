import unitsConfig from "../../../../shared-data/units.json";
import { RoadGraph } from "../../grid/RoadGraph";
import { Building } from "../buildings/Building";
import { BuildingManager } from "../buildings/BuildingManager";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Carrier } from "./Carrier";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";

/** Most carriers the island can ever field; renderers size their instance buffers by it. */
export const MAX_CARRIERS: number = unitsConfig.carrier.count;

/**
 * The island's transport: delivery requests are dispatched to carriers that walk
 * only on the RoadGraph. Each building sells access through one fixed door and
 * its own spur to a lantern; production/logistics flow is unchanged.
 */
export class LogisticsManager {
  public readonly carriers: Carrier[] = [];

  private readonly queue: DeliveryRequest[] = [];
  private readonly deliveries: DeliveryEvent[] = [];
  private readonly tripAmount: number = unitsConfig.carrier.capacity;

  constructor(
    private readonly buildings: BuildingManager,
    private readonly roads: RoadGraph
  ) {
    this.ensureCarriers();
  }

  public get queueLength(): number {
    return this.queue.length;
  }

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

  /** Spawns the carrier crew at the warehouse door once its entrance spur exists. */
  public ensureCarriers(): void {
    if (this.carriers.length > 0) return;
    const hub = this.buildings.hub;
    if (hub === null) return;
    const access = this.roads.getAccess(hub.id);
    if (access === null) return;
    for (let i = 0; i < MAX_CARRIERS; i++) {
      this.carriers.push(new Carrier(
        this.roads, this.buildings, access.doorNodeId, access.door, i
      ));
    }
  }

  private collectRequests(): void {
    const hub = this.buildings.hub;
    if (hub === null) return;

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

  private request(from: Building, to: Building, resource: ResourceType, needed: number): void {
    const amount = this.tripAmount;
    const targetRoom = to.getReceiveRoom() - this.countToward(to.id) * amount;
    const sourceGoods = from.getGoodsCount(resource) - this.countFrom(from.id, resource) * amount;
    const available = Math.min(needed, targetRoom, sourceGoods);
    for (let left = available; left >= amount; left -= amount) {
      this.queue.push(new DeliveryRequest(from.id, to.id, resource, amount));
    }
  }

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
