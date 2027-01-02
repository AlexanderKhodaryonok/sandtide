import { describe, expect, it } from "vitest";
import {
  HeightmapPathfinder, MoveStatus, NaturalObjectType, SurfaceType, Walker
} from "../src";
import { ensure } from "./testSetup";
import { makeSpec, makeWorld } from "./worldSetup";

describe("heightmap walker", () => {
  it("walks x/z cells and derives its height from the terrain", () => {
    const { world, objects } = makeWorld(8, 3, SurfaceType.Grass, 2);
    const pathfinder = new HeightmapPathfinder(world, objects);
    const walker = new Walker(world, objects, pathfinder, { x: 1, z: 1 });
    expect(walker.moveTo(4, 1)).toBe(MoveStatus.Started);
    let status: MoveStatus = MoveStatus.None;
    for (let i = 0; i < 20 && status !== MoveStatus.Arrived; i++) {
      status = walker.step(100);
    }
    expect([walker.x, walker.z, walker.elevation, status]).toEqual([4, 1, 2, MoveStatus.Arrived]);
  });

  it("times a climb longer than a flat step and retreats from a newly blocked cell", () => {
    const { world, objects } = makeWorld(5, 3, SurfaceType.Grass, 2);
    world.grid.elevation[world.flatIndex(2, 1)] = 3;
    const pathfinder = new HeightmapPathfinder(world, objects);
    const walker = new Walker(
      world, objects, pathfinder, { x: 0, z: 1 }, { walkMsPerCell: 100, climbMsPerCell: 300 }
    );
    expect(walker.moveTo(1, 1)).toBe(MoveStatus.Started);
    expect(walker.stepDurationMs).toBe(100);
    expect(walker.step(100)).toBe(MoveStatus.Arrived);
    expect(walker.moveTo(2, 1)).toBe(MoveStatus.Started);
    expect(walker.stepDurationMs).toBe(300);

    const blocked = makeWorld(5, 3, SurfaceType.Grass, 2);
    const blockedFinder = new HeightmapPathfinder(blocked.world, blocked.objects);
    const rerouting = new Walker(blocked.world, blocked.objects, blockedFinder, { x: 1, z: 1 });
    expect(rerouting.moveTo(3, 1)).toBe(MoveStatus.Started);
    ensure(blocked.objects.addFromSpec(
      makeSpec(NaturalObjectType.ForestTree, 2, 1)
    ) > 0, "tree blocks the route");
    let blockedStatus: MoveStatus = MoveStatus.None;
    let touchedTree = false;
    for (let i = 0; i < 40 && blockedStatus !== MoveStatus.Arrived; i++) {
      blockedStatus = rerouting.step(100);
      if (rerouting.x === 2 && rerouting.z === 1) touchedTree = true;
    }
    expect([rerouting.x, rerouting.z, touchedTree, blockedStatus])
      .toEqual([3, 1, false, MoveStatus.Arrived]);
  });
});
