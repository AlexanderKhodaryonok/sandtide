import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, BuildingManager, BuildingType, CarrierState, FalconetTurret,
  LogisticsManager, NO_RESOURCE, Pathfinder, ResourceType, SimulationEngine, VoxelGrid, Workshop
} from "../src";

const CANNONBALLS = ResourceType.Cannonballs;

function placeWarehouse(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
  sim.drainEvents();
}

function buildTurret(sim: SimulationEngine, x: number, y: number, z: number): FalconetTurret {
  sim.executeCommand({ type: "BUILD", building: BuildingType.FalconetTurret, x, y, z });
  const events = sim.drainEvents();
  expect(events).toEqual([{ type: "BUILDING_PLACED", building: BuildingType.FalconetTurret, x, y, z }]);
  return sim.buildings.get(sim.buildings.count - 1) as FalconetTurret;
}

function buildReason(sim: SimulationEngine, x: number, y: number, z: number): BuildRejectReason {
  sim.executeCommand({ type: "BUILD", building: BuildingType.FalconetTurret, x, y, z });
  const events = sim.drainEvents();
  expect(events.length).toBe(1);
  expect(events[0].type).toBe("BUILD_REJECTED");
  if (events[0].type !== "BUILD_REJECTED") throw new Error("unexpected event");
  return events[0].reason;
}

/** A flat sand grid with the start warehouse: clear ground for logistics tests. */
function flatWorld(): { grid: VoxelGrid; buildings: BuildingManager; logistics: LogisticsManager } {
  const grid = new VoxelGrid();
  for (let z = 0; z < grid.depth; z++) {
    for (let x = 0; x < grid.width; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
  }
  const buildings = new BuildingManager(grid);
  expect(buildings.place(BuildingType.Warehouse, 304, 1, 316)).not.toBeNull();
  const logistics = new LogisticsManager(grid, new Pathfinder(grid), buildings);
  return { grid, buildings, logistics };
}

describe("falconet turret", () => {
  it("takes a 2×2 footprint on solid ground or on a wall, and charges twelve planks", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);

    const onGround = buildTurret(sim, 307, 1, 316);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(13);
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        expect(sim.grid.buildingId[sim.grid.getIndex(307 + dx, 1, 316 + dz)]).toBe(onGround.id);
        expect(sim.grid.buildingId[sim.grid.getIndex(307 + dx, 2, 316 + dz)]).toBe(onGround.id);
      }
    }
    // A second tower may not overlap the four-cell footprint.
    expect(buildReason(sim, 308, 1, 316)).toBe(BuildRejectReason.Obstructed);

    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        expect(sim.grid.setBlock(307 + dx, 1, 314 + dz, BlockType.WetSand)).toBe(true);
      }
    }
    const onWall = buildTurret(sim, 307, 2, 314);
    expect([onWall.x, onWall.y, onWall.z]).toEqual([307, 2, 314]);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(1);
    expect(sim.grid.isCellVacant(308, 2, 315)).toBe(false);
    expect(sim.grid.setBlock(308, 1, 315, BlockType.Air)).toBe(false);
    expect(sim.canBuild(BuildingType.FalconetTurret, 307, 2, 314)).toBe(BuildRejectReason.Obstructed);
  });

  it("refuses a footprint below ground, off the grid, without support, or without the planks to pay for it", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);

    expect(buildReason(sim, 307, 0, 316)).toBe(BuildRejectReason.OutOfBounds);
    expect(buildReason(sim, 607, 1, 286)).toBe(BuildRejectReason.OutOfBounds);
    expect(buildReason(sim, 307, 2, 316)).toBe(BuildRejectReason.NoGround);
    expect(buildReason(sim, 304, 1, 316)).toBe(BuildRejectReason.Obstructed);

    buildTurret(sim, 307, 1, 316);
    buildTurret(sim, 307, 1, 319);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(1);
    expect(buildReason(sim, 311, 1, 316)).toBe(BuildRejectReason.NotEnoughResources);
    expect(sim.buildings.count).toBe(3);
  });

  it("keeps its five cannonballs until carriers can climb up to a wall-top gun", () => {
    const sim = new SimulationEngine();
    placeWarehouse(sim);
    for (let dz = 0; dz < 2; dz++) {
      for (let dx = 0; dx < 2; dx++) {
        expect(sim.grid.setBlock(307 + dx, 1, 316 + dz, BlockType.WetSand)).toBe(true);
      }
    }
    const turret = buildTurret(sim, 307, 2, 316);

    // The wall stands alone, so the gun has no access cell at its level: orders wait.
    // Three carriers take loads from the warehouse and stand with them, waiting for a way up.
    for (let i = 0; i < 80; i++) sim.step();
    expect(turret.getAmmoCount()).toBe(0);
    expect(sim.buildings.getStock(CANNONBALLS)).toBe(7);
    expect(sim.logistics.queueLength).toBe(2);
    for (const carrier of sim.logistics.carriers) {
      expect([carrier.state, carrier.cargo]).toEqual([CarrierState.ToTarget, CANNONBALLS]);
    }

    // A plank against the wall makes (36, 2, 46) reachable and standable; a sand
    // trail runs from the warehouse's gate up onto the plank to the gun's access cell.
    expect(sim.grid.setBlock(306, 1, 316, BlockType.DriftwoodPlank)).toBe(true);
    expect(turret.getAccessCells(sim.grid).length).toBe(1);
    expect(sim.grid.setTrail(306, 1, 315, true)).toBe(true);
    expect(sim.grid.setTrail(306, 2, 316, true)).toBe(true);

    let sawLoaded = false;
    let ticks = 0;
    for (; ticks < 600 && turret.getAmmoCount() < 5; ticks++) {
      sim.step();
      for (const carrier of sim.logistics.carriers) {
        if (carrier.cargo === CANNONBALLS && carrier.state === CarrierState.ToTarget) sawLoaded = true;
      }
    }
    expect(turret.getAmmoCount()).toBe(5);
    expect(ticks).toBeGreaterThan(0);
    expect(sawLoaded).toBe(true);
    expect(turret.getReceiveRoom()).toBe(0);
    expect(sim.buildings.getStock(CANNONBALLS)).toBe(5);
    expect(sim.logistics.queueLength).toBe(0);

    const delivered = sim.drainEvents().filter((e) => e.type === "RESOURCE_DELIVERED");
    expect(delivered).toHaveLength(5);
    for (const event of delivered) {
      if (event.type !== "RESOURCE_DELIVERED") throw new Error("unexpected event");
      expect([event.building, event.resource, event.amount]).toEqual([turret.id, CANNONBALLS, 1]);
    }

    // Full gun asks for nothing more.
    for (let i = 0; i < 100; i++) sim.step();
    expect(sim.buildings.getStock(CANNONBALLS)).toBe(5);
    expect(sim.logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);
  });

  it("prefers cannonballs straight from the quarry, then tops the gun up from the warehouse", () => {
    const { grid, buildings, logistics } = flatWorld();
    const quarry = buildings.place(BuildingType.Quarry, 307, 1, 316) as Workshop;
    const turret = buildings.place(BuildingType.FalconetTurret, 300, 1, 316) as FalconetTurret;
    expect([quarry, turret].every((b) => b !== null)).toBe(true);
    // Trails reach the quarry on the warehouse's east side and the turret on its west.
    for (const [x, z] of [[306, 316], [302, 316], [303, 316]]) {
      expect(grid.setTrail(x, 1, z, true)).toBe(true);
    }
    // Take the rum away so the quarry stays idle: the only quarry rounds are the two put by hand.
    const hub = buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    expect(hub.takeGoods(ResourceType.Rum, buildings.getStock(ResourceType.Rum))).toBe(true);
    // Two rounds ready at the quarry, ten in the warehouse.
    expect(quarry.returnGoods(CANNONBALLS, 2)).toBe(true);

    logistics.step(100);
    // The two quarry loads are queued first and handed out before warehouse loads.
    expect(logistics.carriers.filter((c) => c.reservesFrom(quarry.id, CANNONBALLS))).toHaveLength(2);
    expect(logistics.carriers.filter((c) => c.bringsTo(turret.id))).toHaveLength(3);

    for (let i = 0; i < 1000 && turret.getAmmoCount() < 5; i++) logistics.step(100);
    expect(turret.getAmmoCount()).toBe(5);
    expect(quarry.getGoodsCount(CANNONBALLS)).toBe(0);
    expect(buildings.getStock(CANNONBALLS)).toBe(7);
    expect(logistics.queueLength).toBe(0);
    expect(logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);
    expect(logistics.carriers.every((c) => c.cargo === NO_RESOURCE)).toBe(true);

    // No more requests while the buffer is full.
    for (let i = 0; i < 100; i++) logistics.step(100);
    expect(buildings.getStock(CANNONBALLS)).toBe(7);
    expect(turret.getAmmoCount()).toBe(5);
  });
});
