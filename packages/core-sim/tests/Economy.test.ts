import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, BuildingManager, BuildingType, DeliveryEvent, LogisticsManager,
  PropType, Quarry, ResourceType, RoadGraph, RoadPlanner, VoxelGrid, Warehouse, applyRoadPlan
} from "../src";
import { ensure } from "./testSetup";

function quarryOnRock(depositHp = 85): { grid: VoxelGrid; quarry: Quarry } {
  const grid = new VoxelGrid();
  for (let z = 0; z < 12; z++) {
    for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
  }
  ensure(grid.setProp(3, 1, 3, PropType.GraniteDeposit, depositHp), "granite deposit");
  const manager = new BuildingManager(grid);
  return { grid, quarry: new Quarry(1, 5, 1, 5, manager.worldContext) };
}

/** Runs a quarry on one unit of food for the given ticks; returns the granite it produced. */
function graniteAfter(resource: ResourceType, ticks: number): number {
  const { quarry } = quarryOnRock();
  ensure(quarry.receiveGoods(resource, 1), `quarry accepts ${ResourceType[resource]}`);
  for (let i = 0; i < ticks; i++) quarry.step();
  return quarry.getGoodsCount(ResourceType.Granite);
}

describe("economy configuration", () => {
  it("accepts any Food category resource and carries nutrition across cycles", () => {
    expect(graniteAfter(ResourceType.Fish, 90)).toBe(2);
    expect(graniteAfter(ResourceType.Bread, 90)).toBe(2);
    expect(graniteAfter(ResourceType.CrabMeat, 180)).toBe(4);
  });

  it("still speeds up a mine cycle when Rum arrives instead of Food", () => {
    const { quarry } = quarryOnRock();
    ensure(quarry.receiveGoods(ResourceType.Rum, 1), "quarry accepts Rum");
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
    ensure(buildings.place(BuildingType.Warehouse, 2, 1, 2) !== null, "warehouse");

    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.NoDeposit);
    ensure(grid.setProp(7, 1, 5, PropType.GraniteDeposit, 85), "deposit beside the quarry");
    expect(buildings.canPlace(BuildingType.Quarry, 5, 1, 2)).toBe(BuildRejectReason.None);
    ensure(grid.setProp(5, 1, 2, PropType.GraniteDeposit, 85), "deposit inside the quarry footprint");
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
    ensure(grid.setProp(11, 1, 6, PropType.GraniteDeposit, 85), "granite deposit");
    const quarry = buildings.place(BuildingType.Quarry, 12, 1, 4) as Quarry;
    ensure(quarry !== null, "quarry");
    ensure(warehouse.takeGoods(ResourceType.Fish, warehouse.getGoodsCount(ResourceType.Fish)), "take Fish");
    ensure(warehouse.takeGoods(ResourceType.Bread, warehouse.getGoodsCount(ResourceType.Bread)), "take Bread");

    const roads = new RoadGraph();
    roads.attachBuilding(warehouse.id, warehouse.getDoorPoint(), warehouse.getLanternPoint());
    roads.attachBuilding(quarry.id, quarry.getDoorPoint(), quarry.getLanternPoint());
    const a = roads.getAccess(warehouse.id)!;
    const b = roads.getAccess(quarry.id)!;
    const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
    ensure(plan.isValid, "road plan warehouse to quarry");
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
