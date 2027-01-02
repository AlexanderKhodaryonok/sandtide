import { describe, expect, it } from "vitest";
import { BuildingType, PlaceRejectReason, SimulationEngine } from "../src";
import { ensure } from "./testSetup";

function findBuildingCell(engine: SimulationEngine, type: BuildingType): { x: number; z: number } {
  const center = Math.floor(engine.world.width / 2);
  for (let radius = 0; radius < 60; radius++) {
    for (let z = center - radius; z <= center + radius; z++) {
      for (let x = center - radius; x <= center + radius; x++) {
        if (!engine.world.inBounds(x, z)) continue;
        if (engine.canBuild(type, x, z) === PlaceRejectReason.None) return { x, z };
      }
    }
  }
  throw new Error("no placement cell found");
}

describe("heightmap simulation engine", () => {
  it("starts on generated terrain and builds using x/z commands", () => {
    const engine = new SimulationEngine(1337, true);
    expect(engine.world.grid.width).toBe(608);
    const cell = findBuildingCell(engine, BuildingType.Warehouse);
    engine.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, ...cell });
    const events = engine.drainEvents();
    const placed = events.find((event) => event.type === "BUILDING_PLACED");
    ensure(placed !== undefined && placed.type === "BUILDING_PLACED", "placed event");
    expect(placed.buildingId).toBe(engine.buildings.hub?.id);
    expect("y" in placed).toBe(false);
    expect(engine.canBuild(BuildingType.Warehouse, cell.x, cell.z))
      .toBe(PlaceRejectReason.AlreadyBuilt);
  });

  it("keeps the fixed 20 Hz combat and 10 Hz economy cadence", () => {
    const engine = new SimulationEngine(1337);
    const tick = engine.tick;
    const combatTick = engine.combatTick;
    engine.update(100);
    expect(engine.tick).toBe(tick + 1);
    expect(engine.combatTick).toBe(combatTick + 2);
    expect(engine.tickProgress).toBe(0);
    expect(engine.combatTickProgress).toBe(0);
  });

  it("moves the test walker on heightmap cells without a y coordinate", () => {
    const engine = new SimulationEngine(1337);
    const startX = engine.testUnit.x;
    const startZ = engine.testUnit.z;
    engine.executeCommand({ type: "MOVE_TEST_UNIT", x: startX, z: startZ });
    const events = engine.drainEvents();
    expect(events).toContainEqual({ type: "TEST_UNIT_ARRIVED", x: startX, z: startZ });
    expect(engine.testUnit.elevation).toBe(
      engine.world.elevationFlat(engine.world.flatIndex(startX, startZ))
    );
  });
});
