import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, CarrierHireRejectReason, HeightmapRoadGraph,
  LogisticsManager, ResourceType, SurfaceType, Tavern, Warehouse
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeWorld, type WorldFixture } from "./worldSetup";

function flatWorld(): {
  fixture: WorldFixture;
  buildings: BuildingManager;
  roads: HeightmapRoadGraph;
  warehouse: Warehouse;
  sawmillId: number;
} {
  const fixture = makeWorld(22, 14, SurfaceType.Grass, 2);
  const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
  const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
  const warehouse = buildings.place(BuildingType.Warehouse, 2, 2) as Warehouse;
  ensure(warehouse !== null, "warehouse");
  ensure(warehouse.receiveGoods(ResourceType.Granite, 4), "warehouse granite");
  ensure(buildings.place(BuildingType.Tavern, 8, 2) !== null, "tavern");
  const sawmill = buildings.place(BuildingType.Sawmill, 16, 2);
  ensure(sawmill !== null, "sawmill");
  return { fixture, buildings, roads, warehouse, sawmillId: sawmill.id };
}

/** A flat world whose tavern holds two hire sets (4 Rum + 2 Fish). */
function stockedWorld(): ReturnType<typeof flatWorld> {
  const world = flatWorld();
  const tavern = world.buildings.tavern!;
  ensure(tavern.receiveGoods(ResourceType.Rum, 4), "tavern rum");
  ensure(tavern.receiveGoods(ResourceType.Fish, 2), "tavern fish");
  return world;
}

describe("tavern hiring and buffers", () => {
  it("stores Rum and Fish in recipe ratio, opens with a hire set and spends it per hire", () => {
    const tavern = new Tavern(1, 0, 0, 1);
    expect(tavern.receiveGoods(ResourceType.Rum, 12)).toBe(true);
    expect(tavern.receiveGoods(ResourceType.Rum, 1)).toBe(false);
    expect(tavern.receiveGoods(ResourceType.Fish, 6)).toBe(true);
    expect({ hires: tavern.getAvailableHires(), fill: tavern.getOutputFill(), working: tavern.isWorking })
      .toEqual({ hires: 6, fill: 1, working: true });
    expect({
      consumed: tavern.consumeHire(),
      hires: tavern.getAvailableHires(),
      fill: tavern.getOutputFill()
    }).toEqual({ consumed: true, hires: 5, fill: 5 / 6 });
  });

  it("hires one extra carrier per tavern buffer and caps each building at two carriers", () => {
    const world = stockedWorld();
    const logistics = new LogisticsManager(world.buildings, world.roads);
    expect(logistics.carrierCountFor(world.warehouse.id)).toBe(1);
    expect(logistics.carrierCountFor(world.sawmillId)).toBe(1);
    const first = logistics.hireExtraCarrier(world.sawmillId);
    expect(first.carrier?.homeBuildingId).toBe(world.sawmillId);
    expect(logistics.carrierCountFor(world.sawmillId)).toBe(2);
    expect(logistics.hireExtraCarrier(world.sawmillId).reason)
      .toBe(CarrierHireRejectReason.LimitReached);
  });

  it("spends one tavern hire set per carrier and refuses hiring once supplies run out", () => {
    const world = stockedWorld();
    const logistics = new LogisticsManager(world.buildings, world.roads);
    const tavern = world.buildings.tavern!;
    ensure(logistics.hireExtraCarrier(world.sawmillId).carrier !== null, "first hire for the sawmill");
    expect(logistics.hireExtraCarrier(world.warehouse.id).reason)
      .toBe(CarrierHireRejectReason.None);
    expect([tavern.getAvailableHires(), logistics.carriers.length]).toEqual([0, 5]);
    expect(logistics.hireExtraCarrier(tavern.id).reason)
      .toBe(CarrierHireRejectReason.NotEnoughTavernSupplies);
  });

  it("carries Rum and Fish from warehouse stock to the tavern through the road network", () => {
    const { fixture, buildings, roads, warehouse } = flatWorld();
    const tavern = buildings.tavern!;
    connectRoad(fixture, roads, warehouse, tavern);
    const logistics = new LogisticsManager(buildings, roads);
    for (let i = 0; i < 4000 && tavern.getAvailableHires() < 5; i++) {
      buildings.step();
      logistics.step(100);
    }
    expect({
      hires: tavern.getAvailableHires(),
      fill: tavern.getOutputFill(),
      warehouseFish: warehouse.getGoodsCount(ResourceType.Fish),
      warehouseRum: warehouse.getGoodsCount(ResourceType.Rum)
    }).toEqual({ hires: 5, fill: 5 / 6, warehouseFish: 0, warehouseRum: 0 });
  });
});
