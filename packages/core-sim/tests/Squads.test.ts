import { describe, expect, it } from "vitest";
import {
  BlockType,
  BuildRejectReason,
  BuildingType,
  getPlayerSquadDef,
  MAX_PLAYER_SQUADS,
  MoveStatus,
  PlayerSquad,
  ResourceType,
  SimulationEngine,
  SquadFacing,
  squadFacingFromVector,
  SquadMoveRejectReason,
  SquadRecruitRejectReason,
  SquadType
} from "../src";

function placeWarehouse(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
  sim.drainEvents();
}

function recruit(sim: SimulationEngine, type: SquadType): PlayerSquad | null {
  const before = sim.squadManager.count;
  sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: type });
  const events = sim.drainEvents();
  if (sim.squadManager.count === before + 1) {
    const event = events.find((e) => e.type === "SQUAD_RECRUITED");
    expect(event).toBeDefined();
    return sim.squadManager.getAll()[before];
  }
  return null;
}

function move(
  sim: SimulationEngine,
  squadId: number,
  x: number,
  y: number,
  z: number,
  facing?: SquadFacing
): void {
  sim.executeCommand({ type: "MOVE_SQUAD", squadId, x, y, z, facing });
}

function combatTicks(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.update(50);
}

function drainSquadEvents(sim: SimulationEngine): string[] {
  return sim.drainEvents().filter((e) => e.type.startsWith("SQUAD_")).map((e) => e.type);
}

describe("player squad config", () => {
  it("carries the balance table for both squad types", () => {
    expect(MAX_PLAYER_SQUADS).toBe(2);

    const shields = getPlayerSquadDef(SquadType.Shieldbearers);
    expect(shields.unitCount).toBe(6);
    expect(shields.unitHp).toBe(50);
    expect(shields.damagePerSec).toBe(12);
    expect(shields.speedCellsPerSec).toBe(2);
    expect(shields.frontDamageBlock).toBe(0.9);
    expect(shields.recruitCost[ResourceType.Planks]).toBe(8);
    expect(shields.recruitCost[ResourceType.Rum]).toBe(4);

    const sappers = getPlayerSquadDef(SquadType.Sappers);
    expect(sappers.unitCount).toBe(4);
    expect(sappers.unitHp).toBe(35);
    expect(sappers.damagePerSec).toBe(18);
    expect(sappers.speedCellsPerSec).toBe(2.8);
    expect(sappers.digMs).toBe(2500);
    expect(sappers.recruitCost[ResourceType.Planks]).toBe(6);
    expect(sappers.recruitCost[ResourceType.Rum]).toBe(4);
  });
});

describe("recruiting player squads", () => {
  it("hires both types at the warehouse, pays their cost and starts with full HP", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const shields = recruit(sim, SquadType.Shieldbearers);
    expect(shields).not.toBeNull();
    if (shields === null) return;

    expect(shields.id).toBe(0);
    expect(shields.unitHp.length).toBe(6);
    expect(shields.aliveCount).toBe(6);
    expect(shields.totalHp).toBe(300);
    expect(shields.maxTotalHp).toBe(300);
    expect(shields.facing).toBe(SquadFacing.South);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(25 - 8);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(10 - 4);
    expect(sim.grid.isStandable(shields.x, shields.y, shields.z)).toBe(true);
    expect(sim.grid.buildingId[sim.grid.getIndex(shields.x, shields.y, shields.z)]).toBe(-1);

    const sappers = recruit(sim, SquadType.Sappers);
    expect(sappers).not.toBeNull();
    if (sappers === null) return;

    expect(sappers.id).toBe(1);
    expect(sappers.unitHp.length).toBe(4);
    expect(sappers.totalHp).toBe(140);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(25 - 8 - 6);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(10 - 4 - 4);
    expect([sappers.x, sappers.y, sappers.z]).not.toEqual([shields.x, shields.y, shields.z]);
    expect(sim.squadManager.count).toBe(2);
  });

  it("refuses a third squad and leaves the stock untouched", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    recruit(sim, SquadType.Shieldbearers);
    recruit(sim, SquadType.Sappers);
    const planks = sim.buildings.getStock(ResourceType.Planks);
    const rum = sim.buildings.getStock(ResourceType.Rum);

    sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: SquadType.Sappers });
    expect(sim.squadManager.count).toBe(2);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(planks);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(rum);
    expect(sim.drainEvents()).toContainEqual({
      type: "SQUAD_RECRUIT_REJECTED",
      squadType: SquadType.Sappers,
      reason: SquadRecruitRejectReason.LimitReached
    });
  });

  it("refuses a hire when the warehouse cannot pay", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const hub = sim.buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    expect(hub.takeGoods(ResourceType.Rum, 10)).toBe(true);

    sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: SquadType.Shieldbearers });
    expect(sim.squadManager.count).toBe(0);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(25);
    expect(sim.drainEvents()).toContainEqual({
      type: "SQUAD_RECRUIT_REJECTED",
      squadType: SquadType.Shieldbearers,
      reason: SquadRecruitRejectReason.NotEnoughResources
    });
  });

  it("does not let a building be placed over a squad", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    expect(squad).not.toBeNull();
    if (squad === null) return;

    expect(sim.canBuild(BuildingType.FalconetTurret, squad.x, squad.y, squad.z))
      .toBe(BuildRejectReason.UnitInWay);
  });
});

describe("player squad movement", () => {
  it("shows the 20 Hz combat clock independent of the 10 Hz economy tick", () => {
    const sim = new SimulationEngine();
    expect([sim.tick, sim.tickProgress, sim.combatTick, sim.combatTickProgress]).toEqual([0, 0, 0, 0]);

    sim.update(50);
    expect([sim.tick, sim.tickProgress]).toEqual([0, 0.5]);
    expect([sim.combatTick, sim.combatTickProgress]).toEqual([1, 0]);

    sim.update(25);
    expect(sim.tick).toBe(0);
    expect(sim.combatTick).toBe(1);
    expect(sim.combatTickProgress).toBe(0.5);

    sim.update(25);
    expect(sim.tick).toBe(1);
    expect(sim.tickProgress).toBe(0);
    expect(sim.combatTick).toBe(2);
  });

  it("walks a shieldbearer squad one cell in ten 50 ms combat ticks", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    expect(squad).not.toBeNull();
    if (squad === null) return;
    const startX = squad.x;
    const startZ = squad.z;

    move(sim, squad.id, startX - 1, 1, startZ, SquadFacing.West);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_MOVE_STARTED"]);
    expect(squad.isMoving).toBe(true);
    expect(squad.facing).toBe(SquadFacing.West);

    combatTicks(sim, 9);
    expect([squad.x, squad.z]).toEqual([startX, startZ]);
    expect(squad.stepProgress).toBeCloseTo(0.9);
    expect(drainSquadEvents(sim)).toEqual([]);

    combatTicks(sim, 1);
    expect([squad.x, squad.z]).toEqual([startX - 1, startZ]);
    expect(squad.isMoving).toBe(false);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_ARRIVED"]);
  });

  it("walks a sapper squad at its own faster pace", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Sappers);
    expect(squad).not.toBeNull();
    if (squad === null) return;
    const startX = squad.x;
    const startZ = squad.z;

    move(sim, squad.id, startX - 1, 1, startZ);
    combatTicks(sim, 7);
    expect([squad.x, squad.z]).toEqual([startX, startZ]);
    expect(squad.isMoving).toBe(true);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_MOVE_STARTED"]);

    combatTicks(sim, 1);
    expect([squad.x, squad.z]).toEqual([startX - 1, startZ]);
    expect(squad.isMoving).toBe(false);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_ARRIVED"]);
  });

  it("turns in place on an order for its own cell", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    expect(squad).not.toBeNull();
    if (squad === null) return;

    move(sim, squad.id, squad.x, squad.y, squad.z, SquadFacing.East);
    expect(squad.facing).toBe(SquadFacing.East);
    expect(squad.isMoving).toBe(false);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_ARRIVED"]);
  });

  it("refuses an unreachable cell atomically, keeping position and facing", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    expect(squad).not.toBeNull();
    if (squad === null) return;

    move(sim, squad.id, 286, 2, 286, SquadFacing.North);
    expect(squad.facing).toBe(SquadFacing.South);
    expect(squad.isMoving).toBe(false);
    expect(sim.drainEvents()).toContainEqual({
      type: "SQUAD_PATH_FAILED",
      squadId: squad.id,
      x: 286,
      y: 2,
      z: 286,
      reason: SquadMoveRejectReason.NoPath
    });

    move(sim, 999, squad.x, squad.y, squad.z);
    expect(sim.drainEvents()).toContainEqual({
      type: "SQUAD_PATH_FAILED",
      squadId: 999,
      x: squad.x,
      y: squad.y,
      z: squad.z,
      reason: SquadMoveRejectReason.UnknownSquad
    });

    move(sim, squad.id, squad.x - 1, squad.y, squad.z, 42 as SquadFacing);
    expect(squad.facing).toBe(SquadFacing.South);
    expect(squad.isMoving).toBe(false);
    expect(sim.drainEvents()).toContainEqual({
      type: "SQUAD_PATH_FAILED",
      squadId: squad.id,
      x: squad.x - 1,
      y: squad.y,
      z: squad.z,
      reason: SquadMoveRejectReason.InvalidFacing
    });
  });

  it("lets Walker reject a bad order before PlayerSquad changes facing", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Sappers);
    expect(squad).not.toBeNull();
    if (squad === null) return;
    const before = squad.facing;

    expect(squad.orderMove(0, 1, 0, SquadFacing.North)).toBe(MoveStatus.Rejected);
    expect(squad.facing).toBe(before);
  });

  it("takes a different route when a block appears on the planned one", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    expect(squad).not.toBeNull();
    if (squad === null) return;
    const startX = squad.x;
    const startZ = squad.z;

    move(sim, squad.id, startX - 2, 1, startZ);
    expect(drainSquadEvents(sim)).toEqual(["SQUAD_MOVE_STARTED"]);
    sim.executeCommand({ type: "PLACE_BLOCK", x: startX - 1, y: 1, z: startZ, block: BlockType.WetSand });

    combatTicks(sim, 300);
    expect([squad.x, squad.y, squad.z]).toEqual([startX - 2, 1, startZ]);
    expect(squad.isMoving).toBe(false);
    expect(drainSquadEvents(sim)).toContain("SQUAD_ARRIVED");
  });

  it("maps drag vectors onto the nearest of eight compass directions", () => {
    expect(squadFacingFromVector(0, -3)).toBe(SquadFacing.North);
    expect(squadFacingFromVector(2, -1.8)).toBe(SquadFacing.NorthEast);
    expect(squadFacingFromVector(3, 0)).toBe(SquadFacing.East);
    expect(squadFacingFromVector(1, 4)).toBe(SquadFacing.South);
    expect(squadFacingFromVector(-3, 0.2)).toBe(SquadFacing.West);
    expect(squadFacingFromVector(-1, -1.2)).toBe(SquadFacing.NorthWest);
    expect(squadFacingFromVector(0, 0)).toBeNull();
  });
});
