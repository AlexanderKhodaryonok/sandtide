import { describe, expect, it } from "vitest";
import {
  BlockDamageCause, BlockType, BuildingType, SimulationEngine, SquadSide, SquadType, VoxelGrid,
  WaterSystem
} from "../src";

function block(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType): void {
  expect(grid.setBlock(x, y, z, type)).toBe(true);
}

function buildHighSluice(sim: SimulationEngine): void {
  block(sim.grid, 286, 1, 289, BlockType.WetSand);
  block(sim.grid, 286, 2, 289, BlockType.SluiceClosed);
  sim.grid.waterLevel[sim.grid.getIndex(287, 2, 289)] = 4;
}

function worldTicks(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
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
    block(sim.grid, 283, 1, 289, BlockType.WetSand);
    block(sim.grid, 283, 2, 289, BlockType.DrySand);
    buildHighSluice(sim);

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    expect(sim.drainEvents()).toContainEqual({
      type: "SLUICE_WAVE_STARTED", waveId: 0, x: 286, y: 2, z: 289, dx: -1, dz: 0
    });
    expect(sim.waves.getActiveWaves()).toHaveLength(1);

    worldTicks(sim, 6);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "BLOCK_DESTROYED", x: 283, y: 2, z: 289, cause: BlockDamageCause.Wave
    });
    expect(sim.grid.blockType[sim.grid.getIndex(283, 2, 289)]).toBe(BlockType.Air);
    expect(sim.grid.blockType[sim.grid.getIndex(283, 1, 289)]).toBe(BlockType.WetSand);

    for (let i = 0; i < 300 && sim.waves.getActiveWaves().length > 0; i++) worldTicks(sim, 2);
    expect(sim.waves.getActiveWaves()).toHaveLength(0);
  });

  it("hits a squad once for 15 per unit and knocks it back two cells off a ledge", () => {
    const sim = new SimulationEngine();
    sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
    block(sim.grid, 283, 1, 289, BlockType.WetSand);
    buildHighSluice(sim);
    sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: SquadType.Shieldbearers });
    const squad = sim.squadManager.getAll()[0];
    squad.displaceTo(283, 2, 289);
    sim.drainEvents();

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    sim.drainEvents();
    worldTicks(sim, 6);
    const events = sim.drainEvents();
    const knock = events.find((event) => event.type === "SQUAD_KNOCKED_BACK");

    expect(knock).toMatchObject({
      side: SquadSide.Player, squadId: squad.id,
      fromX: 283, fromY: 2, fromZ: 289, toX: 281, toY: 1, toZ: 289,
      fallHeight: 1, waveDamagePerUnit: 15, fallDamagePerUnit: 0, killed: false
    });
    expect(events.filter((event) => event.type === "SQUAD_KNOCKED_BACK")).toHaveLength(1);
    expect(squad.totalHp).toBe(210);
    expect(squad.aliveCount).toBe(6);
  });
});
