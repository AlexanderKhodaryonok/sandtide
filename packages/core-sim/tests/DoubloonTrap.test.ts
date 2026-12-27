import { describe, expect, it } from "vitest";
import {
  BlockType,
  BuildingType,
  DamageCause,
  DoubloonState,
  EnemySquadType,
  ResourceType,
  SIEGE_CONFIG,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SquadFacing,
  SquadType,
  TrapRejectReason
} from "../src";

function placeWarehouse(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
  sim.drainEvents();
}

function placeTownHall(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.TownHall, x: 288, y: 1, z: 288 });
  sim.drainEvents();
}

/** Wet sand support under the cell (13, 2, 16) with a doubloon on top, linked to the upper sluice. */
function setupLinkedTrap(sim: SimulationEngine): void {
  placeWarehouse(sim);
  expect(sim.grid.setBlock(283, 1, 286, BlockType.WetSand)).toBe(true);
  expect(sim.grid.setBlock(285, 1, 286, BlockType.WetSand)).toBe(true);
  expect(sim.grid.setBlock(286, 1, 286, BlockType.WetSand)).toBe(true);
  expect(sim.grid.setBlock(285, 2, 286, BlockType.SluiceClosed)).toBe(true);
  sim.grid.waterLevel[sim.grid.getIndex(286, 2, 286)] = 4;
  sim.executeCommand({ type: "PLACE_BLOCK", x: 283, y: 2, z: 286, block: BlockType.Doubloon });
  sim.executeCommand({
    type: "LINK_DOUBLOON", x: 283, y: 2, z: 286, sluiceX: 285, sluiceY: 2, sluiceZ: 286
  });
  sim.drainEvents();
}

function spawnOnTrap(sim: SimulationEngine): void {
  sim.enemyManager.spawn(EnemySquadType.Musketeers, 283, 2, 286, SquadFacing.West);
  sim.drainEvents();
}

describe("doubloon balance data", () => {
  it("reads the trap cost/delays and the wave-clear reward from shared data", () => {
    expect(SIEGE_CONFIG.doubloon).toEqual({ costPlanks: 4, delayTicks: 10, cooldownTicks: 300 });
    expect(SIEGE_CONFIG.waveClearReward).toEqual({ planks: 15, rum: 5 });
  });
});

describe("doubloon placement and linking", () => {
  it("places a non-solid standable plate for 4 planks and refunds half when dug out", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(25);

    sim.executeCommand({ type: "PLACE_BLOCK", x: 282, y: 1, z: 286, block: BlockType.Doubloon });
    expect(sim.drainEvents()).toEqual([
      { type: "DOUBLOON_PLACED", x: 282, y: 1, z: 286, costPlanks: 4 }
    ]);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(21);
    expect(sim.doubloons.count).toBe(1);
    expect(sim.grid.blockType[sim.grid.getIndex(282, 1, 286)]).toBe(BlockType.Doubloon);
    expect(sim.grid.isStandable(282, 1, 286)).toBe(true);

    sim.executeCommand({ type: "PLACE_BLOCK", x: 282, y: 1, z: 286, block: BlockType.Air });
    expect(sim.doubloons.count).toBe(0);
    expect(sim.grid.blockType[sim.grid.getIndex(282, 1, 286)]).toBe(BlockType.Air);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(23);
  });

  it("rejects placement without ground, on occupied cells, out of bounds and without planks", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    const reasonOf = (x: number, y: number, z: number): TrapRejectReason => {
      sim.drainEvents();
      sim.executeCommand({ type: "PLACE_BLOCK", x, y, z, block: BlockType.Doubloon });
      const events = sim.drainEvents();
      expect(events).toHaveLength(1);
      expect(events[0].type).toBe("DOUBLOON_REJECTED");
      return events[0].type === "DOUBLOON_REJECTED" ? events[0].reason : TrapRejectReason.None;
    };

    expect(reasonOf(282, 3, 286)).toBe(TrapRejectReason.NoGround);
    expect(reasonOf(304, 1, 316)).toBe(TrapRejectReason.Occupied); // the warehouse footprint
    expect(reasonOf(303, 1, 303)).toBe(TrapRejectReason.Occupied);
    expect(reasonOf(700, 1, 286)).toBe(TrapRejectReason.OutOfBounds);
    expect(reasonOf(282, 0, 286)).toBe(TrapRejectReason.OutOfBounds);

    sim.executeCommand({ type: "PLACE_BLOCK", x: 282, y: 1, z: 286, block: BlockType.Doubloon });
    sim.drainEvents();
    expect(reasonOf(282, 1, 286)).toBe(TrapRejectReason.Occupied);

    const six: SimulationEngine = new SimulationEngine();
    placeWarehouse(six);
    let placed = 0;
    let lastCell: { x: number; z: number } | null = null;
    for (let z = 2; z < six.grid.depth - 2 && placed < 6; z++) {
      for (let x = 2; x < six.grid.width - 2 && placed < 6; x++) {
        if (six.grid.seaMask[six.grid.getFlatIndex(x, z)] !== 0) continue;
        if (!six.grid.isStandable(x, 1, z)) continue;
        six.drainEvents();
        six.executeCommand({ type: "PLACE_BLOCK", x, y: 1, z, block: BlockType.Doubloon });
        const events = six.drainEvents();
        if (events.length === 1 && events[0].type === "DOUBLOON_PLACED") {
          placed++;
          lastCell = { x, z };
        }
      }
    }
    expect(placed).toBe(6);
    expect(lastCell).not.toBeNull();
    expect(six.buildings.getStock(ResourceType.Planks)).toBe(1);

    let tried = false;
    for (let z = 2; z < six.grid.depth - 2 && !tried; z++) {
      for (let x = 2; x < six.grid.width - 2 && !tried; x++) {
        if (six.grid.seaMask[six.grid.getFlatIndex(x, z)] !== 0) continue;
        if (!six.grid.isStandable(x, 1, z)) continue;
        six.drainEvents();
        six.executeCommand({ type: "PLACE_BLOCK", x, y: 1, z, block: BlockType.Doubloon });
        const events = six.drainEvents();
        if (events.length === 1 && events[0].type === "DOUBLOON_REJECTED" &&
          events[0].reason === TrapRejectReason.NotEnoughResources) {
          tried = true;
        }
      }
    }
    expect(tried).toBe(true);
  });

  it("links a plate to a sluice, rejects invalid targets and re-links to another sluice", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    expect(sim.grid.setBlock(285, 1, 286, BlockType.SluiceClosed)).toBe(true);
    expect(sim.grid.setBlock(285, 2, 286, BlockType.SluiceClosed)).toBe(true);
    sim.executeCommand({ type: "PLACE_BLOCK", x: 282, y: 1, z: 286, block: BlockType.Doubloon });
    sim.drainEvents();

    sim.executeCommand({
      type: "LINK_DOUBLOON", x: 281, y: 1, z: 286, sluiceX: 285, sluiceY: 2, sluiceZ: 286
    });
    expect(sim.drainEvents()).toEqual([{
      type: "DOUBLOON_LINK_REJECTED", x: 281, y: 1, z: 286,
      sluiceX: 285, sluiceY: 2, sluiceZ: 286, reason: TrapRejectReason.NotADoubloon
    }]);

    sim.executeCommand({
      type: "LINK_DOUBLOON", x: 282, y: 1, z: 286, sluiceX: 283, sluiceY: 1, sluiceZ: 286
    });
    const rejected = sim.drainEvents();
    expect(rejected).toContainEqual({
      type: "DOUBLOON_LINK_REJECTED", x: 282, y: 1, z: 286,
      sluiceX: 283, sluiceY: 1, sluiceZ: 286, reason: TrapRejectReason.NotASluice
    });

    sim.executeCommand({
      type: "LINK_DOUBLOON", x: 282, y: 1, z: 286, sluiceX: 285, sluiceY: 2, sluiceZ: 286
    });
    expect(sim.drainEvents()).toEqual([{
      type: "DOUBLOON_LINKED", x: 282, y: 1, z: 286, sluiceX: 285, sluiceY: 2, sluiceZ: 286
    }]);
    expect(sim.doubloons.getAt(282, 1, 286)?.sluiceIndex)
      .toBe(sim.grid.getIndex(285, 2, 286));

    sim.executeCommand({
      type: "LINK_DOUBLOON", x: 282, y: 1, z: 286, sluiceX: 285, sluiceY: 1, sluiceZ: 286
    });
    sim.drainEvents();
    expect(sim.doubloons.getAt(282, 1, 286)?.sluiceIndex)
      .toBe(sim.grid.getIndex(285, 1, 286));
  });
});

describe("doubloon trigger, fuse and wave", () => {
  it("fires 10 combat ticks (0.5 s) after an enemy steps on it, opens the sluice and floods the enemy", () => {
    const sim = new SimulationEngine();
    setupLinkedTrap(sim);
    spawnOnTrap(sim);
    const trap = sim.doubloons.getAt(283, 2, 286);
    expect(trap).not.toBeNull();
    const sluiceIdx = sim.grid.getIndex(285, 2, 286);
    expect(sim.grid.blockType[sluiceIdx]).toBe(BlockType.SluiceClosed);

    sim.update(50);
    let events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "DOUBLOON_PRESSED", x: 283, y: 2, z: 286,
      sluiceX: 285, sluiceY: 2, sluiceZ: 286, delayTicks: 10
    });
    expect(events.some((event) => event.type === "DOUBLOON_FIRED")).toBe(false);
    expect(sim.grid.blockType[sluiceIdx]).toBe(BlockType.SluiceClosed);
    expect(trap?.state).toBe(DoubloonState.Pressed);

    for (let i = 0; i < 9; i++) {
      sim.update(50);
      events = sim.drainEvents();
      expect(events.some((event) => event.type === "DOUBLOON_FIRED")).toBe(false);
    }
    expect(sim.grid.blockType[sluiceIdx]).toBe(BlockType.SluiceClosed);
    expect(trap?.timerTicks).toBe(1);

    sim.update(50);
    events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "DOUBLOON_FIRED", x: 283, y: 2, z: 286,
      sluiceX: 285, sluiceY: 2, sluiceZ: 286, opened: true
    });
    expect(events).toContainEqual({
      type: "SLUICE_WAVE_STARTED", waveId: 0, x: 285, y: 2, z: 286, dx: -1, dz: 0
    });
    expect(sim.grid.blockType[sluiceIdx]).toBe(BlockType.SluiceOpen);
    expect(trap?.state).toBe(DoubloonState.Cooldown);
    expect(trap?.timerTicks).toBe(300);

    const enemy = sim.enemyManager.getAll()[0];
    let knocked = false;
    for (let i = 0; i < 30 && !knocked; i++) {
      sim.update(50);
      for (const event of sim.drainEvents()) {
        if (event.type === "SQUAD_KNOCKED_BACK") {
          knocked = true;
          expect(event).toMatchObject({
            side: 1, squadId: enemy.id, fromX: 283, fromY: 2, fromZ: 286,
            waveDamagePerUnit: 15, fallDamagePerUnit: 0, killed: false
          });
        }
      }
    }
    expect(knocked).toBe(true);
    expect(enemy.totalHp).toBe(90);
    expect(enemy.aliveCount).toBe(6);
  });

  it("latches the press even if the enemy leaves the plate before the fuse ends", () => {
    const sim = new SimulationEngine();
    setupLinkedTrap(sim);
    spawnOnTrap(sim);
    const enemy = sim.enemyManager.getAll()[0];

    sim.doubloons.step();
    enemy.displaceTo(282, 1, 286);
    for (let i = 0; i < 9; i++) {
      expect(sim.doubloons.step().some((event) => event.type === "DOUBLOON_FIRED")).toBe(false);
    }
    const fired = sim.doubloons.step();
    expect(fired).toContainEqual({
      type: "DOUBLOON_FIRED", x: 283, y: 2, z: 286,
      sluiceX: 285, sluiceY: 2, sluiceZ: 286, opened: true
    });
  });

  it("cools down for 300 ticks (15 s), then rearms and can be pressed again", () => {
    const sim = new SimulationEngine();
    setupLinkedTrap(sim);
    spawnOnTrap(sim);
    const trap = sim.doubloons.getAt(283, 2, 286);
    expect(trap).not.toBeNull();

    const pressed = sim.doubloons.step();
    expect(pressed.map((event) => event.type)).toEqual(["DOUBLOON_PRESSED"]);
    for (let i = 0; i < 9; i++) sim.doubloons.step();
    const fired = sim.doubloons.step();
    expect(fired.map((event) => event.type)).toEqual(["DOUBLOON_FIRED"]);
    expect(trap?.state).toBe(DoubloonState.Cooldown);
    expect(trap?.timerTicks).toBe(300);

    // While cooling down the enemy standing on the plate does nothing.
    for (let i = 0; i < 299; i++) {
      const events = sim.doubloons.step();
      expect(events.some((event) => event.type === "DOUBLOON_REARMED")).toBe(false);
      expect(events.some((event) => event.type === "DOUBLOON_PRESSED")).toBe(false);
    }
    expect(trap?.timerTicks).toBe(1);
    expect(sim.doubloons.step()).toEqual([
      { type: "DOUBLOON_REARMED", x: 283, y: 2, z: 286 }
    ]);
    expect(trap?.state).toBe(DoubloonState.Armed);
    expect(sim.doubloons.step().map((event) => event.type)).toEqual(["DOUBLOON_PRESSED"]);
  });

  it("ignores player squads and carriers, unlinked plates and an already open sluice", () => {
    const sim = new SimulationEngine();
    setupLinkedTrap(sim);
    const trap = sim.doubloons.getAt(283, 2, 286);

    sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: SquadType.Shieldbearers });
    const squad = sim.squadManager.getAll()[0];
    squad.displaceTo(283, 2, 286);
    sim.logistics.carriers[0].displaceTo(283, 2, 286);
    expect(sim.doubloons.step()).toEqual([]);

    // A plate that was never linked stays silent even under an enemy.
    sim.executeCommand({ type: "PLACE_BLOCK", x: 282, y: 1, z: 286, block: BlockType.Doubloon });
    sim.drainEvents();
    sim.enemyManager.spawn(EnemySquadType.Musketeers, 282, 1, 286, SquadFacing.East);
    sim.drainEvents();
    expect(sim.doubloons.step()).toEqual([]);

    // Linked plate, but its sluice is already open: nothing to trigger.
    sim.executeCommand({
      type: "PLACE_BLOCK", x: 285, y: 2, z: 286, block: BlockType.SluiceOpen
    });
    sim.drainEvents();
    sim.enemyManager.spawn(EnemySquadType.Musketeers, 283, 2, 286, SquadFacing.West);
    sim.drainEvents();
    expect(sim.doubloons.step()).toEqual([]);
    expect(trap?.state).toBe(DoubloonState.Armed);

    sim.executeCommand({
      type: "PLACE_BLOCK", x: 285, y: 2, z: 286, block: BlockType.SluiceClosed
    });
    sim.drainEvents();
    expect(sim.doubloons.step().map((event) => event.type)).toEqual(["DOUBLOON_PRESSED"]);
  });

  it("drops the plate and its link when the block is dug out", () => {
    const sim = new SimulationEngine();
    setupLinkedTrap(sim);
    spawnOnTrap(sim);
    const planks = sim.buildings.getStock(ResourceType.Planks);

    sim.executeCommand({ type: "PLACE_BLOCK", x: 283, y: 2, z: 286, block: BlockType.Air });
    expect(sim.drainEvents()).toEqual([]);
    expect(sim.doubloons.count).toBe(0);
    expect(sim.doubloons.getAt(283, 2, 286)).toBeNull();
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(planks + 2);
    expect(sim.doubloons.step()).toEqual([]);
  });
});

describe("wave clear rewards", () => {
  it("grants +15 planks and +5 rum for every cleared wave while progressing through 5 waves", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    placeTownHall(sim);
    const startPlanks = sim.buildings.getStock(ResourceType.Planks);
    const startRum = sim.buildings.getStock(ResourceType.Rum);

    for (let wave = 1; wave <= 5; wave++) {
      expect(sim.siege.waveNumber).toBe(wave);
      expect(sim.siege.phase).toBe(SiegePhase.Build);
      sim.executeCommand({ type: "START_ASSAULT" });
      expect(sim.siege.phase).toBe(SiegePhase.Combat);
      sim.drainEvents();

      const enemies = sim.enemyManager.getAll().slice();
      expect(enemies.length).toBe(SIEGE_CONFIG.waves[wave - 1].groups.length);
      for (const enemy of enemies) sim.enemyManager.destroy(enemy.id, DamageCause.Cannon);
      sim.update(50);
      const events = sim.drainEvents();
      expect(events).toContainEqual({ type: "WAVE_CLEARED", waveNumber: wave, waveCount: 5 });
      expect(events).toContainEqual({
        type: "WAVE_REWARD_GRANTED", waveNumber: wave, planks: 15, rum: 5
      });
      expect(sim.buildings.getStock(ResourceType.Planks)).toBe(startPlanks + 15 * wave);
      expect(sim.buildings.getStock(ResourceType.Rum)).toBe(startRum + 5 * wave);
      if (wave < 5) {
        expect(sim.siege.outcome).toBe(SiegeOutcome.Ongoing);
        expect(sim.siege.phase).toBe(SiegePhase.Build);
        expect(sim.siege.waveNumber).toBe(wave + 1);
      }
    }
    expect(sim.siege.outcome).toBe(SiegeOutcome.Victory);
  });

  it("does not grant a reward when the town hall falls", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    placeTownHall(sim);
    const planks = sim.buildings.getStock(ResourceType.Planks);
    const rum = sim.buildings.getStock(ResourceType.Rum);
    sim.executeCommand({ type: "START_ASSAULT" });
    sim.drainEvents();
    sim.squadCombat.damageTownHall(300);
    sim.update(50);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: 1
    });
    expect(events.some((event) => event.type === "WAVE_REWARD_GRANTED")).toBe(false);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(planks);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(rum);
  });
});

describe("doubloon determinism", () => {
  it("produces the same trap, wave and stock state for the same inputs", () => {
    const run = (): string => {
      const sim = new SimulationEngine(42);
      setupLinkedTrap(sim);
      placeTownHall(sim);
      spawnOnTrap(sim);
      const events: string[] = [];
      for (let i = 0; i < 80; i++) {
        if (i === 4) sim.executeCommand({ type: "START_ASSAULT" });
        sim.update(50);
        for (const event of sim.drainEvents()) events.push(event.type);
      }
      const traps = sim.doubloons.getAll().map((trap) => [
        trap.x, trap.y, trap.z, trap.sluiceIndex, trap.state, trap.timerTicks
      ]);
      const enemies = sim.enemyManager.getAll().map((enemy) => [
        enemy.id, enemy.type, enemy.x, enemy.y, enemy.z, enemy.totalHp
      ]);
      return JSON.stringify({
        traps, enemies, events,
        sluice: sim.grid.blockType[sim.grid.getIndex(285, 2, 286)],
        planks: sim.buildings.getStock(ResourceType.Planks),
        rum: sim.buildings.getStock(ResourceType.Rum)
      });
    };
    expect(run()).toEqual(run());
  });
});
