import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, BuildingManager, BuildingType, DeliveryEvent, LogisticsManager,
  Quarry, ResourceType, RoadGraph, RoadPlanner, VoxelGrid, Warehouse, applyRoadPlan
} from "../src";

describe("economy configuration", () => {
  it("accepts any Food category resource and carries nutrition across cycles", () => {
    const fishMine = new Quarry(1, 0, 1, 0);
    expect(fishMine.receiveGoods(ResourceType.Fish, 1)).toBe(true);
    for (let i = 0; i < 90; i++) fishMine.step();
    expect(fishMine.getGoodsCount(ResourceType.Cannonballs)).toBe(2);

    const breadMine = new Quarry(2, 0, 1, 0);
    expect(breadMine.receiveGoods(ResourceType.Bread, 1)).toBe(true);
    for (let i = 0; i < 90; i++) breadMine.step();
    expect(breadMine.getGoodsCount(ResourceType.Cannonballs)).toBe(2);

    const crabMine = new Quarry(3, 0, 1, 0);
    expect(crabMine.receiveGoods(ResourceType.CrabMeat, 1)).toBe(true);
    for (let i = 0; i < 90; i++) crabMine.step();
    expect(crabMine.getGoodsCount(ResourceType.Cannonballs)).toBe(2);
    for (let i = 0; i < 90; i++) crabMine.step();
    expect(crabMine.getGoodsCount(ResourceType.Cannonballs)).toBe(4);
  });

  it("still speeds up a mine cycle when Rum arrives instead of Food", () => {
    const boosted = new Quarry(1, 0, 1, 0);
    expect(boosted.receiveGoods(ResourceType.Rum, 1)).toBe(true);
    for (let i = 0; i < 59; i++) boosted.step();
    expect(boosted.getGoodsCount(ResourceType.Cannonballs)).toBe(0);
    boosted.step();
    expect(boosted.getGoodsCount(ResourceType.Cannonballs)).toBe(2);
  });

  it("accepts Quarry only on Rock terrain from allowedTerrains", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) {
        grid.setBlock(x, 0, z, x < 8 ? BlockType.WetSand : BlockType.SlopeRock);
      }
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 2, 1, 2)).not.toBeNull();
    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.TerrainNotAllowed);
    expect(buildings.canPlace(BuildingType.Quarry, 9, 1, 2)).toBe(BuildRejectReason.None);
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
    const quarry = buildings.place(BuildingType.Quarry, 12, 1, 4) as Quarry;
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
