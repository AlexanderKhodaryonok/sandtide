import { describe, expect, it } from "vitest";
import { BlockType, Pathfinder, PathMode, PropType, VoxelGrid, type GridPos } from "../src";

function flatGrid(): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < 8; z++) {
    for (let x = 0; x < 8; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
  }
  return grid;
}

function raise(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType = BlockType.WetSand): void {
  expect(grid.setBlock(x, y, z, type)).toBe(true);
}

describe("Pathfinder A*", () => {
  it("takes cardinal steps only, without cutting diagonal corners", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);

    expect(grid.canStep(1, 1, 1, 2, 1, 2)).toBe(false);
    const path = pathfinder.findPath({ x: 1, y: 1, z: 1 }, { x: 4, y: 1, z: 4 });
    expect(path).not.toBeNull();
    const route = path as Int32Array;
    expect(route.length).toBe(7);
    expect(pathfinder.validatePath(route)).toBe(-1);

    for (let i = 1; i < route.length; i++) {
      const ax = grid.getX(route[i - 1]);
      const az = grid.getZ(route[i - 1]);
      const bx = grid.getX(route[i]);
      const bz = grid.getZ(route[i]);
      expect(Math.abs(ax - bx) + Math.abs(az - bz)).toBe(1);
      expect(grid.getY(route[i])).toBe(grid.getY(route[i - 1]));
    }
  });

  it("climbs onto a plank and descends from it, but not onto sand", () => {
    const grid = flatGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);
    const ground: GridPos = { x: 3, y: 1, z: 4 };
    const top: GridPos = { x: 4, y: 2, z: 4 };

    expect(pathfinder.findPath(ground, top)?.length).toBe(2);
    expect(pathfinder.findPath(top, ground)?.length).toBe(2);

    const sandGrid = flatGrid();
    raise(sandGrid, 4, 1, 2);
    const sandFinder = new Pathfinder(sandGrid);
    expect(sandFinder.findPath({ x: 3, y: 1, z: 2 }, { x: 4, y: 2, z: 2 })).toBeNull();
    expect(sandFinder.findPath({ x: 4, y: 2, z: 2 }, { x: 3, y: 1, z: 2 })).toBeNull();
  });

  it("climbs a two-level staircase only through planks and never two levels at once", () => {
    const grid = flatGrid();
    raise(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 5, 1, 4, BlockType.DriftwoodPlank);
    raise(grid, 5, 2, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);

    const path = pathfinder.findPath({ x: 3, y: 1, z: 4 }, { x: 5, y: 3, z: 4 });
    expect(path).not.toBeNull();
    expect(Array.from(path as Int32Array)).toEqual([
      grid.getIndex(3, 1, 4),
      grid.getIndex(4, 2, 4),
      grid.getIndex(5, 3, 4)
    ]);

    const tall = flatGrid();
    raise(tall, 6, 1, 4, BlockType.DriftwoodPlank);
    raise(tall, 6, 2, 4, BlockType.DriftwoodPlank);
    expect(tall.canStep(5, 1, 4, 6, 3, 4)).toBe(false);
    expect(new Pathfinder(tall).findPath({ x: 5, y: 1, z: 4 }, { x: 6, y: 3, z: 4 })).toBeNull();
  });

  it("routes strictly on connected trails and refuses a cut trail", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    const start: GridPos = { x: 1, y: 1, z: 1 };
    const goal: GridPos = { x: 6, y: 1, z: 1 };

    for (let z = 1; z <= 3; z++) raiseTrail(grid, 1, z);
    for (let x = 2; x <= 6; x++) raiseTrail(grid, x, 3);
    raiseTrail(grid, 6, 2);
    raiseTrail(grid, 6, 1);

    const trailPath = pathfinder.findPath(start, goal, PathMode.RequireTrail);
    expect(trailPath).not.toBeNull();
    for (const idx of trailPath as Int32Array) expect(grid.isTrailIndex(idx)).toBe(true);
    expect(pathfinder.findPath(start, goal)?.length).toBe(6);

    expect(grid.setTrail(4, 1, 3, false)).toBe(true);
    expect(pathfinder.findPath(start, goal, PathMode.RequireTrail)).toBeNull();
  });

  it("routes around forest trees and boulders and reopens cleared cells", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    expect(grid.setProp(2, 1, 2, PropType.ForestTree, 40)).toBe(true);
    expect(grid.setProp(4, 1, 2, PropType.Boulder, 120)).toBe(true);
    expect(grid.isStandable(2, 1, 2)).toBe(false);

    const path = pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 });
    expect(path).not.toBeNull();
    for (const idx of path as Int32Array) expect(grid.propType[idx]).toBe(PropType.None);
    expect(pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 2, y: 1, z: 2 })).toBeNull();

    expect(grid.clearProp(2, 1, 2)).toBe(true);
    expect(grid.clearProp(4, 1, 2)).toBe(true);
    expect(pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 })?.length).toBe(5);
  });

  it("routes around a cliff wall", () => {
    const grid = flatGrid();
    for (let z = 1; z <= 3; z++) raise(grid, 3, 1, z, BlockType.CliffRock);
    const pathfinder = new Pathfinder(grid);

    const path = pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 });
    expect(path).not.toBeNull();
    for (const idx of path as Int32Array) {
      expect(grid.blockType[idx]).not.toBe(BlockType.CliffRock);
    }
  });

  it("climbs a SlopeRock terrace but cannot cross CliffRock", () => {
    const grid = flatGrid();
    raise(grid, 4, 1, 2, BlockType.SlopeRock);
    raise(grid, 5, 1, 2, BlockType.CliffRock);
    raise(grid, 5, 2, 2, BlockType.CliffRock);
    const pathfinder = new Pathfinder(grid);
    const ground: GridPos = { x: 3, y: 1, z: 2 };
    const slopeTop: GridPos = { x: 4, y: 2, z: 2 };
    const cliffTop: GridPos = { x: 5, y: 3, z: 2 };

    expect(pathfinder.findPath(ground, slopeTop)?.length).toBe(2);
    expect(pathfinder.findPath(slopeTop, cliffTop)).toBeNull();
  });
});

function raiseTrail(grid: VoxelGrid, x: number, z: number): void {
  expect(grid.setTrail(x, 1, z, true)).toBe(true);
}
