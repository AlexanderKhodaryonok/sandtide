import { describe, expect, it } from "vitest";
import {
  BlockDamageCause, BlockEditor, BlockType, BuildingManager, BuildingType, VoxelGrid
} from "../src";

describe("gravity collapse", () => {
  it("collapses unsupported blocks immediately when their support is removed", () => {
    const grid = new VoxelGrid();
    expect(grid.setBlock(4, 0, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(4, 1, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(4, 2, 4, BlockType.DriftwoodPlank)).toBe(true);
    expect(grid.setBlock(4, 3, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(5, 0, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(5, 1, 4, BlockType.WetSand)).toBe(true);

    expect(grid.setBlock(4, 0, 4, BlockType.Air)).toBe(true);

    for (let y = 1; y <= 3; y++) {
      expect(grid.hasSolidBlock(4, y, 4)).toBe(false);
      expect(grid.blockType[grid.getIndex(4, y, 4)]).toBe(BlockType.Air);
    }
    expect(grid.hasSolidBlock(5, 1, 4)).toBe(true);
  });

  it("reports collapsed blocks separately from the block destroyed by damage", () => {
    const grid = new VoxelGrid();
    expect(grid.setBlock(4, 0, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(4, 1, 4, BlockType.WetSand)).toBe(true);
    expect(grid.setBlock(4, 2, 4, BlockType.DriftwoodPlank)).toBe(true);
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
      for (let x = 0; x < 12; x++) expect(grid.setBlock(x, 0, z, BlockType.WetSand)).toBe(true);
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 4, 1, 4)).not.toBeNull();
    for (const [x, z] of [[8, 8], [9, 8], [8, 9], [9, 9], [8, 10], [9, 10]]) {
      expect(grid.setBlock(x, 1, z, BlockType.WetSand)).toBe(true);
    }
    const sawmill = buildings.place(BuildingType.Sawmill, 8, 2, 8);
    expect(sawmill).not.toBeNull();

    expect(grid.setBlock(8, 0, 8, BlockType.Air)).toBe(true);
    expect(grid.hasSolidBlock(8, 1, 8)).toBe(true);
    expect(grid.setBlock(8, 1, 8, BlockType.Air)).toBe(false);
    expect(grid.buildingId[grid.getIndex(8, 2, 8)]).toBe(sawmill?.id);
  });
});
