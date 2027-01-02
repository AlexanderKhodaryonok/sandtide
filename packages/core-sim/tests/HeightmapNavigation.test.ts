import { describe, expect, it } from "vitest";
import {
  NaturalObjectType, SurfaceType, HeightmapPathfinder
} from "../src";
import { makeSpec, makeWorld, setSea } from "./worldSetup";
import { ensure } from "./testSetup";

describe("HeightmapPathfinder", () => {
  it("returns deterministic cardinal flat-cell paths", () => {
    const { world, objects } = makeWorld(8, 6);
    const pathfinder = new HeightmapPathfinder(world, objects);
    const path = pathfinder.findPath(1, 1, 4, 1);
    ensure(path !== null, "straight path found");
    const expected = [1, 2, 3, 4].map((x) => world.flatIndex(x, 1));
    expect(Array.from(path)).toEqual(expected);
    expect(pathfinder.validatePath(path)).toBe(-1);
    const again = pathfinder.findPath(1, 1, 4, 1);
    expect(again === null ? null : Array.from(again)).toEqual(expected);
  });

  it("prefers a longer flat detour when repeated climbs are more expensive", () => {
    const { world, objects } = makeWorld(5, 3, SurfaceType.Grass, 2);
    world.grid.elevation[world.flatIndex(1, 1)] = 3;
    world.grid.elevation[world.flatIndex(2, 1)] = 2;
    world.grid.elevation[world.flatIndex(3, 1)] = 3;
    const pathfinder = new HeightmapPathfinder(world, objects);
    const path = pathfinder.findPath(0, 1, 4, 1);
    ensure(path !== null, "detour path found");
    expect(path.length).toBe(7);
    expect(Array.from(path).every((flat) =>
      world.elevationFlat(flat) === 2)).toBe(true);
    expect(pathfinder.validatePath(path)).toBe(-1);
  });

  it("allows one-tier steps and blocks cliffs steeper than one tier", () => {
    const { world, objects } = makeWorld(5, 3);
    for (let z = 0; z < 3; z++) world.grid.elevation[world.flatIndex(2, z)] = 3;
    const pathfinder = new HeightmapPathfinder(world, objects);
    const step = pathfinder.findPath(0, 1, 4, 1);
    ensure(step !== null, "one-tier step is allowed");
    expect(step.length).toBe(5);
    expect(pathfinder.validatePath(step)).toBe(-1);

    for (let z = 0; z < 3; z++) world.grid.elevation[world.flatIndex(2, z)] = 4;
    expect(pathfinder.findPath(0, 1, 4, 1)).toBeNull();
  });

  it("treats sea and building cells as impassable", () => {
    const seaWorld = makeWorld(5, 3);
    for (let z = 0; z < 3; z++) setSea(seaWorld.world, 2, z);
    expect(new HeightmapPathfinder(seaWorld.world, seaWorld.objects)
      .findPath(0, 1, 4, 1)).toBeNull();

    const buildingWorld = makeWorld(5, 3);
    const blocked = buildingWorld.world.flatIndex(2, 1);
    ensure(buildingWorld.world.reserveBuildingCells(1, [blocked]), "building cell");
    const path = new HeightmapPathfinder(buildingWorld.world, buildingWorld.objects)
      .findPath(1, 1, 3, 1);
    ensure(path !== null, "route around building");
    expect(path.includes(blocked)).toBe(false);
    expect(path.length).toBe(5);
  });

  it("lets walkers cross fields but not trees", () => {
    const fieldWorld = makeWorld(5, 3);
    const fieldCell = fieldWorld.world.flatIndex(2, 1);
    ensure(fieldWorld.world.reserveFieldCells(1, [fieldCell]), "field cell");
    const overField = new HeightmapPathfinder(fieldWorld.world, fieldWorld.objects)
      .findPath(1, 1, 3, 1);
    expect(overField?.length).toBe(3);

    const treeWorld = makeWorld(5, 3);
    const treeCell = treeWorld.world.flatIndex(2, 1);
    ensure(treeWorld.objects.addFromSpec(
      makeSpec(NaturalObjectType.ForestTree, 2, 1)
    ) > 0, "tree added");
    const aroundTree = new HeightmapPathfinder(treeWorld.world, treeWorld.objects)
      .findPath(1, 1, 3, 1);
    ensure(aroundTree !== null, "route around tree");
    expect(aroundTree.includes(treeCell)).toBe(false);
    expect(aroundTree.length).toBe(5);
  });
});
