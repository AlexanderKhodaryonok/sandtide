import { describe, expect, it } from "vitest";
import { BlockType, Pathfinder, PropType, VoxelGrid, type GridPos } from "../src";
import { ensure, lay } from "./testSetup";

function flatGrid(): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < 8; z++) {
    for (let x = 0; x < 8; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
  }
  return grid;
}

function placeProp(grid: VoxelGrid, x: number, y: number, z: number, type: PropType, hp: number): void {
  ensure(grid.setProp(x, y, z, type, hp), `prop ${PropType[type]} at ${x}, ${y}, ${z}`);
}

/** Whether every step of the route moves exactly one cell sideways on the same level. */
function isCardinalRoute(grid: VoxelGrid, route: Int32Array): boolean {
  for (let i = 1; i < route.length; i++) {
    const sideways = Math.abs(grid.getX(route[i - 1]) - grid.getX(route[i])) +
      Math.abs(grid.getZ(route[i - 1]) - grid.getZ(route[i]));
    if (sideways !== 1 || grid.getY(route[i]) !== grid.getY(route[i - 1])) return false;
  }
  return true;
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
    expect(isCardinalRoute(grid, route)).toBe(true);
  });

  it("climbs onto a plank and descends from it, but not onto sand", () => {
    const grid = flatGrid();
    lay(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);
    const ground: GridPos = { x: 3, y: 1, z: 4 };
    const top: GridPos = { x: 4, y: 2, z: 4 };

    expect(pathfinder.findPath(ground, top)?.length).toBe(2);
    expect(pathfinder.findPath(top, ground)?.length).toBe(2);

    const sandGrid = flatGrid();
    lay(sandGrid, 4, 1, 2, BlockType.WetSand);
    const sandFinder = new Pathfinder(sandGrid);
    expect(sandFinder.findPath({ x: 3, y: 1, z: 2 }, { x: 4, y: 2, z: 2 })).toBeNull();
    expect(sandFinder.findPath({ x: 4, y: 2, z: 2 }, { x: 3, y: 1, z: 2 })).toBeNull();
  });

  it("climbs a two-level staircase only through planks and never two levels at once", () => {
    const grid = flatGrid();
    lay(grid, 4, 1, 4, BlockType.DriftwoodPlank);
    lay(grid, 5, 1, 4, BlockType.DriftwoodPlank);
    lay(grid, 5, 2, 4, BlockType.DriftwoodPlank);
    const pathfinder = new Pathfinder(grid);

    const path = pathfinder.findPath({ x: 3, y: 1, z: 4 }, { x: 5, y: 3, z: 4 });
    expect(path).not.toBeNull();
    expect(Array.from(path as Int32Array)).toEqual([
      grid.getIndex(3, 1, 4),
      grid.getIndex(4, 2, 4),
      grid.getIndex(5, 3, 4)
    ]);

    const tall = flatGrid();
    lay(tall, 6, 1, 4, BlockType.DriftwoodPlank);
    lay(tall, 6, 2, 4, BlockType.DriftwoodPlank);
    expect(tall.canStep(5, 1, 4, 6, 3, 4)).toBe(false);
    expect(new Pathfinder(tall).findPath({ x: 5, y: 1, z: 4 }, { x: 6, y: 3, z: 4 })).toBeNull();
  });

  it("routes around forest trees and boulders and reopens cleared cells", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    placeProp(grid, 2, 1, 2, PropType.ForestTree, 40);
    placeProp(grid, 4, 1, 2, PropType.Boulder, 120);
    expect(grid.isStandable(2, 1, 2)).toBe(false);

    const path = pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 });
    expect(path).not.toBeNull();
    expect(Array.from(path as Int32Array).every((idx) => grid.propType[idx] === PropType.None)).toBe(true);
    expect(pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 2, y: 1, z: 2 })).toBeNull();

    ensure(grid.clearProp(2, 1, 2), "clear the forest tree");
    ensure(grid.clearProp(4, 1, 2), "clear the boulder");
    expect(pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 })?.length).toBe(5);
  });

  it("routes around a cliff wall", () => {
    const grid = flatGrid();
    for (let z = 1; z <= 3; z++) lay(grid, 3, 1, z, BlockType.CliffRock);
    const pathfinder = new Pathfinder(grid);

    const path = pathfinder.findPath({ x: 1, y: 1, z: 2 }, { x: 5, y: 1, z: 2 });
    expect(path).not.toBeNull();
    expect(Array.from(path as Int32Array).every((idx) => grid.blockType[idx] !== BlockType.CliffRock))
      .toBe(true);
  });

  it("climbs a SlopeRock terrace but cannot cross CliffRock", () => {
    const grid = flatGrid();
    lay(grid, 4, 1, 2, BlockType.SlopeRock);
    lay(grid, 5, 1, 2, BlockType.CliffRock);
    lay(grid, 5, 2, 2, BlockType.CliffRock);
    const pathfinder = new Pathfinder(grid);
    const ground: GridPos = { x: 3, y: 1, z: 2 };
    const slopeTop: GridPos = { x: 4, y: 2, z: 2 };
    const cliffTop: GridPos = { x: 5, y: 3, z: 2 };

    expect(pathfinder.findPath(ground, slopeTop)?.length).toBe(2);
    expect(pathfinder.findPath(slopeTop, cliffTop)).toBeNull();
  });
});
