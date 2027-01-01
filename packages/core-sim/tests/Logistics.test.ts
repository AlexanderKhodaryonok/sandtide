import { describe, expect, it } from "vitest";
import {
  BlockType, Building, BuildingManager, BuildingType, DeliveryEvent, Distillery, LogisticsManager,
  ResourceType, RoadGraph, RoadPlanner, Sawmill, VoxelGrid, Warehouse, Workshop,
  applyRoadPlan
} from "../src";
import { ensure } from "./testSetup";

function attach(roads: RoadGraph, building: Building): void {
  roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
}

function connect(roads: RoadGraph, grid: VoxelGrid, from: Building, to: Building): void {
  const a = roads.getAccess(from.id)!;
  const b = roads.getAccess(to.id)!;
  const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
  ensure(plan.isValid, `road plan from building ${from.id} to ${to.id}`);
  applyRoadPlan(roads, plan);
}

function flatWorld(): {
  grid: VoxelGrid;
  buildings: BuildingManager;
  roads: RoadGraph;
  logistics: LogisticsManager;
  warehouse: Warehouse;
} {
  const grid = new VoxelGrid();
  for (let z = 0; z < 18; z++) {
    for (let x = 0; x < 24; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
  }
  const buildings = new BuildingManager(grid);
  const warehouse = buildings.place(BuildingType.Warehouse, 4, 1, 4) as Warehouse;
  ensure(warehouse !== null, "warehouse");
  const roads = new RoadGraph();
  attach(roads, warehouse);
  const logistics = new LogisticsManager(buildings, roads);
  return { grid, buildings, roads, logistics, warehouse };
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
    const sawmill = new Sawmill(1, 0, 1, 0);
    ensure(sawmill.receiveGoods(ResourceType.Logs, 4), "sawmill logs");
    for (let i = 0; i < 39; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(2);
    for (let i = 0; i < 40 * 3 + 40; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);

    const distillery = new Distillery(2, 0, 1, 0);
    ensure(distillery.receiveGoods(ResourceType.SugarCane, 2), "distillery sugar cane");
    for (let i = 0; i < 50; i++) distillery.step();
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(1);
  });

  it("waits for a road and then carries a sawmill's planks to the warehouse", () => {
    const { grid, buildings, roads, logistics, warehouse } = flatWorld();
    const crewBefore = logistics.carriers.length;
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 1, 4) as Workshop;
    attach(roads, sawmill);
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

    connect(roads, grid, warehouse, sawmill);
    const events = runUntil(buildings, logistics, () => buildings.getStock(ResourceType.Planks) === 21, 120);
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: warehouse.id,
      resource: ResourceType.Planks, amount: 1
    }));
  });

  it("carries producer output straight to a consumer that has room", () => {
    const { grid, buildings, roads, logistics, warehouse } = flatWorld();
    const distillery = buildings.place(BuildingType.Distillery, 10, 1, 4) as Workshop;
    const caneFarm = buildings.place(BuildingType.CaneFarm, 7, 1, 4) as Workshop;
    ensure([distillery, caneFarm].every((building) => building !== null), "distillery and cane farm");
    attach(roads, caneFarm);
    attach(roads, distillery);
    connect(roads, grid, warehouse, caneFarm);
    connect(roads, grid, caneFarm, distillery);

    const events = runUntil(
      buildings, logistics, () => distillery.getReceiveRoom() < 6, 400
    );
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: distillery.id,
      resource: ResourceType.SugarCane, amount: 1
    }));
  });

  it("promises no more loads than the warehouse has room for", () => {
    const { buildings, roads, logistics, warehouse } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 1, 4) as Workshop;
    attach(roads, sawmill);
    ensure(sawmill.receiveGoods(ResourceType.Logs, 4), "sawmill logs");
    for (let i = 0; i < 40 * 4; i++) sawmill.step();
    ensure(sawmill.getGoodsCount(ResourceType.Planks) === 8, "sawmill output buffer full");
    ensure(warehouse.receiveGoods(ResourceType.Rum, warehouse.getReceiveRoom() - 1), "fill the warehouse");
    expect(warehouse.getReceiveRoom()).toBe(1);
    logistics.step(100);

    const promised = logistics.queueLength + logistics.carriers.filter((c) => c.bringsTo(warehouse.id)).length;
    expect(promised).toBe(1);
  });
});
