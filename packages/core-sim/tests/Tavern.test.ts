import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, CarrierHireRejectReason, LogisticsManager,
  Pathfinder, ResourceType, RoadGraph, RoadPlanner, SquadManager, SquadRecruitRejectReason, SquadType,
  Tavern, VoxelGrid, Warehouse, applyRoadPlan
} from "../src";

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
  expect(warehouse).not.toBeNull();
  expect(warehouse.receiveGoods(ResourceType.Granite, 4)).toBe(true);
  const tavern = buildings.place(BuildingType.Tavern, 8, 1, 2);
  expect(tavern).not.toBeNull();
  const sawmill = buildings.place(BuildingType.Sawmill, 16, 1, 2);
  expect(sawmill).not.toBeNull();
  return { grid, buildings, warehouse, sawmillId: sawmill!.id };
}

describe("tavern hiring and buffers", () => {
  it("stores Rum and Fish in recipe ratio, opens with a hire set and spends it per hire", () => {
    const tavern = new Tavern(1, 0, 1, 0);
    expect(tavern.receiveGoods(ResourceType.Rum, 12)).toBe(true);
    expect(tavern.receiveGoods(ResourceType.Rum, 1)).toBe(false);
    expect(tavern.receiveGoods(ResourceType.Fish, 6)).toBe(true);
    expect({ hires: tavern.getAvailableHires(), fill: tavern.getOutputFill(), working: tavern.isWorking })
      .toEqual({ hires: 6, fill: 1, working: true });
    expect(tavern.consumeHire()).toBe(true);
    expect({ hires: tavern.getAvailableHires(), fill: tavern.getOutputFill() })
      .toEqual({ hires: 5, fill: 5 / 6 });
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

    expect(warehouse.receiveGoods(ResourceType.Granite, 4)).toBe(true);
    expect(warehouse.receiveGoods(ResourceType.Iron, 1)).toBe(true);
    expect(buildings.place(BuildingType.Tavern, 8, 1, 2)).not.toBeNull();
    expect(squads.recruit(SquadType.Shieldbearers).reason)
      .toBe(SquadRecruitRejectReason.NotEnoughResources);

    const tavern = buildings.tavern!;
    expect(tavern.receiveGoods(ResourceType.Rum, 2)).toBe(true);
    expect(tavern.receiveGoods(ResourceType.Fish, 1)).toBe(true);
    const result = squads.recruit(SquadType.Shieldbearers);
    expect(result.reason).toBe(SquadRecruitRejectReason.None);
    expect({
      tavernHires: tavern.getAvailableHires(),
      iron: warehouse.getGoodsCount(ResourceType.Iron),
      planks: warehouse.getGoodsCount(ResourceType.Planks)
    }).toEqual({ tavernHires: 0, iron: 0, planks: 8 });
  });

  it("hires one extra carrier per tavern buffer and caps each building at two carriers", () => {
    const { grid, buildings, warehouse, sawmillId } = flatWorld();
    const roads = new RoadGraph();
    for (const building of buildings.getAll()) {
      roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
    }
    const logistics = new LogisticsManager(buildings, roads);
    const tavern = buildings.tavern!;
    expect(tavern.receiveGoods(ResourceType.Rum, 4)).toBe(true);
    expect(tavern.receiveGoods(ResourceType.Fish, 2)).toBe(true);

    expect(logistics.carrierCountFor(warehouse.id)).toBe(1);
    expect(logistics.carrierCountFor(sawmillId)).toBe(1);
    const first = logistics.hireExtraCarrier(sawmillId);
    expect(first.carrier?.homeBuildingId).toBe(sawmillId);
    expect(logistics.carrierCountFor(sawmillId)).toBe(2);
    expect(logistics.hireExtraCarrier(sawmillId).reason)
      .toBe(CarrierHireRejectReason.LimitReached);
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
    expect(plan.isValid).toBe(true);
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
