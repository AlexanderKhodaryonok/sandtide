import { describe, expect, it } from "vitest";
import {
  HeightmapRoadGraph, HeightmapRoadPlanner, NaturalObjectType
} from "../src";
import { makeSpec, makeWorld } from "./worldSetup";
import { ensure } from "./testSetup";

describe("heightmap roads", () => {
  it("plans flat-cell routes around impassable cliffs and sea", () => {
    const { world, objects } = makeWorld(7, 3);
    world.grid.elevation[world.flatIndex(3, 1)] = 4;
    world.grid.elevation[world.flatIndex(3, 2)] = 4;
    const planner = new HeightmapRoadPlanner(world, objects);
    const path = planner.planCells(1, 1, 5, 1);
    ensure(path !== null, "route around cliff cells");
    expect(path.length).toBe(7);
    expect(Array.from(path).every((flat) => world.elevationFlat(flat) <= 3)).toBe(true);
    expect(planner.validate(path)).toBe(-1);

    const walled = makeWorld(5, 3);
    for (let z = 0; z < 3; z++) walled.world.grid.elevation[walled.world.flatIndex(2, z)] = 4;
    expect(new HeightmapRoadPlanner(walled.world, walled.objects).planCells(0, 1, 4, 1))
      .toBeNull();
  });

  it("clears trees on a committed road but blocks boulders and fields", () => {
    const { world, objects } = makeWorld(5, 3);
    const treeCell = world.flatIndex(2, 1);
    const palm = objects.addFromSpec(makeSpec(NaturalObjectType.PalmTree, 2, 1));
    ensure(palm > 0, "palm added");
    const planner = new HeightmapRoadPlanner(world, objects);
    const path = planner.planCells(1, 1, 3, 1);
    ensure(path !== null, "road path through tree cell");
    expect(path.includes(treeCell)).toBe(true);

    const graph = new HeightmapRoadGraph(world, objects);
    const roadId = graph.addRoad(Array.from(path));
    ensure(roadId > 0, "road added");
    expect(objects.get(palm)).toBeNull();
    expect(world.roadMask[treeCell]).toBe(1);
    const route = graph.findRoute(world.flatIndex(1, 1), world.flatIndex(3, 1));
    expect(route === null ? null : Array.from(route)).toEqual(Array.from(path));

    const blocked = makeWorld(5, 3);
    ensure(blocked.world.reserveFieldCells(1, [blocked.world.flatIndex(2, 1)]), "field");
    const detour = new HeightmapRoadPlanner(blocked.world, blocked.objects)
      .planCells(1, 1, 3, 1);
    ensure(detour !== null, "detour around field");
    expect([detour.length, detour.includes(blocked.world.flatIndex(2, 1))])
      .toEqual([5, false]);
  });

  it("connects overlapping roads and releases shared cells last", () => {
    const { world, objects } = makeWorld(7, 7);
    const graph = new HeightmapRoadGraph(world, objects);
    const horizontal: number[] = [];
    for (let x = 1; x <= 4; x++) horizontal.push(world.flatIndex(x, 2));
    const vertical: number[] = [];
    for (let z = 2; z <= 5; z++) vertical.push(world.flatIndex(4, z));
    const first = graph.addRoad(horizontal);
    const second = graph.addRoad(vertical);
    ensure(first > 0 && second > 0, "both roads added");

    const route = graph.findRoute(world.flatIndex(1, 2), world.flatIndex(4, 5));
    expect(route?.length).toBe(7);
    const shared = world.flatIndex(4, 2);
    expect(graph.removeRoad(first)).toBe(true);
    expect(world.roadMask[shared]).toBe(1);
    expect(graph.removeRoad(second)).toBe(true);
    expect(world.roadMask[shared]).toBe(0);
  });

  it("marks roads broken when a cell becomes occupied and recovers when clear", () => {
    const { world, objects } = makeWorld(6, 3);
    const graph = new HeightmapRoadGraph(world, objects);
    const cells: number[] = [];
    for (let x = 1; x <= 4; x++) cells.push(world.flatIndex(x, 1));
    ensure(graph.addRoad(cells) > 0, "road added");
    const from = world.flatIndex(1, 1);
    const to = world.flatIndex(4, 1);
    const middle = world.flatIndex(2, 1);
    world.buildingId[middle] = 9;
    expect(graph.revalidate()).toBe(1);
    expect(graph.findRoute(from, to)).toBeNull();
    world.buildingId[middle] = -1;
    expect(graph.revalidate()).toBe(0);
    expect(graph.findRoute(from, to)?.length).toBe(4);
  });
});
