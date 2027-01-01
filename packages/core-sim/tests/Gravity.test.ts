import { describe, expect, it } from "vitest";
import {
  BlockDamageCause, BlockEditor, BlockType, BuildingManager, BuildingType, VoxelGrid
} from "../src";
import { ensure, lay } from "./testSetup";

describe("gravity collapse", () => {
  it("collapses unsupported blocks immediately when their support is removed", () => {
    const grid = new VoxelGrid();
    lay(grid, 4, 0, 4, BlockType.WetSand);
    lay(grid, 4, 1, 4, BlockType.WetSand);
    lay(grid, 4, 2, 4, BlockType.DriftwoodPlank);
    lay(grid, 4, 3, 4, BlockType.WetSand);
    lay(grid, 5, 0, 4, BlockType.WetSand);
    lay(grid, 5, 1, 4, BlockType.WetSand);

    expect(grid.setBlock(4, 0, 4, BlockType.Air)).toBe(true);
    expect([1, 2, 3].map((y) => grid.hasSolidBlock(4, y, 4))).toEqual([false, false, false]);
    expect([1, 2, 3].map((y) => grid.blockType[grid.getIndex(4, y, 4)]))
      .toEqual([BlockType.Air, BlockType.Air, BlockType.Air]);
    expect(grid.hasSolidBlock(5, 1, 4)).toBe(true);
  });

  it("reports collapsed blocks separately from the block destroyed by damage", () => {
    const grid = new VoxelGrid();
    lay(grid, 4, 0, 4, BlockType.WetSand);
    lay(grid, 4, 1, 4, BlockType.WetSand);
    lay(grid, 4, 2, 4, BlockType.DriftwoodPlank);
    const editor = new BlockEditor(grid);

    expect(editor.damageBlock(4, 1, 4, 255, BlockDamageCause.Explosion)).toBe(true);
    expect(editor.drainEvents()).toEqual([
      { type: "BLOCK_DESTROYED", x: 4, y: 1, z: 4, cause: BlockDamageCause.Explosion },
      { type: "BLOCK_COLLAPSED", x: 4, y: 2, z: 4, cause: BlockDamageCause.Explosion }
    ]);
    expect(grid.hasSolidBlock(4, 2, 4)).toBe(false);
  });

  it("keeps the pillar carrying a building from collapsing when dug out below", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 12; z++) {
      for (let x = 0; x < 12; x++) lay(grid, x, 0, z, BlockType.WetSand);
    }
    const buildings = new BuildingManager(grid);
    ensure(buildings.place(BuildingType.Warehouse, 4, 1, 4) !== null, "warehouse");
    for (const [x, z] of [[8, 8], [9, 8], [8, 9], [9, 9], [8, 10], [9, 10]]) {
      lay(grid, x, 1, z, BlockType.WetSand);
    }
    const sawmill = buildings.place(BuildingType.Sawmill, 8, 2, 8);
    ensure(sawmill !== null, "sawmill on the raised block");

    expect(grid.setBlock(8, 0, 8, BlockType.Air)).toBe(true);
    expect(grid.hasSolidBlock(8, 1, 8)).toBe(true);
    expect(grid.setBlock(8, 1, 8, BlockType.Air)).toBe(false);
    expect(grid.buildingId[grid.getIndex(8, 2, 8)]).toBe(sawmill.id);
  });
});
