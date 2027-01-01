import { Building } from "../buildings/Building";
import { BuildingManager } from "../buildings/BuildingManager";
import { ResourceType } from "../resources/Resources";
import { Carrier } from "./Carrier";
import { DeliveryRequest } from "./DeliveryRequest";
import { RESOURCE_PRIORITY_ORDER, getResourcePriority } from "./LogisticsConfig";

/**
 * Turns the buildings' buffers into delivery requests, in three phases: producer output
 * to consumers that accept it, hub stock to consumers, then producer output back to the
 * hub. Queued and in-flight trips count against the room they are heading for.
 */
export function collectDeliveryRequests(
  queue: DeliveryRequest[],
  buildings: BuildingManager,
  carriers: readonly Carrier[],
  tripAmount: number
): void {
  const hub = buildings.hub;
  if (hub === null) return;

  // Producer output to consumers that accept it right now, in priority order.
  for (let i = 0; i < buildings.count; i++) {
    const from = buildings.get(i);
    if (from === hub) continue;
    for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
      const resource = RESOURCE_PRIORITY_ORDER[p];
      if (!from.providesOutput(resource)) continue;
      for (let j = 0; j < buildings.count; j++) {
        const to = buildings.get(j);
        if (to === hub || to === from || !to.acceptsInput(resource)) continue;
        const needed = Math.min(from.getGoodsCount(resource), to.getReceiveRoom());
        request(queue, carriers, tripAmount, from, to, resource, needed);
      }
    }
  }

  // Hub stock to consumers: picks any accepted resource in priority order.
  for (let i = 0; i < buildings.count; i++) {
    const building = buildings.get(i);
    if (building === hub) continue;
    for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
      const resource = RESOURCE_PRIORITY_ORDER[p];
      if (!building.acceptsInput(resource)) continue;
      const missing = Math.min(building.getReceiveRoom(), hub.getGoodsCount(resource));
      request(queue, carriers, tripAmount, hub, building, resource, missing);
    }
  }

  for (let i = 0; i < buildings.count; i++) {
    const building = buildings.get(i);
    if (building === hub) continue;
    for (let p = 0; p < RESOURCE_PRIORITY_ORDER.length; p++) {
      const resource = RESOURCE_PRIORITY_ORDER[p];
      if (!building.providesOutput(resource)) continue;
      request(queue, carriers, tripAmount, building, hub, resource, building.getGoodsCount(resource));
    }
  }
}

function request(
  queue: DeliveryRequest[], carriers: readonly Carrier[], tripAmount: number,
  from: Building, to: Building, resource: ResourceType, needed: number
): void {
  const totalRoom = to.getReceiveRoom() - countToward(queue, carriers, to.id) * tripAmount;
  const resourceRoom =
    to.getReceiveRoomFor(resource) - countTowardResource(queue, carriers, to.id, resource) * tripAmount;
  const targetRoom = Math.min(totalRoom, resourceRoom);
  const sourceGoods =
    from.getGoodsCount(resource) - countFrom(queue, carriers, from.id, resource) * tripAmount;
  const available = Math.min(needed, targetRoom, sourceGoods);
  for (let left = available; left >= tripAmount; left -= tripAmount) {
    queue.push(new DeliveryRequest(from.id, to.id, resource, tripAmount));
  }
}

function countToward(queue: readonly DeliveryRequest[], carriers: readonly Carrier[], buildingId: number): number {
  let count = 0;
  for (let i = 0; i < queue.length; i++) {
    if (queue[i].to === buildingId) count++;
  }
  for (let i = 0; i < carriers.length; i++) {
    if (carriers[i].bringsTo(buildingId)) count++;
  }
  return count;
}

function countTowardResource(
  queue: readonly DeliveryRequest[], carriers: readonly Carrier[],
  buildingId: number, resource: ResourceType
): number {
  let count = 0;
  for (let i = 0; i < queue.length; i++) {
    const request = queue[i];
    if (request.to === buildingId && request.resource === resource) count++;
  }
  for (let i = 0; i < carriers.length; i++) {
    if (carriers[i].bringsResourceTo(buildingId, resource)) count++;
  }
  return count;
}

function countFrom(
  queue: readonly DeliveryRequest[], carriers: readonly Carrier[],
  buildingId: number, resource: ResourceType
): number {
  let count = 0;
  for (let i = 0; i < queue.length; i++) {
    const request = queue[i];
    if (request.from === buildingId && request.resource === resource) count++;
  }
  for (let i = 0; i < carriers.length; i++) {
    if (carriers[i].reservesFrom(buildingId, resource)) count++;
  }
  return count;
}

/** Stable sort by configured resource priority; equal ranks keep collection order. */
export function sortRequestsByPriority(queue: DeliveryRequest[]): void {
  for (let i = 1; i < queue.length; i++) {
    const current = queue[i];
    const rank = getResourcePriority(current.resource);
    let j = i - 1;
    while (j >= 0 && getResourcePriority(queue[j].resource) > rank) {
      queue[j + 1] = queue[j];
      j--;
    }
    queue[j + 1] = current;
  }
}
