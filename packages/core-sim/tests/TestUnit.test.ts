import { describe, expect, it } from "vitest";
import unitsConfig from "../../shared-data/units.json";
import { BlockType, SimulationEngine, TestUnit } from "../src";

const SPAWN = unitsConfig.testUnitSpawn;
// Carrier speeds from shared-data/units.json at a 100 ms tick: 2.5 cells/s walk a cell
// in 4 ticks, 1.5 cells/s climb or descend a level in 7.
const WALK_TICKS = 4;
const CLIMB_TICKS = 7;

function move(sim: SimulationEngine, x: number, y: number, z: number): void {
  sim.executeCommand({ type: "MOVE_TEST_UNIT", x, y, z });
}

function place(sim: SimulationEngine, x: number, y: number, z: number, block: BlockType = BlockType.WetSand): void {
  sim.executeCommand({ type: "PLACE_BLOCK", x, y, z, block });
}

function remove(sim: SimulationEngine, x: number, y: number, z: number): void {
  place(sim, x, y, z, BlockType.Air);
}

function steps(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

function cell(unit: TestUnit): number[] {
  return [unit.x, unit.y, unit.z];
}

function nextCell(unit: TestUnit): number[] {
  return [unit.nextX, unit.nextY, unit.nextZ];
}

function snapshot(unit: TestUnit): number[] {
  return [
    unit.x, unit.y, unit.z, unit.nextX, unit.nextY, unit.nextZ,
    unit.stepElapsedMs, unit.stepDurationMs, unit.goalX, unit.goalY, unit.goalZ
  ];
}

function drained(sim: SimulationEngine): string[] {
  return sim.drainEvents().map((event) => event.type);
}

describe("SimulationEngine test unit", () => {
  it("stands on its spawn cell until it is given an order", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    const spawn = [SPAWN.x, SPAWN.y, SPAWN.z];

    expect(sim.grid.isStandable(SPAWN.x, SPAWN.y, SPAWN.z)).toBe(true);
    expect(cell(unit)).toEqual(spawn);
    expect(nextCell(unit)).toEqual(spawn);
    expect(unit.isMoving).toBe(false);
    expect(unit.stepProgress).toBe(0);

    steps(sim, 10);
    expect(cell(unit)).toEqual(spawn);
    expect(drained(sim)).toEqual([]);
  });

  it("walks a flat route one cell every four ticks and reports when it arrives", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);

    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED"]);
    expect(nextCell(unit)).toEqual([303, 1, 304]);
    expect(unit.stepDurationMs).toBe(400);

    steps(sim, 1);
    expect(unit.stepProgress).toBe(0.25);
    expect(cell(unit)).toEqual([303, 1, 303]);

    steps(sim, WALK_TICKS - 1);
    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(nextCell(unit)).toEqual([303, 1, 305]);
    expect(unit.stepElapsedMs).toBe(0);

    steps(sim, WALK_TICKS - 1);
    expect(unit.isMoving).toBe(true);
    expect(unit.stepProgress).toBe(0.75);

    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 1, 305]);
    expect(nextCell(unit)).toEqual([303, 1, 305]);
    expect(unit.isMoving).toBe(false);
    expect(unit.stepProgress).toBe(0);
    expect(drained(sim)).toEqual(["TEST_UNIT_ARRIVED"]);
    expect(drained(sim)).toEqual([]);
  });

  it("climbs onto a plank and comes back down, one level per seven ticks", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    place(sim, 303, 1, 306, BlockType.DriftwoodPlank);
    move(sim, 303, 2, 306);

    steps(sim, 2 * WALK_TICKS);
    expect(cell(unit)).toEqual([303, 1, 305]);
    expect(nextCell(unit)).toEqual([303, 2, 306]);
    expect(unit.stepDurationMs).toBe(667);

    steps(sim, CLIMB_TICKS - 2);
    expect(cell(unit)).toEqual([303, 1, 305]);
    expect(unit.isMoving).toBe(true);

    steps(sim, 2);
    expect(cell(unit)).toEqual([303, 2, 306]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);

    move(sim, 303, 1, 305);
    steps(sim, CLIMB_TICKS - 1);
    expect(cell(unit)).toEqual([303, 2, 306]);

    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 1, 305]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("refuses a goal that is not a surface or that it has no route to", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;

    move(sim, 286, 2, 286); // air above the island
    expect(drained(sim)).toEqual(["TEST_UNIT_PATH_FAILED"]);
    move(sim, 303, 2, 305); // air above the ground
    expect(drained(sim)).toEqual(["TEST_UNIT_PATH_FAILED"]);
    move(sim, 0, 1, 0); // open sea
    expect(drained(sim)).toEqual(["TEST_UNIT_PATH_FAILED"]);

    steps(sim, 20);
    expect(unit.isMoving).toBe(false);
    expect(cell(unit)).toEqual([SPAWN.x, SPAWN.y, SPAWN.z]);
    expect(drained(sim)).toEqual([]);
  });

  it("counts an order for the cell it stands on as arrived at once", () => {
    const sim = new SimulationEngine();
    move(sim, SPAWN.x, SPAWN.y, SPAWN.z);

    expect(drained(sim)).toEqual(["TEST_UNIT_ARRIVED"]);
    expect(sim.testUnit.isMoving).toBe(false);
  });

  it("finishes the step it is on before following a new order", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);
    steps(sim, 2);

    move(sim, 302, 1, 305);
    expect(nextCell(unit)).toEqual([303, 1, 304]);
    expect(unit.stepProgress).toBe(0.5);

    steps(sim, 2);
    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(unit.isMoving).toBe(true);

    steps(sim, 2 * WALK_TICKS);
    expect(cell(unit)).toEqual([302, 1, 305]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("stops in the cell it is entering when that becomes the goal", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);
    steps(sim, 2);

    move(sim, 303, 1, 304);
    steps(sim, 2);

    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("walks around a block that appears in its way", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);
    steps(sim, 1);
    place(sim, 303, 1, 304);

    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 1, 303]);
    expect(nextCell(unit)).toEqual([302, 1, 303]);
    expect(unit.stepProgress).toBe(0);

    steps(sim, 4 * WALK_TICKS);
    expect(cell(unit)).toEqual([303, 1, 305]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("takes another route when the next step of its path is blocked", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 306);
    steps(sim, 1);
    place(sim, 303, 1, 305);

    steps(sim, WALK_TICKS);
    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(nextCell(unit)).toEqual([302, 1, 304]);

    steps(sim, 4 * WALK_TICKS);
    expect(cell(unit)).toEqual([303, 1, 306]);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("gives up with a failure when its only way forward disappears", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    place(sim, 303, 1, 304, BlockType.DriftwoodPlank);
    move(sim, 303, 2, 304);
    steps(sim, 1);

    remove(sim, 303, 1, 304);
    steps(sim, 1);

    expect(unit.isMoving).toBe(false);
    expect(cell(unit)).toEqual([303, 1, 303]);
    expect(nextCell(unit)).toEqual([303, 1, 303]);
    expect(unit.stepProgress).toBe(0);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_PATH_FAILED"]);
  });

  it("gives up when the goal itself is taken away on the way", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);
    steps(sim, 1);
    place(sim, 303, 1, 305);

    steps(sim, WALK_TICKS);

    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(unit.isMoving).toBe(false);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_PATH_FAILED"]);
  });

  it("stays on the ground when the terrain changes under it", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;

    place(sim, 303, 1, 303); // a block placed into the unit's cell
    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 2, 303]);
    expect(nextCell(unit)).toEqual([303, 2, 303]);

    remove(sim, 303, 1, 303); // its support is dug away
    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 1, 303]);

    place(sim, 303, 1, 304, BlockType.DriftwoodPlank);
    move(sim, 303, 2, 304);
    steps(sim, CLIMB_TICKS);
    expect(cell(unit)).toEqual([303, 2, 304]);

    remove(sim, 303, 1, 304);
    steps(sim, 1);
    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_ARRIVED"]);
  });

  it("returns to its spawn point when the ground under it is dug away", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;

    move(sim, 303, 1, 305);
    steps(sim, 1);
    remove(sim, 303, 0, 305);
    place(sim, 303, 1, 305); // and the goal is built over while the unit is on its way
    steps(sim, WALK_TICKS);

    expect(cell(unit)).toEqual([303, 1, 304]);
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_PATH_FAILED"]);
  });

  it("respawns when the ground under it disappears, and drops its order", () => {
    const sim = new SimulationEngine();
    const unit = sim.testUnit;
    move(sim, 303, 1, 305);
    steps(sim, 1);

    remove(sim, 303, 0, 303);
    steps(sim, 1);

    expect(unit.isMoving).toBe(false);
    expect(nextCell(unit)).toEqual(cell(unit));
    expect(sim.grid.isStandable(unit.x, unit.y, unit.z)).toBe(true);
    expect(cell(unit)).not.toEqual([303, 1, 303]); // the spawn column is a hole now: first surface left in the grid
    expect(drained(sim)).toEqual(["TEST_UNIT_MOVE_STARTED", "TEST_UNIT_PATH_FAILED"]);
  });

  it("walks the same way for the same ticks and orders", () => {
    const script = (sim: SimulationEngine, tick: number): void => {
      if (tick === 3) move(sim, 303, 1, 306);
      if (tick === 7) place(sim, 303, 1, 305);
      if (tick === 12) place(sim, 303, 1, 304, BlockType.DriftwoodPlank);
      if (tick === 16) move(sim, 303, 2, 304);
      if (tick === 24) remove(sim, 303, 1, 304);
      if (tick === 30) move(sim, 300, 1, 303);
      if (tick === 41) remove(sim, 302, 0, 303);
    };
    const run = (): { states: number[][]; events: string[] } => {
      const sim = new SimulationEngine();
      const states: number[][] = [];
      for (let tick = 0; tick < 60; tick++) {
        script(sim, tick);
        sim.step();
        states.push(snapshot(sim.testUnit));
      }
      return { states, events: drained(sim) };
    };

    expect(run()).toEqual(run());
  });

  it("exposes the tick and its progress for a render that interpolates between ticks", () => {
    const sim = new SimulationEngine();

    expect([sim.tick, sim.tickProgress]).toEqual([0, 0]);
    sim.update(50);
    expect([sim.tick, sim.tickProgress]).toEqual([0, 0.5]);
    sim.update(49);
    expect(sim.tick).toBe(0);
    sim.update(1);
    expect([sim.tick, sim.tickProgress]).toEqual([1, 0]);
    sim.update(250);
    expect([sim.tick, sim.tickProgress]).toEqual([3, 0.5]);
  });
});
