import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, BuildingManager, BuildingType, DeliveryEvent, LogisticsManager,
  PropType, Quarry, ResourceType, RoadGraph, RoadPlanner, VoxelGrid, Warehouse, applyRoadPlan
} from "../src";

function quarryOnRock(depositHp = 85): { grid: VoxelGrid; quarry: Quarry } {
  const grid = new VoxelGrid();
  for (let z = 0; z < 12; z++) {
    for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
  }
  expect(grid.setProp(3, 1, 3, PropType.GraniteDeposit, depositHp)).toBe(true);
  const manager = new BuildingManager(grid);
  return { grid, quarry: new Quarry(1, 5, 1, 5, manager.worldContext) };
}

describe("economy configuration", () => {
  it("accepts any Food category resource and carries nutrition across cycles", () => {
    const fish = quarryOnRock();
    expect(fish.quarry.receiveGoods(ResourceType.Fish, 1)).toBe(true);
    for (let i = 0; i < 90; i++) fish.quarry.step();
    expect(fish.quarry.getGoodsCount(ResourceType.Granite)).toBe(2);

    const bread = quarryOnRock();
    expect(bread.quarry.receiveGoods(ResourceType.Bread, 1)).toBe(true);
    for (let i = 0; i < 90; i++) bread.quarry.step();
    expect(bread.quarry.getGoodsCount(ResourceType.Granite)).toBe(2);

    const crab = quarryOnRock();
    expect(crab.quarry.receiveGoods(ResourceType.CrabMeat, 1)).toBe(true);
    for (let i = 0; i < 180; i++) crab.quarry.step();
    expect(crab.quarry.getGoodsCount(ResourceType.Granite)).toBe(4);
  });

  it("still speeds up a mine cycle when Rum arrives instead of Food", () => {
    const { quarry } = quarryOnRock();
    expect(quarry.receiveGoods(ResourceType.Rum, 1)).toBe(true);
    for (let i = 0; i < 59; i++) quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(0);
    quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(2);
  });

  it("accepts Quarry on flat ground next to a granite deposit, but not on its cells", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 2, 1, 2)).not.toBeNull();
    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.NoDeposit);
    expect(grid.setProp(7, 1, 5, PropType.GraniteDeposit, 85)).toBe(true);
    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.None);
    expect(grid.setProp(5, 1, 2, PropType.GraniteDeposit, 85)).toBe(true);
    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.DepositInFootprint);
  });

  it("delivers concrete Food resources through category matching before Rum", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 20; x++) {
        grid.setBlock(x, 0, z, x < 10 ? BlockType.GrassSoil : BlockType.SlopeRock);
      }
    }
    const buildings = new BuildingManager(grid);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 1, 4) as Warehouse;
    expect(grid.setProp(11, 1, 6, PropType.GraniteDeposit, 85)).toBe(true);
    const quarry = buildings.place(BuildingType.Quarry, 12, 1, 4) as Quarry;
    expect(quarry).not.toBeNull();
    expect(warehouse.takeGoods(ResourceType.Fish, warehouse.getGoodsCount(ResourceType.Fish))).toBe(true);
    expect(warehouse.takeGoods(ResourceType.Bread, warehouse.getGoodsCount(ResourceType.Bread))).toBe(true);

    const roads = new RoadGraph();
    roads.attachBuilding(warehouse.id, warehouse.getDoorPoint(), warehouse.getLanternPoint());
    roads.attachBuilding(quarry.id, quarry.getDoorPoint(), quarry.getLanternPoint());
    const a = roads.getAccess(warehouse.id)!;
    const b = roads.getAccess(quarry.id)!;
    const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
    expect(plan.isValid).toBe(true);
    applyRoadPlan(roads, plan);

    const logistics = new LogisticsManager(buildings, roads);
    const deliveries: DeliveryEvent[] = [];
    for (let i = 0; i < 600 && deliveries.length === 0; i++) {
      buildings.step();
      deliveries.push(...logistics.step(100));
    }
    expect(deliveries[0]).toMatchObject({ building: quarry.id, resource: ResourceType.CrabMeat });
  });
});
