import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, CarrierHireRejectReason, LogisticsManager,
  Pathfinder, ResourceType, RoadGraph, RoadPlanner, SquadManager, SquadRecruitRejectReason, SquadType,
  Tavern, VoxelGrid, Warehouse, applyRoadPlan
} from "../src";
import { ensure } from "./testSetup";

function flatWorld(): {
  grid: VoxelGrid;
  buildings: BuildingManager;
  warehouse: Warehouse;
  sawmillId: number;
} {
  const grid = new VoxelGrid();
  for (let z = 0; z < 14; z++) {
    for (let x = 0; x < 22; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
  }
  const buildings = new BuildingManager(grid);
  const warehouse = buildings.place(BuildingType.Warehouse, 2, 1, 2) as Warehouse;
  ensure(warehouse !== null, "warehouse");
  ensure(warehouse.receiveGoods(ResourceType.Granite, 4), "warehouse granite");
  ensure(buildings.place(BuildingType.Tavern, 8, 1, 2) !== null, "tavern");
  const sawmill = buildings.place(BuildingType.Sawmill, 16, 1, 2);
  ensure(sawmill !== null, "sawmill");
  return { grid, buildings, warehouse, sawmillId: sawmill.id };
}

/** A flat world whose tavern holds two hire sets (4 Rum + 2 Fish). */
function stockedWorld(): ReturnType<typeof flatWorld> {
  const world = flatWorld();
  const tavern = world.buildings.tavern!;
  ensure(tavern.receiveGoods(ResourceType.Rum, 4), "tavern rum");
  ensure(tavern.receiveGoods(ResourceType.Fish, 2), "tavern fish");
  return world;
}

/** Connects every building to a road network and returns the carrier pool serving it. */
function connectedLogistics(world: ReturnType<typeof flatWorld>): LogisticsManager {
  const roads = new RoadGraph();
  for (const building of world.buildings.getAll()) {
    roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
  }
  return new LogisticsManager(world.buildings, roads);
}

describe("tavern hiring and buffers", () => {
  it("stores Rum and Fish in recipe ratio, opens with a hire set and spends it per hire", () => {
    const tavern = new Tavern(1, 0, 1, 0);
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

  it("requires a built tavern with supplies and deducts its buffer and warehouse stock atomically", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
    }
    const buildings = new BuildingManager(grid);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 1, 2) as Warehouse;
    const squads = new SquadManager(grid, new Pathfinder(grid), buildings);
    expect(squads.recruit(SquadType.Shieldbearers).reason).toBe(SquadRecruitRejectReason.NoTavern);

    ensure(warehouse.receiveGoods(ResourceType.Granite, 4), "warehouse granite");
    ensure(warehouse.receiveGoods(ResourceType.Iron, 1), "warehouse iron");
    ensure(buildings.place(BuildingType.Tavern, 8, 1, 2) !== null, "tavern");
    expect(squads.recruit(SquadType.Shieldbearers).reason)
      .toBe(SquadRecruitRejectReason.NotEnoughResources);

    const tavern = buildings.tavern!;
    ensure(tavern.receiveGoods(ResourceType.Rum, 2), "tavern rum");
    ensure(tavern.receiveGoods(ResourceType.Fish, 1), "tavern fish");
    const result = squads.recruit(SquadType.Shieldbearers);
    expect(result.reason).toBe(SquadRecruitRejectReason.None);
    expect({
      tavernHires: tavern.getAvailableHires(),
      iron: warehouse.getGoodsCount(ResourceType.Iron),
      planks: warehouse.getGoodsCount(ResourceType.Planks)
    }).toEqual({ tavernHires: 0, iron: 0, planks: 8 });
  });

  it("hires one extra carrier per tavern buffer and caps each building at two carriers", () => {
    const { buildings, warehouse, sawmillId } = stockedWorld();
    const logistics = connectedLogistics({ buildings, warehouse, sawmillId } as ReturnType<typeof flatWorld>);
    expect(logistics.carrierCountFor(warehouse.id)).toBe(1);
    expect(logistics.carrierCountFor(sawmillId)).toBe(1);
    const first = logistics.hireExtraCarrier(sawmillId);
    expect(first.carrier?.homeBuildingId).toBe(sawmillId);
    expect(logistics.carrierCountFor(sawmillId)).toBe(2);
    expect(logistics.hireExtraCarrier(sawmillId).reason)
      .toBe(CarrierHireRejectReason.LimitReached);
  });

  it("spends one tavern hire set per carrier and refuses hiring once supplies run out", () => {
    const world = stockedWorld();
    const { buildings, warehouse, sawmillId } = world;
    const logistics = connectedLogistics(world);
    const tavern = buildings.tavern!;
    ensure(logistics.hireExtraCarrier(sawmillId).carrier !== null, "first hire for the sawmill");
    expect(logistics.hireExtraCarrier(warehouse.id).reason)
      .toBe(CarrierHireRejectReason.None);
    expect([tavern.getAvailableHires(), logistics.carriers.length]).toEqual([0, 5]);
    expect(logistics.hireExtraCarrier(tavern.id).reason)
      .toBe(CarrierHireRejectReason.NotEnoughTavernSupplies);
  });

  it("carries Rum and Fish from warehouse stock to the tavern through the road network", () => {
    const { grid, buildings, warehouse } = flatWorld();
    const tavern = buildings.tavern!;
    const roads = new RoadGraph();
    for (const building of buildings.getAll()) {
      roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
    }
    const a = roads.getAccess(warehouse.id)!;
    const b = roads.getAccess(tavern.id)!;
    const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
    ensure(plan.isValid, "road plan warehouse to tavern");
    applyRoadPlan(roads, plan);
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
