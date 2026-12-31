import { describe, expect, it } from "vitest";
import {
  BlockDamageCause, BlockType, BuildRejectReason, BuildingType, ResourceType, SimulationEngine,
  SquadSide, SquadType, VoxelGrid, WaterSystem
} from "../src";

const SLUICE_X = 300;
const HIT_X = SLUICE_X - 3;
const TEST_Z = 552;

function block(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType): void {
  expect(grid.setBlock(x, y, z, type)).toBe(true);
}

function buildHighSluice(sim: SimulationEngine): void {
  block(sim.grid, SLUICE_X, 1, TEST_Z, BlockType.WetSand);
  block(sim.grid, SLUICE_X, 2, TEST_Z, BlockType.SluiceClosed);
  sim.grid.waterLevel[sim.grid.getIndex(SLUICE_X + 1, 2, TEST_Z)] = 4;
}

function worldTicks(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

/** Finds clear ground near the warehouse, builds a tavern and stocks one hire set. */
function buildStockedTavern(sim: SimulationEngine): void {
  expect(sim.buildings.hub?.receiveGoods(ResourceType.Granite, 4)).toBe(true);
  let built = false;
  for (let radius = 1; radius <= 16 && !built; radius++) {
    for (let dz = -radius; dz <= radius && !built; dz++) {
      for (let dx = -radius; dx <= radius && !built; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        for (let y = 1; y <= 4 && !built; y++) {
          const x = 300 + dx;
          const z = 438 + dz;
          if (sim.buildings.canPlace(BuildingType.Tavern, x, y, z) === BuildRejectReason.None) {
            built = sim.buildings.place(BuildingType.Tavern, x, y, z) !== null;
          }
        }
      }
    }
  }
  expect(built).toBe(true);
  const tavern = sim.buildings.tavern;
  expect(tavern?.receiveGoods(ResourceType.Rum, 2)).toBe(true);
  expect(tavern?.receiveGoods(ResourceType.Fish, 1)).toBe(true);
}

describe("water physics", () => {
  it("pours water down before spreading it sideways into a level surface", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z <= 4; z++) {
      for (let x = 0; x <= 6; x++) block(grid, x, 0, z, BlockType.WetSand);
    }
    for (let x = 2; x <= 4; x++) {
      block(grid, x, 1, 1, BlockType.WetSand);
      block(grid, x, 1, 3, BlockType.WetSand);
    }
    block(grid, 1, 1, 2, BlockType.WetSand);
    block(grid, 5, 1, 2, BlockType.WetSand);

    const idx = (x: number, y: number, z: number): number => grid.getIndex(x, y, z);
    grid.waterLevel[idx(2, 2, 2)] = 4;
    const water = new WaterSystem(grid);

    water.step();
    expect(grid.waterLevel[idx(2, 2, 2)]).toBe(0);
    expect(grid.waterLevel[idx(2, 1, 2)]).toBe(4);

    water.step();
    water.step();
    const channel = [2, 3, 4].map((x) => grid.waterLevel[idx(x, 1, 2)]);
    expect(channel.reduce((sum, level) => sum + level, 0)).toBe(4);
    expect(Math.max(...channel) - Math.min(...channel)).toBeLessThanOrEqual(1);
  });

  it("erodes dry sand after ten water ticks (2 s) of contact", () => {
    const grid = new VoxelGrid();
    block(grid, 2, 0, 2, BlockType.WetSand);
    block(grid, 3, 0, 2, BlockType.WetSand);
    block(grid, 5, 0, 2, BlockType.WetSand);
    block(grid, 2, 1, 2, BlockType.DrySand);
    block(grid, 5, 1, 2, BlockType.DrySand);
    grid.waterLevel[grid.getIndex(3, 1, 2)] = 1;
    const water = new WaterSystem(grid);

    for (let i = 0; i < 9; i++) water.step();
    expect(grid.blockType[grid.getIndex(2, 1, 2)]).toBe(BlockType.DrySand);
    water.step();
    expect(grid.blockType[grid.getIndex(2, 1, 2)]).toBe(BlockType.Air);
    expect(grid.blockType[grid.getIndex(5, 1, 2)]).toBe(BlockType.DrySand);
  });

  it("opens a high sluice into a wave that advances, erodes dry sand and stops at the sea", () => {
    const sim = new SimulationEngine();
    block(sim.grid, HIT_X, 1, TEST_Z, BlockType.WetSand);
    block(sim.grid, HIT_X, 2, TEST_Z, BlockType.DrySand);
    buildHighSluice(sim);

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    expect(sim.drainEvents()).toContainEqual({
      type: "SLUICE_WAVE_STARTED", waveId: 0, x: SLUICE_X, y: 2, z: TEST_Z, dx: -1, dz: 0
    });
    expect(sim.waves.getActiveWaves()).toHaveLength(1);

    worldTicks(sim, 6);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "BLOCK_DESTROYED", x: HIT_X, y: 2, z: TEST_Z, cause: BlockDamageCause.Wave
    });
    expect(sim.grid.blockType[sim.grid.getIndex(HIT_X, 2, TEST_Z)]).toBe(BlockType.Air);
    expect(sim.grid.blockType[sim.grid.getIndex(HIT_X, 1, TEST_Z)]).toBe(BlockType.WetSand);

    for (let i = 0; i < 300 && sim.waves.getActiveWaves().length > 0; i++) worldTicks(sim, 2);
    expect(sim.waves.getActiveWaves()).toHaveLength(0);
  });

  it("hits a squad once for 15 per unit and knocks it back two cells off a ledge", () => {
    const sim = new SimulationEngine();
    sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 300, y: 2, z: 438 });
    expect(sim.buildings.hub?.receiveGoods(ResourceType.Iron, 1)).toBe(true);
    buildStockedTavern(sim);
    block(sim.grid, HIT_X, 1, TEST_Z, BlockType.WetSand);
    buildHighSluice(sim);
    sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: SquadType.Shieldbearers });
    const squad = sim.squadManager.getAll()[0];
    squad.displaceTo(HIT_X, 2, TEST_Z);
    sim.drainEvents();

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    sim.drainEvents();
    worldTicks(sim, 6);
    const events = sim.drainEvents();
    const knock = events.find((event) => event.type === "SQUAD_KNOCKED_BACK");

    expect(knock).toMatchObject({
      side: SquadSide.Player, squadId: squad.id,
      fromX: HIT_X, fromY: 2, fromZ: TEST_Z, toX: HIT_X - 2, toY: 1, toZ: TEST_Z,
      fallHeight: 1, waveDamagePerUnit: 15, fallDamagePerUnit: 0, killed: false
    });
    expect(events.filter((event) => event.type === "SQUAD_KNOCKED_BACK")).toHaveLength(1);
    expect(squad.totalHp).toBe(210);
    expect(squad.aliveCount).toBe(6);
  });
});
