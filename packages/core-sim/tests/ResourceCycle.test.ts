import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, PropType, Quarry, ResourceType, VoxelGrid
} from "../src";

function findPropCell(grid: VoxelGrid, type: PropType): { x: number; y: number; z: number; idx: number } | null {
  for (let y = 1; y < grid.height; y++) {
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        const idx = grid.getIndex(x, y, z);
        if (grid.propType[idx] === type) return { x, y, z, idx };
      }
    }
  }
  return null;
}

describe("basic resource cycle", () => {
  it("grows a forester sapling to a mature tree and lets a woodcutter fell it for Logs", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 20; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 1, 1, 1)).not.toBeNull();
    expect(buildings.place(BuildingType.ForesterHut, 9, 1, 3)).not.toBeNull();
    const woodcutter = buildings.place(BuildingType.WoodcutterHut, 11, 1, 3);
    expect(woodcutter).not.toBeNull();

    for (let i = 0; i < 100; i++) buildings.step();
    const sapling = findPropCell(grid, PropType.ForestTree);
    expect(sapling).not.toBeNull();
    expect(grid.propGrowth[sapling!.idx]).toBe(20);

    for (let i = 0; i < 200; i++) buildings.step();
    expect(grid.propGrowth[sapling!.idx]).toBe(100);
    for (let i = 0; i < 20; i++) buildings.step();
    expect(grid.propType[sapling!.idx]).toBe(PropType.None);
    expect(woodcutter!.getGoodsCount(ResourceType.Logs)).toBe(1);
  });

  it("feeds a quarry with Food-nutrition cycles and depletes a granite deposit", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
    }
    expect(grid.setProp(4, 1, 4, PropType.GraniteDeposit, 25)).toBe(true);
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 1, 1, 1)).not.toBeNull();
    const quarry = buildings.place(BuildingType.Quarry, 6, 1, 1) as Quarry | null;
    expect(quarry).not.toBeNull();
    const depositIdx = grid.getIndex(4, 1, 4);

    expect(quarry!.receiveGoods(ResourceType.Fish, 1)).toBe(true);
    for (let i = 0; i < 90; i++) quarry!.step();
    expect(grid.propHp[depositIdx]).toBe(15);
    expect(quarry!.getGoodsCount(ResourceType.Granite)).toBe(2);

    expect(quarry!.receiveGoods(ResourceType.CrabMeat, 1)).toBe(true);
    for (let i = 0; i < 180; i++) quarry!.step();
    expect(quarry!.getGoodsCount(ResourceType.Granite)).toBe(6);
    expect(grid.propType[depositIdx]).toBe(PropType.None);
  });
});
