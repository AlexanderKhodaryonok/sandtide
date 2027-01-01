import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, CaneFarm, IronMine, PropType, Quarry, ResourceType,
  VoxelGrid, WheatFarm, Workshop
} from "../src";
import { ensure } from "./testSetup";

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

function flatGrass(width: number, depth: number): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < depth; z++) {
    for (let x = 0; x < width; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
  }
  return grid;
}

describe("basic resource cycle", () => {
  it("grows a forester sapling to a mature tree and lets a woodcutter fell it for Logs", () => {
    const grid = flatGrass(20, 12);
    const buildings = new BuildingManager(grid);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1, 1) !== null, "warehouse");
    ensure(buildings.place(BuildingType.ForesterHut, 9, 1, 3) !== null, "forester hut");
    const woodcutter = buildings.place(BuildingType.WoodcutterHut, 11, 1, 3);
    ensure(woodcutter !== null, "woodcutter hut");

    for (let i = 0; i < 100; i++) buildings.step();
    const sapling = findPropCell(grid, PropType.ForestTree);
    ensure(sapling !== null, "forester planted a sapling");
    expect(grid.propGrowth[sapling.idx]).toBe(20);

    for (let i = 0; i < 200; i++) buildings.step();
    expect(grid.propGrowth[sapling.idx]).toBe(100);
    for (let i = 0; i < 20; i++) buildings.step();
    expect(grid.propType[sapling.idx]).toBe(PropType.None);
    expect(woodcutter.getGoodsCount(ResourceType.Logs)).toBe(1);
  });

  it("plants, grows and harvests sugar cane with the farm planter", () => {
    const grid = flatGrass(18, 14);
    const buildings = new BuildingManager(grid);
    buildings.place(BuildingType.Warehouse, 1, 1, 1);
    const farm = buildings.place(BuildingType.CaneFarm, 7, 1, 4) as CaneFarm;
    expect({
      fields: farm.fields.map((field) => [field.radius, field.cells.length]),
      reserved: farm.fields.every((field) =>
        Array.from(field.cells).every((idx) => grid.fieldMask[idx] === 1)
      )
    }).toEqual({ fields: [[2, 13], [2, 13], [2, 13]], reserved: true });

    let crop: { x: number; y: number; z: number; idx: number } | null = null;
    for (let i = 0; i < 120 && crop === null; i++) {
      buildings.step();
      for (let y = 1; y < grid.height && crop === null; y++) {
        for (let z = 0; z < grid.depth && crop === null; z++) {
          for (let x = 0; x < grid.width; x++) {
            const idx = grid.getIndex(x, y, z);
            if (grid.propType[idx] === PropType.SugarCaneCrop) {
              crop = { x, y, z, idx };
              break;
            }
          }
        }
      }
    }
    if (crop === null) throw new Error("Planter did not plant any cane bed");
    expect(grid.propGrowth[crop.idx]).toBe(10);

    for (let i = 0; i < 200; i++) buildings.step();
    expect(grid.propGrowth[crop.idx]).toBe(100);
    for (let i = 0; i < 80 && farm.getGoodsCount(ResourceType.SugarCane) === 0; i++) {
      buildings.step();
    }
    expect({
      sugar: farm.getGoodsCount(ResourceType.SugarCane),
      bedRestarted: grid.propGrowth[crop.idx] < 100
    }).toEqual({ sugar: 2, bedRestarted: true });

    buildings.remove(farm.id);
    expect({
      crops: farm.fields.every((field) =>
        Array.from(field.cells).every((idx) => grid.propType[idx] === PropType.None)
      ),
      mask: farm.fields.every((field) =>
        Array.from(field.cells).every((idx) => grid.fieldMask[idx] === 0)
      )
    }).toEqual({ crops: true, mask: true });
  });

  it("grows wheat on reserved fields, harvests Grain and clears the fields on removal", () => {
    const grid = flatGrass(18, 14);
    const buildings = new BuildingManager(grid);
    buildings.place(BuildingType.Warehouse, 1, 1, 1);
    const farm = buildings.place(BuildingType.WheatFarm, 7, 1, 4) as WheatFarm;
    expect(farm.fields.every((field) =>
      Array.from(field.cells).every((idx) => grid.fieldMask[idx] === 1)
    )).toBe(true);

    let cropIdx = -1;
    for (let i = 0; i < 120 && cropIdx < 0; i++) {
      buildings.step();
      for (let y = 1; y < grid.height && cropIdx < 0; y++) {
        for (let z = 0; z < grid.depth && cropIdx < 0; z++) {
          for (let x = 0; x < grid.width; x++) {
            const idx = grid.getIndex(x, y, z);
            if (grid.propType[idx] === PropType.WheatCrop) { cropIdx = idx; break; }
          }
        }
      }
    }
    expect(cropIdx).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 200; i++) buildings.step();
    for (let i = 0; i < 160 && farm.getGoodsCount(ResourceType.Grain) === 0; i++) {
      buildings.step();
    }
    expect(farm.getGoodsCount(ResourceType.Grain)).toBe(2);

    buildings.remove(farm.id);
    expect(farm.fields.every((field) =>
      Array.from(field.cells).every((idx) => grid.propType[idx] === PropType.None && grid.fieldMask[idx] === 0)
    )).toBe(true);
  });

  it("mills Grain into Flour at the Windmill through the standard workshop cycle", () => {
    const grid = flatGrass(16, 14);
    const buildings = new BuildingManager(grid, undefined, undefined, true);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1, 1) !== null, "warehouse");
    const mill = buildings.place(BuildingType.Windmill, 7, 1, 4) as Workshop | null;
    ensure(mill !== null, "windmill");
    ensure(mill.receiveGoods(ResourceType.Grain, 1), "windmill grain");
    for (let i = 0; i < 60; i++) mill.step();
    expect(mill.getGoodsCount(ResourceType.Flour)).toBe(1);
  });

  it("feeds a quarry with Food-nutrition cycles and depletes a granite deposit", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
    }
    ensure(grid.setProp(4, 1, 4, PropType.GraniteDeposit, 25), "granite deposit");
    const buildings = new BuildingManager(grid);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1, 1) !== null, "warehouse");
    const quarry = buildings.place(BuildingType.Quarry, 6, 1, 1) as Quarry | null;
    ensure(quarry !== null, "quarry");
    const depositIdx = grid.getIndex(4, 1, 4);

    ensure(quarry.receiveGoods(ResourceType.Fish, 1), "quarry fish");
    for (let i = 0; i < 90; i++) quarry.step();
    expect(grid.propHp[depositIdx]).toBe(15);
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(2);

    ensure(quarry.receiveGoods(ResourceType.CrabMeat, 1), "quarry crab meat");
    for (let i = 0; i < 180; i++) quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(6);
    expect(grid.propType[depositIdx]).toBe(PropType.None);
  });

  it("mines iron ore from an ore vein and depletes it", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 16; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
    }
    ensure(grid.setProp(4, 1, 4, PropType.OreVein, 25), "ore vein");
    const buildings = new BuildingManager(grid);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1, 1) !== null, "warehouse");
    const mine = buildings.place(BuildingType.IronMine, 6, 1, 1) as IronMine | null;
    ensure(mine !== null, "iron mine");
    const depositIdx = grid.getIndex(4, 1, 4);

    ensure(mine.receiveGoods(ResourceType.Fish, 1), "mine fish");
    for (let i = 0; i < 90; i++) mine.step();
    expect(mine.getGoodsCount(ResourceType.IronOre)).toBe(2);

    ensure(mine.receiveGoods(ResourceType.CrabMeat, 1), "mine crab meat");
    for (let i = 0; i < 180; i++) mine.step();
    expect(grid.propType[depositIdx]).toBe(PropType.None);
    expect(mine.getGoodsCount(ResourceType.IronOre)).toBe(6);
  });
});
