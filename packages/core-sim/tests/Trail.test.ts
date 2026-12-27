import { describe, expect, it } from "vitest";
import unitsConfig from "../../shared-data/units.json";
import {
  BlockType, BuildingManager, BuildingType, Carrier, CarrierState, LogisticsManager, MoveStatus,
  Pathfinder, PathMode, ResourceType, SimulationEngine, VoxelGrid, Workshop
} from "../src";

function flatGrid(): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < grid.depth; z++) {
    for (let x = 0; x < grid.width; x++) {
      grid.setBlock(x, 0, z, BlockType.WetSand);
    }
  }
  return grid;
}

/** Trail from (2, 5) to (12, 5) that detours north to z = 2, longer than walking straight. */
function paintDetour(grid: VoxelGrid): void {
  for (let z = 5; z >= 2; z--) grid.setTrail(2, 1, z, true);
  for (let x = 2; x <= 12; x++) grid.setTrail(x, 1, 2, true);
  for (let z = 2; z <= 5; z++) grid.setTrail(12, 1, z, true);
}

const START = { x: 2, y: 1, z: 5 };
const GOAL = { x: 12, y: 1, z: 5 };

describe("sand trails", () => {
  it("can only be drawn on free standable sand and are cleaned up with the terrain", () => {
    const grid = flatGrid();
    expect(grid.canPlaceTrail(5, 1, 5)).toBe(true);
    expect(grid.setTrail(5, 1, 5, true)).toBe(true);
    expect(grid.hasTrailAt(5, 1, 5)).toBe(true);
    const version = grid.trailVersion;
    expect(grid.setTrail(5, 1, 5, true)).toBe(false);
    expect(grid.trailVersion).toBe(version);

    // Not in the air, not in a solid block, not on the sea.
    expect(grid.setTrail(5, 2, 5, true)).toBe(false);
    expect(grid.setTrail(5, 0, 5, true)).toBe(false);
    expect(new VoxelGrid().setTrail(5, 1, 5, true)).toBe(false);
    expect(grid.setTrail(-1, 1, 5, true)).toBe(false);

    // Putting a block into the trail cell removes the trail.
    expect(grid.setBlock(5, 1, 5, BlockType.DriftwoodPlank)).toBe(true);
    expect(grid.hasTrailAt(5, 1, 5)).toBe(false);

    // Digging the support out removes the trail above it.
    expect(grid.setTrail(6, 1, 5, true)).toBe(true);
    expect(grid.setBlock(6, 0, 5, BlockType.Air)).toBe(true);
    expect(grid.hasTrailAt(6, 1, 5)).toBe(false);

    // Flooding washes a trail away.
    expect(grid.setTrail(7, 1, 5, true)).toBe(true);
    grid.waterLevel[grid.getIndex(7, 1, 5)] = 2;
    grid.clearSubmergedTrails();
    expect(grid.hasTrailAt(7, 1, 5)).toBe(false);
    expect(grid.trailMask[grid.getIndex(7, 1, 5)]).toBe(0);
  });

  it("clears trails under a building and accepts SET_TRAIL from the engine", () => {
    const grid = flatGrid();
    expect(grid.setTrail(3, 1, 3, true)).toBe(true);
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 3, 1, 3)).not.toBeNull();
    expect(grid.trailMask[grid.getIndex(3, 1, 3)]).toBe(0);
    expect(grid.hasTrailAt(3, 1, 3)).toBe(false);

    const sim = new SimulationEngine();
    sim.executeCommand({ type: "SET_TRAIL", x: 303, y: 1, z: 316, on: true });
    expect(sim.grid.hasTrailAt(303, 1, 316)).toBe(true);
    sim.executeCommand({ type: "SET_TRAIL", x: 303, y: 1, z: 316, on: false });
    expect(sim.grid.hasTrailAt(303, 1, 316)).toBe(false);
  });

  it("routes strictly on a connected trail and returns no route when it is cut", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    paintDetour(grid);

    const any = pathfinder.findPath(START, GOAL, PathMode.Any);
    expect(any).not.toBeNull();
    expect(any!.length).toBe(11);

    for (const mode of [PathMode.PreferTrail, PathMode.RequireTrail]) {
      const path = pathfinder.findPath(START, GOAL, mode);
      expect(path, String(mode)).not.toBeNull();
      expect(path!.length, String(mode)).toBe(17);
    }
    const trailPath = pathfinder.findPath(START, GOAL, PathMode.RequireTrail)!;
    for (let i = 0; i < trailPath.length; i++) {
      expect(grid.isTrailIndex(trailPath[i])).toBe(true);
    }

    // The starting cell is exempt, so a carrier standing just off the trail can step onto it.
    expect(grid.setTrail(START.x, START.y, START.z, false)).toBe(true);
    expect(pathfinder.findPath(START, GOAL, PathMode.RequireTrail)!.length).toBe(17);
    expect(grid.setTrail(START.x, START.y, START.z, true)).toBe(true);

    // Cutting the detour leaves no strict route at all; there is no off-trail fallback.
    expect(grid.setTrail(7, 1, 2, false)).toBe(true);
    expect(pathfinder.findPath(START, GOAL, PathMode.RequireTrail)).toBeNull();
    expect(pathfinder.findPath(START, GOAL, PathMode.PreferTrail)).not.toBeNull();
  });

  it("walks carriers along the trail at their normal walking speed", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    const buildings = new BuildingManager(grid);
    paintDetour(grid);

    const carrier = new Carrier(grid, pathfinder, START, 0, buildings);
    expect(carrier.moveTo(GOAL.x, GOAL.y, GOAL.z)).toBe(MoveStatus.Started);
    const baseMs = Math.round(1000 / unitsConfig.carrier.walkSpeedCellsPerSec);
    expect(carrier.stepDurationMs).toBe(baseMs);

    // It takes the longer trail detour rather than cutting straight across the sand.
    let guard = 0;
    let onTrail = true;
    while (carrier.isMoving && guard < 500) {
      carrier.step(100);
      expect(grid.hasTrailAt(carrier.x, carrier.y, carrier.z)).toBe(true);
      onTrail = onTrail && grid.hasTrailAt(carrier.x, carrier.y, carrier.z);
      guard++;
    }
    expect(onTrail).toBe(true);
    expect(guard).toBeLessThan(500);
    expect([carrier.x, carrier.y, carrier.z]).toEqual([GOAL.x, GOAL.y, GOAL.z]);

    // Carriers cannot step onto plain sand: no trail means no route.
    const offTrail = new Carrier(grid, pathfinder, { x: 2, y: 1, z: 8 }, 1, buildings);
    expect(offTrail.moveTo(8, 1, 8)).toBe(MoveStatus.Rejected);
  });

  it("stops a carrier in place when the trail ahead is destroyed and lets it continue once restored", () => {
    const grid = flatGrid();
    const pathfinder = new Pathfinder(grid);
    for (let x = 2; x <= 12; x++) grid.setTrail(x, 1, 5, true);
    const buildings = new BuildingManager(grid);
    const carrier = new Carrier(grid, pathfinder, { x: 2, y: 1, z: 5 }, 0, buildings);
    expect(carrier.moveTo(12, 1, 5)).toBe(MoveStatus.Started);

    for (let i = 0; i < 12; i++) carrier.step(100);
    expect(carrier.x).toBeGreaterThan(2);
    expect(carrier.x).toBeLessThan(12);

    // Erase a cell ahead of the carrier: it stops where it stands and waits.
    expect(grid.setTrail(8, 1, 5, false)).toBe(true);
    for (let i = 0; i < 40; i++) carrier.step(100);
    const stoppedX = carrier.x;
    const stoppedZ = carrier.z;
    expect(carrier.isMoving).toBe(false);
    expect([carrier.x, carrier.y, carrier.z]).toEqual([stoppedX, carrier.y, stoppedZ]);
    expect(carrier.x).toBeLessThan(8);

    // When the trail is back, the next route opens and the carrier finishes the trip.
    expect(grid.setTrail(8, 1, 5, true)).toBe(true);
    expect(carrier.moveTo(12, 1, 5)).toBe(MoveStatus.Started);
    for (let i = 0; i < 200 && carrier.isMoving; i++) carrier.step(100);
    expect([carrier.x, carrier.y, carrier.z]).toEqual([12, 1, 5]);
  });

  it("delivers goods only along a connected trail and waits while the trail is broken", () => {
    const grid = flatGrid();
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 34, 1, 46)).not.toBeNull();
    const sawmill = buildings.place(BuildingType.Sawmill, 40, 1, 46) as Workshop;
    expect(sawmill).not.toBeNull();

    // Trail along the warehouse's north access row and over to the sawmill's west side.
    for (let x = 33; x <= 36; x++) grid.setTrail(x, 1, 45, true);
    for (let x = 36; x <= 39; x++) grid.setTrail(x, 1, 46, true);

    const logistics = new LogisticsManager(grid, new Pathfinder(grid), buildings);
    for (let i = 0; i < 40; i++) sawmill.step();
    const before = buildings.getStock(ResourceType.Planks);

    let allOnTrail = true;
    for (let tick = 0; tick < 200; tick++) {
      logistics.step(100);
      for (const carrier of logistics.carriers) {
        if (!grid.hasTrailAt(carrier.x, carrier.y, carrier.z)) allOnTrail = false;
      }
    }
    expect(buildings.getStock(ResourceType.Planks)).toBe(before + 1);
    expect(allOnTrail).toBe(true);
    expect(logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);

    // Cut the trail: the sawmill is no longer connected, requests wait and no crate moves.
    expect(grid.setTrail(38, 1, 46, false)).toBe(true);
    for (let i = 0; i < 40; i++) sawmill.step();
    for (let tick = 0; tick < 300; tick++) logistics.step(100);
    expect(buildings.getStock(ResourceType.Planks)).toBe(before + 1);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);
    expect(logistics.queueLength).toBe(1);
    expect(logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);

    // Restore the trail: the waiting crate is picked up and delivered again.
    expect(grid.setTrail(38, 1, 46, true)).toBe(true);
    for (let tick = 0; tick < 200; tick++) logistics.step(100);
    expect(buildings.getStock(ResourceType.Planks)).toBe(before + 2);
    expect(logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);
  });
});
