import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, DeliveryEvent, Distillery, HeightmapRoadGraph,
  LogisticsManager, ResourceType, Sawmill, SurfaceType, Warehouse, Workshop
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeWorld, type WorldFixture } from "./worldSetup";

function flatWorld(): {
  fixture: WorldFixture;
  buildings: BuildingManager;
  roads: HeightmapRoadGraph;
  logistics: LogisticsManager;
  warehouse: Warehouse;
} {
  const fixture = makeWorld(24, 18, SurfaceType.Grass, 2);
  const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
  const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
  const warehouse = buildings.place(BuildingType.Warehouse, 4, 4) as Warehouse;
  ensure(warehouse !== null, "warehouse");
  const logistics = new LogisticsManager(buildings, roads);
  return { fixture, buildings, roads, logistics, warehouse };
}

function runUntil(
  buildings: BuildingManager, logistics: LogisticsManager, done: () => boolean, limit: number
): DeliveryEvent[] {
  const events: DeliveryEvent[] = [];
  for (let i = 0; i < limit && !done(); i++) {
    buildings.step();
    events.push(...logistics.step(100));
  }
  return events;
}

describe("production and logistics", () => {
  it("runs workshop cycles on their configured tick counts and caps output at storage", () => {
    const sawmill = new Sawmill(1, 0, 0, 2);
    ensure(sawmill.receiveGoods(ResourceType.Logs, 4), "sawmill logs");
    for (let i = 0; i < 39; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(2);
    for (let i = 0; i < 40 * 3 + 40; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);

    const distillery = new Distillery(2, 0, 0, 2);
    ensure(distillery.receiveGoods(ResourceType.SugarCane, 2), "distillery sugar cane");
    for (let i = 0; i < 50; i++) distillery.step();
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(1);
  });

  it("waits for a road and then carries a sawmill's planks to the warehouse", () => {
    const { fixture, buildings, roads, logistics, warehouse } = flatWorld();
    const crewBefore = logistics.carriers.length;
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 4) as Workshop;
    ensure(sawmill !== null, "sawmill");
    logistics.ensureCarriers();
    expect(logistics.carriers.length).toBe(crewBefore + 1);
    ensure(sawmill.receiveGoods(ResourceType.Logs, 1), "sawmill logs");
    for (let i = 0; i < 40; i++) sawmill.step();
    ensure(sawmill.getGoodsCount(ResourceType.Planks) === 2, "sawmill finished one cycle");

    expect(logistics.step(100)).toEqual([]);
    const pending = logistics.queueLength +
      logistics.carriers.filter((c) => c.bringsTo(warehouse.id)).length;
    expect(pending).toBe(2);
    expect(buildings.getStock(ResourceType.Planks)).toBe(19);

    connectRoad(fixture, roads, warehouse, sawmill);
    const events = runUntil(buildings, logistics, () => buildings.getStock(ResourceType.Planks) === 21, 120);
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: warehouse.id,
      resource: ResourceType.Planks, amount: 1
    }));
  });

  it("carries producer output straight to a consumer that has room", () => {
    const { fixture, buildings, roads, logistics } = flatWorld();
    const distillery = buildings.place(BuildingType.Distillery, 12, 4) as Workshop;
    const caneFarm = buildings.place(BuildingType.CaneFarm, 8, 4) as Workshop;
    ensure([distillery, caneFarm].every((building) => building !== null), "distillery and cane farm");
    connectRoad(fixture, roads, buildings.hub!, caneFarm);
    connectRoad(fixture, roads, buildings.hub!, distillery);

    const events = runUntil(
      buildings, logistics, () => distillery.getReceiveRoom() < 6, 400
    );
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: distillery.id,
      resource: ResourceType.SugarCane, amount: 1
    }));
  });

  it("promises no more loads than the warehouse has room for", () => {
    const { fixture, buildings, roads, logistics, warehouse } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 4) as Workshop;
    ensure(sawmill !== null, "sawmill");
    ensure(sawmill.receiveGoods(ResourceType.Logs, 4), "sawmill logs");
    for (let i = 0; i < 40 * 4; i++) sawmill.step();
    ensure(sawmill.getGoodsCount(ResourceType.Planks) === 8, "sawmill output buffer full");
    ensure(warehouse.receiveGoods(ResourceType.Rum, warehouse.getReceiveRoom() - 1), "fill the warehouse");
    expect(warehouse.getReceiveRoom()).toBe(1);
    connectRoad(fixture, roads, warehouse, sawmill);
    logistics.step(100);

    const promised = logistics.queueLength + logistics.carriers.filter((c) => c.bringsTo(warehouse.id)).length;
    expect(promised).toBe(1);
  });
});
