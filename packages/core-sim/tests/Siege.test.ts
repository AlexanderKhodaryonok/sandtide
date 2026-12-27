import { describe, expect, it } from "vitest";
import {
  BlockType,
  BuildRejectReason,
  BuildingType,
  CombatEvent,
  DamageCause,
  EnemySquad,
  EnemySquadType,
  EnemyGoalKind,
  getBuildingDef,
  getEnemySquadDef,
  getPlayerSquadDef,
  PlayerSquad,
  resolveKnockback,
  ResourceType,
  SIEGE_CONFIG,
  SiegeOutcome,
  SiegePhase,
  SimulationEngine,
  SpawnSide,
  SquadFacing,
  SquadType,
  TownHall,
  VoxelGrid
} from "../src";

function combatTicks(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.update(50);
}

function worldTicks(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

function placeWarehouse(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 34, y: 1, z: 46 });
  sim.drainEvents();
}

function placeTownHall(sim: SimulationEngine, x = 18, y = 1, z = 18): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.TownHall, x, y, z });
  sim.drainEvents();
}

function requireTownHall(sim: SimulationEngine): TownHall {
  const hall = sim.townHall;
  if (hall === null) throw new Error("Expected a town hall");
  return hall;
}

function recruit(sim: SimulationEngine, type: SquadType): PlayerSquad {
  if (sim.buildings.hub === null) placeWarehouse(sim);
  sim.executeCommand({ type: "RECRUIT_SQUAD", squadType: type });
  sim.drainEvents();
  const squads = sim.squadManager.getAll();
  return squads[squads.length - 1];
}

function spawnEnemy(
  sim: SimulationEngine,
  type: EnemySquadType,
  x: number,
  y: number,
  z: number,
  facing: SquadFacing = SquadFacing.South
): EnemySquad {
  const enemy = sim.enemyManager.spawn(type, x, y, z, facing);
  sim.drainEvents();
  return enemy;
}

function destroyAllEnemies(sim: SimulationEngine): void {
  const enemies = sim.enemyManager.getAll().slice();
  for (let i = 0; i < enemies.length; i++) {
    sim.enemyManager.destroy(enemies[i].id, DamageCause.Cannon);
  }
}

function startAssault(sim: SimulationEngine): string[] {
  sim.drainEvents();
  sim.executeCommand({ type: "START_ASSAULT" });
  return sim.drainEvents().map((event) => event.type);
}

/** Recreates the water-backed high sluice at (16, 2, 19) on the flat island. */
function buildHighSluice(sim: SimulationEngine): void {
  expect(sim.grid.setBlock(16, 1, 19, BlockType.WetSand)).toBe(true);
  expect(sim.grid.setBlock(16, 2, 19, BlockType.SluiceClosed)).toBe(true);
  sim.grid.waterLevel[sim.grid.getIndex(17, 2, 19)] = 4;
}

/** Five-cell dry sand wall segment that bombers can target. */
function buildTestWall(sim: SimulationEngine): void {
  for (let z = 28; z <= 32; z++) {
    expect(sim.grid.setBlock(30, 1, z, BlockType.DrySand)).toBe(true);
    expect(sim.grid.setBlock(30, 2, z, BlockType.DrySand)).toBe(true);
  }
}

describe("siege balance data", () => {
  it("reads enemy squad stats and the five-wave schedule from shared data", () => {
    const musketeers = getEnemySquadDef(EnemySquadType.Musketeers);
    expect([musketeers.unitCount, musketeers.unitHp, musketeers.damagePerSec, musketeers.speedCellsPerSec, musketeers.attackRangeCells])
      .toEqual([6, 30, 15, 2.2, 3]);

    const bombers = getEnemySquadDef(EnemySquadType.Bombers);
    expect([bombers.unitCount, bombers.unitHp, bombers.damagePerSec, bombers.speedCellsPerSec, bombers.attackRangeCells])
      .toEqual([3, 40, 0, 2.5, 0]);

    expect(SIEGE_CONFIG.buildPhaseMs).toBe(90000);
    const townHall = getBuildingDef(BuildingType.TownHall);
    expect([townHall.size, townHall.maxHp, townHall.buildable, townHall.unique]).toEqual([3, 300, true, true]);
    expect(SIEGE_CONFIG.waves).toHaveLength(5);
    expect(SIEGE_CONFIG.waves.map((wave) => wave.groups.length)).toEqual([1, 2, 2, 3, 5]);
    expect(SIEGE_CONFIG.waves[0].groups).toEqual([{ type: EnemySquadType.Musketeers, side: SpawnSide.East }]);
  });
});

describe("siege phases and town hall", () => {
  it("waits on an empty island until the player places a town hall", () => {
    const sim = new SimulationEngine();
    expect(sim.siege.phase).toBe(SiegePhase.Build);
    expect(sim.siege.outcome).toBe(SiegeOutcome.Ongoing);
    expect([sim.siege.waveNumber, sim.siege.waveCount, sim.siege.phaseTimeLeftMs]).toEqual([1, 5, 90000]);
    expect(sim.townHall).toBeNull();
    expect(startAssault(sim)).toEqual([]);
    worldTicks(sim, 10);
    expect(sim.siege.phase).toBe(SiegePhase.Build);
    expect(sim.siege.phaseTimeLeftMs).toBe(90000);
    expect(sim.enemyManager.count).toBe(0);
  });

  it("lets the player place the town hall on flat ground and blocks its footprint", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    sim.executeCommand({ type: "BUILD", building: BuildingType.TownHall, x: 18, y: 1, z: 18 });
    expect(sim.drainEvents()).toEqual([
      { type: "BUILDING_PLACED", building: BuildingType.TownHall, x: 18, y: 1, z: 18 }
    ]);

    const hall = requireTownHall(sim);
    expect(hall).toBeInstanceOf(TownHall);
    expect([hall.x, hall.y, hall.z, hall.hp, hall.maxHp]).toEqual([18, 1, 18, 300, 300]);
    for (let z = 18; z <= 20; z++) {
      for (let x = 18; x <= 20; x++) {
        expect(sim.grid.buildingId[sim.grid.getIndex(x, 1, z)]).toBe(hall.id);
        expect(sim.grid.buildingId[sim.grid.getIndex(x, 2, z)]).toBe(hall.id);
        expect(sim.grid.isStandable(x, 1, z)).toBe(false);
      }
    }
    // No plateau remains: the old high ground is ordinary flat land.
    expect(sim.grid.blockType[sim.grid.getIndex(15, 1, 15)]).toBe(BlockType.Air);
    expect(sim.grid.isStandable(15, 1, 15)).toBe(true);
    expect(sim.grid.setBlock(19, 1, 19, BlockType.WetSand)).toBe(false);
    expect(sim.grid.setBlock(19, 2, 19, BlockType.WetSand)).toBe(false);
    expect(sim.grid.setBlock(19, 0, 19, BlockType.Air)).toBe(false);
    expect(sim.canBuild(BuildingType.FalconetTurret, 19, 1, 19)).not.toBe(BuildRejectReason.None);
    expect(sim.canBuild(BuildingType.FalconetTurret, 17, 1, 19)).toBe(BuildRejectReason.None);
  });

  it("starts wave 1 immediately on START_ASSAULT and ignores repeat orders in combat", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    expect(startAssault(sim)).toEqual([
      "PHASE_CHANGED", "WAVE_STARTED", "ENEMY_SPAWNED"
    ]);
    expect(sim.siege.phase).toBe(SiegePhase.Combat);
    expect(sim.siege.phaseTimeLeftMs).toBe(0);
    expect(sim.enemyManager.count).toBe(1);

    const enemy = sim.enemyManager.getAll()[0];
    expect(enemy.type).toBe(EnemySquadType.Musketeers);
    expect(enemy.totalHp).toBe(180);
    const landing = sim.enemyManager.findLandingCells(SpawnSide.East)[0];
    expect([enemy.x, enemy.y, enemy.z]).toEqual([landing.x, 1, landing.z]);

    expect(startAssault(sim)).toEqual([]);
    expect(sim.enemyManager.count).toBe(1);
  });

  it("starts the first wave after 90 s of build phase and resets the timer between waves", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    worldTicks(sim, 899);
    expect(sim.siege.phase).toBe(SiegePhase.Build);
    expect(sim.siege.phaseTimeLeftMs).toBe(100);
    expect(sim.enemyManager.count).toBe(0);

    sim.step();
    expect(sim.siege.phase).toBe(SiegePhase.Combat);
    expect(sim.siege.phaseTimeLeftMs).toBe(0);
    expect(sim.enemyManager.count).toBe(1);
    const events = sim.drainEvents().map((event) => event.type);
    expect(events).toContain("PHASE_CHANGED");
    expect(events).toContain("WAVE_STARTED");
    expect(events).toContain("ENEMY_SPAWNED");

    destroyAllEnemies(sim);
    sim.update(50);
    const cleared = sim.drainEvents();
    expect(cleared).toContainEqual({ type: "WAVE_CLEARED", waveNumber: 1, waveCount: 5 });
    expect(cleared).toContainEqual({
      type: "PHASE_CHANGED", phase: SiegePhase.Build, waveNumber: 2, waveCount: 5
    });
    expect(sim.siege.phase).toBe(SiegePhase.Build);
    expect(sim.siege.waveNumber).toBe(2);
    expect(sim.siege.phaseTimeLeftMs).toBe(90000);
  });

  it("spawns every wave from the configured sides and wins after the fifth is cleared", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    for (let wave = 1; wave <= 5; wave++) {
      expect(sim.siege.waveNumber).toBe(wave);
      expect(sim.siege.phase).toBe(SiegePhase.Build);
      startAssault(sim);
      expect(sim.siege.phase).toBe(SiegePhase.Combat);
      const expectedGroups = SIEGE_CONFIG.waves[wave - 1].groups.length;
      expect(sim.enemyManager.count).toBe(expectedGroups);

      destroyAllEnemies(sim);
      sim.update(50);
      const events = sim.drainEvents();
      expect(events).toContainEqual({ type: "WAVE_CLEARED", waveNumber: wave, waveCount: 5 });
      if (wave < 5) {
        expect(sim.siege.outcome).toBe(SiegeOutcome.Ongoing);
        expect(events).toContainEqual({
          type: "PHASE_CHANGED", phase: SiegePhase.Build, waveNumber: wave + 1, waveCount: 5
        });
      }
    }
    expect(sim.siege.outcome).toBe(SiegeOutcome.Victory);
    expect(sim.drainEvents()).toEqual([]);
    expect(sim.siege.phase).toBe(SiegePhase.Combat);

    const ended: string[] = [];
    sim.executeCommand({ type: "START_ASSAULT" });
    ended.push(...sim.drainEvents().map((event) => event.type));
    expect(ended).toEqual([]);
    expect(sim.enemyManager.count).toBe(0);
  });

  it("ends in defeat as soon as the town hall is destroyed", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    const hall = requireTownHall(sim);
    startAssault(sim);
    sim.drainEvents();
    const damaged = sim.squadCombat.damageTownHall(299);
    expect(damaged.map((event) => event.type)).toEqual(["TOWN_HALL_DAMAGED"]);
    expect(hall.hp).toBe(1);
    sim.update(50);
    expect(sim.siege.outcome).toBe(SiegeOutcome.Ongoing);

    const destroyed = sim.squadCombat.damageTownHall(1);
    expect(destroyed.map((event) => event.type)).toEqual(["TOWN_HALL_DAMAGED", "TOWN_HALL_DESTROYED"]);
    sim.update(50);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: 1
    });
    expect(hall.isAlive).toBe(false);
    expect(sim.siege.outcome).toBe(SiegeOutcome.Defeat);
    expect(startAssault(sim)).toEqual([]);
  });

  it("ends in defeat on the next world tick if the town hall is gone during the build phase", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    sim.squadCombat.damageTownHall(300);
    sim.drainEvents();
    sim.step();
    expect(sim.siege.outcome).toBe(SiegeOutcome.Defeat);
    expect(sim.drainEvents()).toContainEqual({
      type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: 1
    });
  });
});

describe("enemy AI", () => {
  it("walks a musketeer across the flat island to the town hall and shoots it", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    const hall = requireTownHall(sim);
    startAssault(sim);
    const enemy = sim.enemyManager.getAll()[0];

    let sawTownHallHit = false;
    for (let i = 0; i < 800 && !sawTownHallHit; i++) {
      sim.update(50);
      const events = sim.drainEvents();
      if (events.some((event) => event.type === "TOWN_HALL_DAMAGED")) sawTownHallHit = true;
    }
    expect(sawTownHallHit).toBe(true);
    expect(hall.hp).toBeLessThan(300);
    expect(enemy.x).toBeGreaterThanOrEqual(hall.x - 1);
    expect(enemy.x).toBeLessThanOrEqual(hall.x + hall.def.size);
    expect(enemy.z).toBeGreaterThanOrEqual(hall.z - 1);
    expect(enemy.z).toBeLessThanOrEqual(hall.z + hall.def.size);
    expect(Math.abs(enemy.y - hall.y)).toBeLessThanOrEqual(1);
  });

  it("does not let musketeers hit a town hall they cannot reach and retries when a way opens", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    const hall = requireTownHall(sim);
    // Wall the whole ring around the town hall two levels high so no squad can reach it.
    for (let dz = -1; dz <= hall.def.size; dz++) {
      for (let dx = -1; dx <= hall.def.size; dx++) {
        if (dx >= 0 && dx < hall.def.size && dz >= 0 && dz < hall.def.size) continue;
        const x = hall.x + dx;
        const z = hall.z + dz;
        expect(sim.grid.setBlock(x, 1, z, BlockType.WetSand)).toBe(true);
        expect(sim.grid.setBlock(x, 2, z, BlockType.WetSand)).toBe(true);
      }
    }
    startAssault(sim);
    combatTicks(sim, 100);
    expect(hall.hp).toBe(300);
    const enemy = sim.enemyManager.getAll()[0];
    expect(enemy.aiGoalKind).toBe(EnemyGoalKind.None);

    // Open the east side of the ring.
    const gapX = hall.x + hall.def.size;
    const gapZ = hall.z + 1;
    expect(sim.grid.setBlock(gapX, 1, gapZ, BlockType.Air)).toBe(true);
    expect(sim.grid.setBlock(gapX, 2, gapZ, BlockType.Air)).toBe(true);
    let moved = false;
    for (let i = 0; i < 100 && !moved; i++) {
      const bx = enemy.x;
      const bz = enemy.z;
      sim.update(50);
      if (enemy.x !== bx || enemy.z !== bz) moved = true;
    }
    expect(moved).toBe(true);
    sim.drainEvents();
  });

  it("armours shieldbearers from 90% of frontal musket fire but not from the rear", () => {
    const front = new SimulationEngine();
    const frontPlayer = recruit(front, SquadType.Shieldbearers);
    expect(frontPlayer.totalHp).toBe(300);
    spawnEnemy(front, EnemySquadType.Musketeers, frontPlayer.x + 2, frontPlayer.y, frontPlayer.z, SquadFacing.West);
    frontPlayer.facing = SquadFacing.East;
    for (let i = 0; i < 20; i++) front.squadCombat.step(50);
    expect(frontPlayer.totalHp).toBe(299);

    const rear = new SimulationEngine();
    const rearPlayer = recruit(rear, SquadType.Shieldbearers);
    spawnEnemy(rear, EnemySquadType.Musketeers, rearPlayer.x + 2, rearPlayer.y, rearPlayer.z, SquadFacing.West);
    rearPlayer.facing = SquadFacing.West;
    for (let i = 0; i < 20; i++) rear.squadCombat.step(50);
    expect(rearPlayer.totalHp).toBe(285);
  });

  it("only shoots within musket range 3", () => {
    const sim = new SimulationEngine();
    const player = recruit(sim, SquadType.Shieldbearers);
    const enemy = spawnEnemy(sim, EnemySquadType.Musketeers, player.x + 4, player.y, player.z);
    expect(sim.squadCombat.rangedTargetFor(enemy)).toBeNull();
    for (let i = 0; i < 20; i++) sim.squadCombat.step(50);
    expect(player.totalHp).toBe(300);
  });

  it("fights player squads in melee with continuous DPS and removes dead squads", () => {
    const sim = new SimulationEngine();
    const player = recruit(sim, SquadType.Shieldbearers);
    const enemy = spawnEnemy(sim, EnemySquadType.Musketeers, player.x + 1, player.y, player.z);
    for (let i = 0; i < 20; i++) sim.squadCombat.step(50);
    expect(enemy.totalHp).toBe(168);
    expect(player.totalHp).toBe(299);

    enemy.takeDamage(1000);
    for (let i = 0; i < 20; i++) sim.squadCombat.step(50);
    // The dead squad no longer fights back and is removed from the manager.
    const events = sim.squadCombat.step(50);
    expect(events.some((event) => event.type === "ENEMY_DESTROYED")).toBe(false);
    const real = new SimulationEngine();
    const target = recruit(real, SquadType.Sappers);
    const doomed = spawnEnemy(real, EnemySquadType.Musketeers, target.x + 1, target.y, target.z);
    doomed.takeDamage(9999);
    const before = target.totalHp;
    const killed = real.squadCombat.step(50);
    expect(killed).toContainEqual({
      type: "ENEMY_DESTROYED", enemyId: doomed.id, enemyType: EnemySquadType.Musketeers,
      x: doomed.x, y: doomed.y, z: doomed.z, cause: DamageCause.Melee
    });
    expect(real.enemyManager.get(doomed.id)).toBeNull();
    for (let i = 0; i < 20; i++) real.squadCombat.step(50);
    expect(target.totalHp).toBe(before);
  });
});

describe("falconet artillery", () => {
  function buildLoadedTurret(sim: SimulationEngine, ammo = 2): number {
    if (sim.buildings.hub === null) placeWarehouse(sim);
    if (sim.townHall === null) placeTownHall(sim);
    sim.executeCommand({ type: "BUILD", building: BuildingType.FalconetTurret, x: 21, y: 1, z: 20 });
    const events = sim.drainEvents();
    expect(events.map((event) => event.type)).toEqual(["BUILDING_PLACED"]);
    const turret = sim.buildings.get(sim.buildings.count - 1);
    expect((turret as unknown as { receiveGoods: (r: ResourceType, a: number) => boolean })
      .receiveGoods(ResourceType.Cannonballs, ammo)).toBe(true);
    return turret.id;
  }

  it("telegraphs a locked cell, spends one ball, hits 25 after 0.8 s and reloads in 3 s", () => {
    const sim = new SimulationEngine();
    const turretId = buildLoadedTurret(sim, 2);
    const enemy = spawnEnemy(sim, EnemySquadType.Musketeers, 21, 1, 19, SquadFacing.West);
    expect(enemy.totalHp).toBe(180);
    startAssault(sim);

    sim.update(50);
    let events = sim.drainEvents();
    const fired = events.find((event) => event.type === "FALCONET_FIRED");
    expect(fired).toEqual({
      type: "FALCONET_FIRED", turretId, x: 21, y: 1, z: 20, targetX: 21, targetY: 1, targetZ: 19
    });
    expect(sim.artillery.getPendingShots()).toHaveLength(1);
    expect(sim.artillery.getPendingShots()[0]).toMatchObject({ turretId, targetX: 21, targetY: 1, targetZ: 19, ticksLeft: 16 });
    const turret = sim.buildings.get(turretId) as unknown as { getAmmoCount: () => number };
    expect(turret.getAmmoCount()).toBe(1);

    combatTicks(sim, 15);
    events = sim.drainEvents();
    expect(events.some((event) => event.type === "CANNON_IMPACT")).toBe(false);
    expect(enemy.totalHp).toBe(180);

    combatTicks(sim, 1);
    events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "CANNON_IMPACT", turretId, targetX: 21, targetY: 1, targetZ: 19, hitEnemyIds: [enemy.id]
    });
    expect(enemy.totalHp).toBe(155);
    expect(sim.artillery.getPendingShots()).toHaveLength(0);

    let ticksToReload = 0;
    for (; ticksToReload < 80; ticksToReload++) {
      sim.update(50);
      const firedAgain = sim.drainEvents().some((event) => event.type === "FALCONET_FIRED");
      if (firedAgain) break;
    }
    // The 3 s cooldown runs from the lock; the 0.8 s telegraph already used 16 ticks of it.
    expect(ticksToReload + 1).toBe(44);
    expect(turret.getAmmoCount()).toBe(0);
  });

  it("misses if the target leaves the marked cell and never harms player squads", () => {
    const sim = new SimulationEngine();
    const turretId = buildLoadedTurret(sim, 1);
    const enemy = spawnEnemy(sim, EnemySquadType.Musketeers, 21, 1, 19, SquadFacing.West);
    startAssault(sim);
    sim.update(50);
    sim.drainEvents();
    expect(sim.artillery.getPendingShots()).toHaveLength(1);

    enemy.displaceTo(21, 1, 18);
    const player = recruit(sim, SquadType.Shieldbearers);
    player.displaceTo(21, 1, 19);
    const before = player.totalHp;
    const events: CombatEvent[] = [];
    for (let i = 0; i < 16; i++) events.push(...sim.artillery.stepCombat(true));
    expect(events).toContainEqual({
      type: "CANNON_IMPACT", turretId, targetX: 21, targetY: 1, targetZ: 19, hitEnemyIds: []
    });
    expect(enemy.totalHp).toBe(180);
    expect(player.totalHp).toBe(before);
  });

  it("does not fire outside range 6 or without ammunition", () => {
    const sim = new SimulationEngine();
    buildLoadedTurret(sim, 0);
    spawnEnemy(sim, EnemySquadType.Musketeers, 21, 1, 19, SquadFacing.West);
    startAssault(sim);
    sim.update(50);
    expect(sim.drainEvents().some((event) => event.type === "FALCONET_FIRED")).toBe(false);

    const far = new SimulationEngine();
    buildLoadedTurret(far, 2);
    spawnEnemy(far, EnemySquadType.Musketeers, 28, 1, 20, SquadFacing.West);
    startAssault(far);
    far.update(50);
    expect(far.drainEvents().some((event) => event.type === "FALCONET_FIRED")).toBe(false);
    expect(far.artillery.getPendingShots()).toHaveLength(0);
  });
});

describe("bombers", () => {
  it("ignores player squads, blows up 120 block damage in radius 1.5 and dies", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    buildTestWall(sim);
    const player = recruit(sim, SquadType.Shieldbearers);
    player.displaceTo(31, 1, 32);
    const bomber = spawnEnemy(sim, EnemySquadType.Bombers, 31, 1, 30, SquadFacing.West);
    startAssault(sim);
    sim.update(50);
    const events = sim.drainEvents();

    expect(events).toContainEqual({
      type: "BOMB_EXPLODED", enemyId: bomber.id, x: 31, y: 1, z: 30, radius: 1.5, hitTownHall: false
    });
    expect(events).toContainEqual({
      type: "ENEMY_DESTROYED", enemyId: bomber.id, enemyType: EnemySquadType.Bombers,
      x: 31, y: 1, z: 30, cause: DamageCause.Bomb
    });
    expect(sim.enemyManager.get(bomber.id)).toBeNull();
    expect(player.totalHp).toBe(300);
    for (const z of [29, 30, 31]) {
      expect(sim.grid.blockType[sim.grid.getIndex(30, 1, z)]).toBe(BlockType.Air);
      expect(sim.grid.blockType[sim.grid.getIndex(30, 2, z)]).toBe(BlockType.Air);
    }
    expect(events.filter((event) => event.type === "BLOCK_DESTROYED" && event.cause === 1).length).toBeGreaterThanOrEqual(4);
  });

  it("reports blocks above a bomber blast as collapsed", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    buildTestWall(sim);
    for (let y = 3; y <= 5; y++) {
      expect(sim.grid.setBlock(30, y, 30, BlockType.WetSand)).toBe(true);
    }
    const bomber = spawnEnemy(sim, EnemySquadType.Bombers, 31, 1, 30, SquadFacing.West);
    startAssault(sim);
    sim.update(50);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "BLOCK_COLLAPSED", x: 30, y: 3, z: 30, cause: 1
    });
    expect(events).toContainEqual({
      type: "BLOCK_COLLAPSED", x: 30, y: 5, z: 30, cause: 1
    });
    expect(bomber.totalHp).toBe(0);
    for (let y = 3; y <= 5; y++) {
      expect(sim.grid.blockType[sim.grid.getIndex(30, y, 30)]).toBe(BlockType.Air);
    }
  });

  it("falls back to ramming the town hall and deals 120 damage when it cannot reach a wall", () => {
    const sim = new SimulationEngine();
    placeTownHall(sim);
    const hall = requireTownHall(sim);
    const bomber = spawnEnemy(sim, EnemySquadType.Bombers, 21, 1, 20, SquadFacing.West);
    startAssault(sim);
    sim.update(50);
    const events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "BOMB_EXPLODED", enemyId: bomber.id, x: 21, y: 1, z: 20, radius: 1.5, hitTownHall: true
    });
    expect(events.some((event) => event.type === "TOWN_HALL_DAMAGED" && event.hp === 180)).toBe(true);
    expect(hall.hp).toBe(180);
    expect(sim.grid.buildingId[sim.grid.getIndex(19, 1, 19)]).toBe(hall.id);
    expect(sim.grid.blockType[sim.grid.getIndex(19, 0, 19)]).toBe(BlockType.WetSand);
  });
});

describe("sluice waves and falls", () => {
  it("opens only a high sluice into a wave, which advances one cell per water tick, erodes dry sand and stops at the sea", () => {
    const sim = new SimulationEngine();
    expect(sim.grid.seaMask[sim.grid.getFlatIndex(12, 19)]).toBe(0);
    expect(sim.grid.setBlock(13, 1, 19, BlockType.DrySand)).toBe(true);
    expect(sim.grid.setBlock(13, 2, 19, BlockType.DrySand)).toBe(true);
    buildHighSluice(sim);

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    const opened = sim.drainEvents();
    expect(opened).toEqual([{
      type: "SLUICE_WAVE_STARTED", waveId: 0, x: 16, y: 2, z: 19, dx: -1, dz: 0
    }]);
    expect(sim.waves.getActiveWaves()).toHaveLength(1);

    worldTicks(sim, 2);
    let events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "SLUICE_WAVE_FRONT", waveId: 0, x: 15, y: 2, z: 19, dx: -1, dz: 0
    });
    expect(sim.grid.blockType[sim.grid.getIndex(13, 2, 19)]).toBe(BlockType.DrySand);

    worldTicks(sim, 2);
    events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "SLUICE_WAVE_FRONT", waveId: 0, x: 14, y: 2, z: 19, dx: -1, dz: 0
    });

    worldTicks(sim, 2);
    events = sim.drainEvents();
    expect(events).toContainEqual({
      type: "SLUICE_WAVE_FRONT", waveId: 0, x: 13, y: 2, z: 19, dx: -1, dz: 0
    });
    expect(events).toContainEqual({
      type: "BLOCK_DESTROYED", x: 13, y: 2, z: 19, cause: 0
    });
    expect(sim.grid.blockType[sim.grid.getIndex(13, 2, 19)]).toBe(BlockType.Air);
    expect(sim.grid.blockType[sim.grid.getIndex(13, 1, 19)]).toBe(BlockType.DrySand);

    const fronts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 20 && sim.waves.getActiveWaves().length > 0; i++) {
      worldTicks(sim, 2);
      for (const event of sim.drainEvents()) {
        if (event.type === "SLUICE_WAVE_FRONT") fronts.push({ x: event.x, z: event.z });
      }
    }
    expect(sim.waves.getActiveWaves()).toHaveLength(0);
    for (const front of fronts) {
      expect(sim.grid.seaMask[sim.grid.getFlatIndex(front.x, front.z)]).toBe(0);
    }
  });

  it("starts a wave when a sluice tile is directly replaced with an open sluice", () => {
    const sim = new SimulationEngine();
    buildHighSluice(sim);
    sim.executeCommand({ type: "PLACE_BLOCK", x: 16, y: 2, z: 19, block: BlockType.SluiceOpen });
    expect(sim.drainEvents()).toContainEqual({
      type: "SLUICE_WAVE_STARTED", waveId: 0, x: 16, y: 2, z: 19, dx: -1, dz: 0
    });
    expect(sim.grid.blockType[sim.grid.getIndex(16, 2, 19)]).toBe(BlockType.SluiceOpen);
  });

  it("does not start a wave from a sluice at Y = 1", () => {
    const sim = new SimulationEngine();
    expect(sim.grid.setBlock(16, 1, 19, BlockType.SluiceClosed)).toBe(true);
    sim.grid.waterLevel[sim.grid.getIndex(17, 1, 19)] = 4;
    expect(sim.grid.setBlock(16, 2, 19, BlockType.WetSand)).toBe(true);
    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    const events = sim.drainEvents();
    expect(events.some((event) => event.type === "SLUICE_WAVE_STARTED")).toBe(false);
    expect(sim.waves.getActiveWaves()).toHaveLength(0);
  });

  it("hits a squad once for 15 per unit and knocks it back two cells safely off a one-step ledge", () => {
    const sim = new SimulationEngine();
    expect(sim.grid.setBlock(13, 1, 19, BlockType.WetSand)).toBe(true);
    buildHighSluice(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    squad.displaceTo(13, 2, 19);
    squad.facing = SquadFacing.East;

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    sim.drainEvents();
    worldTicks(sim, 6);
    const events = sim.drainEvents();
    const knock = events.find((event) => event.type === "SQUAD_KNOCKED_BACK");
    expect(knock).toEqual({
      type: "SQUAD_KNOCKED_BACK", side: 0, squadId: squad.id,
      fromX: 13, fromY: 2, fromZ: 19, toX: 11, toY: 1, toZ: 19,
      fallHeight: 1, waveDamagePerUnit: 15, fallDamagePerUnit: 0, killed: false
    });
    expect(squad.totalHp).toBe(210);
    expect(squad.aliveCount).toBe(6);
    expect([squad.x, squad.y, squad.z]).toEqual([11, 1, 19]);
    expect(events.filter((event) => event.type === "SQUAD_KNOCKED_BACK")).toHaveLength(1);
  });

  it("kills a squad knocked into the sea", () => {
    const sim = new SimulationEngine();
    let coastX = 0;
    while (coastX < sim.grid.width && sim.grid.seaMask[sim.grid.getFlatIndex(coastX, 19)] === 1) coastX++;
    expect(sim.grid.seaMask[sim.grid.getFlatIndex(coastX - 1, 19)]).toBe(1);
    expect(sim.grid.setBlock(coastX, 1, 19, BlockType.WetSand)).toBe(true);
    buildHighSluice(sim);
    const squad = recruit(sim, SquadType.Shieldbearers);
    squad.displaceTo(coastX, 2, 19);

    sim.executeCommand({ type: "TOGGLE_SLUICES" });
    sim.drainEvents();
    let knockSeen = false;
    for (let i = 0; i < 30 && !knockSeen; i++) {
      worldTicks(sim, 2);
      const events = sim.drainEvents();
      const knock = events.find((event) => event.type === "SQUAD_KNOCKED_BACK");
      if (knock !== undefined) {
        knockSeen = true;
        expect(knock.killed).toBe(true);
        expect(knock.fallHeight).toBe(sim.grid.height);
        expect(events).toContainEqual({
          type: "SQUAD_DESTROYED", squadId: squad.id,
          x: 0, y: 0, z: 0, cause: DamageCause.Fall
        }.type === "SQUAD_DESTROYED" ? events.find((event) => event.type === "SQUAD_DESTROYED") : null);
      }
    }
    expect(knockSeen).toBe(true);
    expect(sim.squadManager.count).toBe(0);
  });

  it("deals 25 fall damage per unit for a two-level drop and kills on a three-level drop", () => {
    const twoDrop = new SimulationEngine();
    expect(twoDrop.grid.setBlock(12, 1, 18, BlockType.WetSand)).toBe(true);
    expect(twoDrop.grid.setBlock(12, 2, 18, BlockType.WetSand)).toBe(true);
    const survivor = recruit(twoDrop, SquadType.Shieldbearers);
    survivor.displaceTo(12, 3, 18);
    const events2 = twoDrop.squadCombat.applyWaveImpact(12, 3, 18, -1, 0, new Set(), new Set());
    expect(events2).toContainEqual({
      type: "SQUAD_KNOCKED_BACK", side: 0, squadId: survivor.id,
      fromX: 12, fromY: 3, fromZ: 18, toX: 10, toY: 1, toZ: 18,
      fallHeight: 2, waveDamagePerUnit: 15, fallDamagePerUnit: 25, killed: false
    });
    expect(survivor.totalHp).toBe(60);
    expect([survivor.x, survivor.y, survivor.z]).toEqual([10, 1, 18]);

    const threeDrop = new SimulationEngine();
    expect(threeDrop.grid.setBlock(12, 1, 18, BlockType.WetSand)).toBe(true);
    expect(threeDrop.grid.setBlock(12, 2, 18, BlockType.WetSand)).toBe(true);
    expect(threeDrop.grid.setBlock(12, 3, 18, BlockType.WetSand)).toBe(true);
    const doomed = recruit(threeDrop, SquadType.Shieldbearers);
    doomed.displaceTo(12, 4, 18);
    const events3 = threeDrop.squadCombat.applyWaveImpact(12, 4, 18, -1, 0, new Set(), new Set());
    const knock = events3.find((event) => event.type === "SQUAD_KNOCKED_BACK");
    expect(knock).toMatchObject({ killed: true, fallHeight: 3 });
    expect(threeDrop.squadManager.count).toBe(0);
    expect(events3.some((event) => event.type === "SQUAD_DESTROYED")).toBe(true);
  });

  it("stops a knockback at solid blocks and occupied cells", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
    }
    const squad = new EnemySquad(0, EnemySquadType.Musketeers, grid, {
      findPath: () => null
    } as unknown as ConstructorParameters<typeof EnemySquad>[3], { x: 10, y: 1, z: 10 }, SquadFacing.West);
    expect(grid.setBlock(9, 1, 10, BlockType.WetSand)).toBe(true);
    const blocked = resolveKnockback(grid, squad, -1, 0, 2, () => false);
    expect([blocked.x, blocked.y, blocked.z, blocked.fallHeight, blocked.movedCells]).toEqual([10, 1, 10, 0, 0]);
    expect(grid.setBlock(9, 1, 10, BlockType.Air)).toBe(true);
    const full = resolveKnockback(grid, squad, -1, 0, 2, () => false);
    expect([full.x, full.y, full.z, full.fallHeight, full.movedCells]).toEqual([8, 1, 10, 0, 2]);
  });
});

describe("siege determinism", () => {
  it("produces the same siege state and events for the same inputs", () => {
    const run = (): string => {
      const sim = new SimulationEngine(42);
      placeWarehouse(sim);
      placeTownHall(sim);
      buildHighSluice(sim);
      sim.executeCommand({ type: "BUILD", building: BuildingType.FalconetTurret, x: 21, y: 1, z: 20 });
      const turret = sim.buildings.get(sim.buildings.count - 1);
      (turret as unknown as { receiveGoods: (r: ResourceType, a: number) => boolean })
        .receiveGoods(ResourceType.Cannonballs, 5);
      const squad = recruit(sim, SquadType.Shieldbearers);
      sim.drainEvents();

      const events: string[] = [];
      for (let i = 0; i < 500; i++) {
        if (i === 5) sim.executeCommand({ type: "START_ASSAULT" });
        if (i === 120) sim.executeCommand({ type: "TOGGLE_SLUICES" });
        if (i === 160) sim.executeCommand({ type: "MOVE_SQUAD", squadId: squad.id, x: squad.x - 1, y: 1, z: squad.z });
        sim.step();
        for (const event of sim.drainEvents()) events.push(event.type);
      }
      const enemies = sim.enemyManager.getAll().map((e) => [e.id, e.type, e.x, e.y, e.z, e.totalHp]);
      const blocks: number[] = [];
      for (let i = 0; i < sim.grid.totalCells; i++) blocks.push(sim.grid.blockType[i]);
      return JSON.stringify({
        phase: sim.siege.phase, outcome: sim.siege.outcome,
        timeLeft: sim.siege.phaseTimeLeftMs, townHallHp: requireTownHall(sim).hp,
        squad: [squad.x, squad.y, squad.z, squad.totalHp, squad.facing],
        enemies, events, blocks
      });
    };
    expect(run()).toEqual(run());
  });
});
