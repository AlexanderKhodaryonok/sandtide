import roadsConfig from "../../../../shared-data/roads.json";
import { RoadGraph } from "../../grid/RoadGraph";
import { Building } from "../buildings/Building";
import { BuildingManager } from "../buildings/BuildingManager";
import {
  ResourceCategory, ResourceType, getResourceDef
} from "../resources/Resources";
import { Carrier } from "./Carrier";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";
import {
  CARRIER_CONFIG, RESOURCE_PRIORITY_ORDER, getResourcePriority
} from "./LogisticsConfig";
import { CarrierHireRejectReason } from "./CarrierHire";
import { MAX_CARRIERS_PER_BUILDING } from "../TavernConfig";
/** Initial renderer capacity for carriers; the simulation pool grows with every building. */
export const INITIAL_CARRIER_CAPACITY: number = CARRIER_CONFIG.initialCapacity;

export interface CarrierHireResult {
  readonly reason: CarrierHireRejectReason;
  readonly carrier: Carrier | null;
}

/**
 * The island's transport: delivery requests are dispatched to carriers that walk
 * only on the RoadGraph. Each building sells access through one fixed door and
 * its own spur to a lantern; production/logistics flow is unchanged.
 */
export class LogisticsManager {
  public readonly carriers: Carrier[] = [];

  private readonly queue: DeliveryRequest[] = [];
  private readonly deliveries: DeliveryEvent[] = [];
  private readonly tripAmount: number = CARRIER_CONFIG.capacity;
  private readonly spawnedByBuilding: Map<number, number> = new Map<number, number>();
  private readonly retiredBuildings: Set<number> = new Set<number>();
  private nextCarrierId = 0;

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
    this.sortRequestsByPriority();
    this.dispatch();

    for (let i = 0; i < this.carriers.length; i++) {
      const event = this.carriers[i].advance(tickMs);
      if (event !== null) this.deliveries.push(event);
    }
    return this.deliveries;
  }

  /** Spawns one carrier on the nearest road node to the given cell. */
  public spawnCarrier(
    x: number, y: number, z: number, homeBuildingId = -1
  ): Carrier | null {
    const deci = roadsConfig.deciPerCell;
    const deciX = Math.round(x) * deci;
    const deciZ = Math.round(z) * deci;
    const node = this.roads.findNearestNode(deciX, deciZ);
    if (node === null) return null;
    const homeId = homeBuildingId >= 0
      ? homeBuildingId
      : node.buildingId >= 0 ? node.buildingId : -1;
    const carrier = new Carrier(
      this.roads, this.buildings, node.id, { x: node.x, z: node.z }, this.nextCarrierId++,
      homeId
    );
    this.carriers.push(carrier);
    return carrier;
  }

  /** Carriers attached to a building: its automatic ones plus any hired through the tavern. */
  public carrierCountFor(buildingId: number): number {
    let count = 0;
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].homeBuildingId === buildingId) count++;
    }
    return count;
  }

  /**
   * Hires one extra carrier for the building through the tavern: pays one hire
   * set from the tavern buffer and attaches the new carrier to the building.
   */
  public hireExtraCarrier(buildingId: number): CarrierHireResult {
    const tavern = this.buildings.tavern;
    if (tavern === null) {
      return { reason: CarrierHireRejectReason.NoTavern, carrier: null };
    }
    const target = this.buildings.tryGet(buildingId);
    if (target === null) {
      return { reason: CarrierHireRejectReason.UnknownBuilding, carrier: null };
    }
    if (this.carrierCountFor(buildingId) >= MAX_CARRIERS_PER_BUILDING) {
      return { reason: CarrierHireRejectReason.LimitReached, carrier: null };
    }
    if (this.roads.getAccess(buildingId) === null) {
      return { reason: CarrierHireRejectReason.NoRoom, carrier: null };
    }
    if (tavern.getAvailableHires() < 1) {
      return { reason: CarrierHireRejectReason.NotEnoughTavernSupplies, carrier: null };
    }
    const cell = this.buildings.findCarrierSpawnCell(
      target, (cx, _cy, cz) => this.isCarrierInCell(cx, cz)
    );
    if (cell === null) {
      return { reason: CarrierHireRejectReason.NoRoom, carrier: null };
    }
    const carrier = this.spawnCarrier(cell.x, cell.y, cell.z, buildingId);
    if (carrier === null) {
      return { reason: CarrierHireRejectReason.NoRoom, carrier: null };
    }
    tavern.consumeHire();
    return { reason: CarrierHireRejectReason.None, carrier };
  }

  /** Removes one carrier, preferring an idle one; any trip and cargo are returned safely. */
  public removeIdleOrLastCarrier(preferBuildingId = -1): boolean {
    if (this.carriers.length === 0) return false;
    let index = -1;
    if (preferBuildingId >= 0) {
      for (let i = 0; i < this.carriers.length && index < 0; i++) {
        if (this.carriers[i].homeBuildingId === preferBuildingId && this.carriers[i].isIdle) index = i;
      }
      for (let i = 0; i < this.carriers.length && index < 0; i++) {
        if (this.carriers[i].homeBuildingId === preferBuildingId) index = i;
      }
    }
    for (let i = 0; i < this.carriers.length && index < 0; i++) {
      if (this.carriers[i].isIdle) index = i;
    }
    if (index < 0) index = this.carriers.length - 1;
    const carrier = this.carriers[index];
    this.carriers.splice(index, 1);
    const job = carrier.releaseJob();
    if (job !== null && job.isValid(this.buildings)) this.queue.push(job);
    return true;
  }

  /** Drops trips tied to a removed or destroyed building and removes the carriers it granted. */
  public onBuildingRemoved(buildingId: number): void {
    this.retiredBuildings.add(buildingId);
    const homed = this.carrierCountFor(buildingId);
    this.spawnedByBuilding.delete(buildingId);
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const request = this.queue[i];
      if (request.from === buildingId || request.to === buildingId) this.queue.splice(i, 1);
    }
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].usesBuilding(buildingId)) this.carriers[i].releaseJob();
    }
    for (let i = 0; i < homed; i++) this.removeIdleOrLastCarrier(buildingId);
  }

  /** Reconciles the carrier pool with the buildings standing on the island. */
  public ensureCarriers(): void {
    this.pruneRemovedBuildings();
    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      const desired = building.def.carrierCount;
      if (desired <= 0 || this.retiredBuildings.has(building.id)) continue;
      let spawned = this.spawnedByBuilding.get(building.id) ?? 0;
      if (spawned >= desired || this.roads.getAccess(building.id) === null) continue;
      while (spawned < desired) {
        const cell = this.buildings.findCarrierSpawnCell(
          building, (cx, _cy, cz) => this.isCarrierInCell(cx, cz)
        );
        if (cell === null) break;
        const carrier = this.spawnCarrier(cell.x, cell.y, cell.z);
        if (carrier === null) break;
        spawned++;
        this.spawnedByBuilding.set(building.id, spawned);
      }
    }
  }

  private pruneRemovedBuildings(): void {
    if (this.spawnedByBuilding.size === 0) return;
    const missing: number[] = [];
    for (const id of this.spawnedByBuilding.keys()) {
      if (this.buildings.tryGet(id) === null) missing.push(id);
    }
    for (let i = 0; i < missing.length; i++) this.onBuildingRemoved(missing[i]);
  }

  private isCarrierInCell(x: number, z: number): boolean {
    for (let i = 0; i < this.carriers.length; i++) {
      const carrier = this.carriers[i];
      if (!carrier.isInside && carrier.cellX === x && carrier.cellZ === z) return true;
    }
    return false;
  }

  /** Concrete recipe/boost inputs and category matches such as Food. */
  private acceptsInput(building: Building, resource: ResourceType): boolean {
    if (building.def.acceptsConcreteInput(resource)) return true;
    const category = getResourceDef(resource).category;
    return category !== ResourceCategory.None && building.def.inputCategories[category] > 0;
  }

  private collectRequests(): void {
    const hub = this.buildings.hub;
    if (hub === null) return;

    // Producer output to consumers, both exact inputs and category matches, in priority order.
    for (let i = 0; i < this.buildings.count; i++) {
      const from = this.buildings.get(i);
      if (from === hub) continue;
      for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
        const resource = RESOURCE_PRIORITY_ORDER[p];
        if (from.def.outputs[resource] <= 0) continue;
        for (let j = 0; j < this.buildings.count; j++) {
          const to = this.buildings.get(j);
          if (to === hub || to === from || !this.acceptsInput(to, resource)) continue;
          const needed = Math.min(from.getGoodsCount(resource), to.getReceiveRoom());
          this.request(from, to, resource, needed);
        }
      }
    }

    // Hub stock to consumers: picks any Food-category resource in priority order.
    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      if (building === hub) continue;
      for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
        const resource = RESOURCE_PRIORITY_ORDER[p];
        if (!this.acceptsInput(building, resource)) continue;
        const missing = Math.min(building.getReceiveRoom(), hub.getGoodsCount(resource));
        this.request(hub, building, resource, missing);
      }
    }

    for (let i = 0; i < this.buildings.count; i++) {
      const building = this.buildings.get(i);
      if (building === hub) continue;
      for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
        const resource = RESOURCE_PRIORITY_ORDER[p];
        if (building.def.outputs[resource] <= 0) continue;
        this.request(building, hub, resource, building.getGoodsCount(resource));
      }
    }
  }

  private request(from: Building, to: Building, resource: ResourceType, needed: number): void {
    const amount = this.tripAmount;
    const totalRoom = to.getReceiveRoom() - this.countToward(to.id) * amount;
    const resourceRoom =
      to.getReceiveRoomFor(resource) - this.countTowardResource(to.id, resource) * amount;
    const targetRoom = Math.min(totalRoom, resourceRoom);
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
  private countTowardResource(buildingId: number, resource: ResourceType): number {
    let count = 0;
    for (let i = 0; i < this.queue.length; i++) {
      const request = this.queue[i];
      if (request.to === buildingId && request.resource === resource) count++;
    }
    for (let i = 0; i < this.carriers.length; i++) {
      if (this.carriers[i].bringsResourceTo(buildingId, resource)) count++;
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
  /** Stable sort by configured resource priority; equal ranks keep collection order. */
  private sortRequestsByPriority(): void {
    for (let i = 1; i < this.queue.length; i++) {
      const current = this.queue[i];
      const rank = getResourcePriority(current.resource);
      let j = i - 1;
      while (j >= 0 && getResourcePriority(this.queue[j].resource) > rank) {
        this.queue[j + 1] = this.queue[j];
        j--;
      }
      this.queue[j + 1] = current;
    }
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
