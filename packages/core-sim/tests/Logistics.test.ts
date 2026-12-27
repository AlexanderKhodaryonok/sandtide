import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, DeliveryEvent, Distillery, LogisticsManager, Pathfinder,
  Quarry, ResourceType, Sawmill, VoxelGrid, Warehouse, Workshop
} from "../src";

function flatWorld(): {
  grid: VoxelGrid;
  buildings: BuildingManager;
  logistics: LogisticsManager;
  warehouse: Warehouse;
} {
  const grid = new VoxelGrid();
  for (let z = 0; z < 12; z++) {
    for (let x = 0; x < 16; x++) expect(grid.setBlock(x, 0, z, BlockType.WetSand)).toBe(true);
  }
  const buildings = new BuildingManager(grid);
  const warehouse = buildings.place(BuildingType.Warehouse, 4, 1, 4) as Warehouse;
  expect(warehouse).not.toBeNull();
  const logistics = new LogisticsManager(grid, new Pathfinder(grid), buildings);
  return { grid, buildings, logistics, warehouse };
}

function layTrail(grid: VoxelGrid, cells: readonly (readonly [number, number])[]): void {
  for (const [x, z] of cells) expect(grid.setTrail(x, 1, z, true)).toBe(true);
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
    for (let i = 0; i < 39; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);
    for (let i = 0; i < 40 * 8; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);

    const distillery = new Distillery(2, 0, 1, 0);
    expect(distillery.receiveGoods(ResourceType.Planks, 1)).toBe(true);
    for (let i = 0; i < 50; i++) distillery.step();
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(1);

    const quarry = new Quarry(3, 0, 1, 0);
    expect(quarry.receiveGoods(ResourceType.Rum, 1)).toBe(true);
    for (let i = 0; i < 60; i++) quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Cannonballs)).toBe(2);
  });

  it("waits for a trail and then carries a sawmill's plank to the warehouse", () => {
    const { grid, buildings, logistics, warehouse } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 1, 4) as Workshop;
    expect(sawmill).not.toBeNull();
    for (let i = 0; i < 40; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);

    expect(logistics.step(100)).toEqual([]);
    expect(logistics.queueLength).toBe(1);
    expect(buildings.getStock(ResourceType.Planks)).toBe(19);

    layTrail(grid, [[6, 4]]);
    const events = runUntil(buildings, logistics, () => buildings.getStock(ResourceType.Planks) === 20, 100);
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: warehouse.id,
      resource: ResourceType.Planks, amount: 1
    }));
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
  });

  it("carries producer output straight to a consumer that has room", () => {
    const { grid, buildings, logistics, warehouse } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 1, 4) as Workshop;
    const distillery = buildings.place(BuildingType.Distillery, 10, 1, 4) as Workshop;
    expect([sawmill, distillery].every((building) => building !== null)).toBe(true);
    layTrail(grid, [[6, 4], [6, 3], [7, 3], [8, 3], [9, 3], [9, 4]]);
    expect(warehouse.takeGoods(ResourceType.Planks, warehouse.getGoodsCount(ResourceType.Planks))).toBe(true);

    const events = runUntil(
      buildings, logistics, () => distillery.getReceiveRoom() < 6, 200
    );
    expect(events).toContainEqual(expect.objectContaining({
      type: "RESOURCE_DELIVERED", building: distillery.id,
      resource: ResourceType.Planks, amount: 1
    }));
    expect(buildings.getStock(ResourceType.Planks)).toBe(0);
  });

  it("promises no more loads than the warehouse has room for", () => {
    const { grid, buildings, logistics, warehouse } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, 7, 1, 4) as Workshop;
    expect(sawmill).not.toBeNull();
    layTrail(grid, [[6, 4]]);
    for (let i = 0; i < 40 * 8; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);

    expect(warehouse.receiveGoods(ResourceType.Rum, warehouse.getReceiveRoom() - 1)).toBe(true);
    expect(warehouse.getReceiveRoom()).toBe(1);
    logistics.step(100);

    const promised = logistics.queueLength + logistics.carriers.filter((c) => c.bringsTo(warehouse.id)).length;
    expect(promised).toBe(1);
  });
});
