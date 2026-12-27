import { describe, expect, it } from "vitest";
import unitsConfig from "../../shared-data/units.json";
import {
  BlockType, BuildingManager, BuildingType, Carrier, CarrierState, LogisticsManager, NO_RESOURCE,
  Pathfinder, ResourceType, SimulationEngine, VoxelGrid, Workshop
} from "../src";

const HUB = 0;
// Flat sand next to the start warehouse (34..35, 46..47) where the buildable buildings fit.
const SITE = { x: 307, y: 1, z: 316 };
const SECOND_SITE = { x: 307, y: 1, z: 319 };

function steps(sim: SimulationEngine, count: number): void {
  for (let i = 0; i < count; i++) sim.step();
}

function placeWarehouse(sim: SimulationEngine): void {
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
  expect(sim.drainEvents().map((event) => event.type)).toEqual(["BUILDING_PLACED"]);
}

function build(sim: SimulationEngine, type: BuildingType, site: { x: number; y: number; z: number } = SITE): Workshop {
  if (sim.buildings.hub === null) placeWarehouse(sim);
  sim.executeCommand({ type: "BUILD", building: type, ...site });
  const events = sim.drainEvents();
  expect(events.map((event) => event.type)).toEqual(["BUILDING_PLACED"]);
  return sim.buildings.get(sim.buildings.count - 1) as Workshop;
}

/** The twelve cells around a 2×2 building with its corner on (x, y, z). */
function ring(sim: SimulationEngine, x: number, y: number, z: number): number[] {
  const cells: number[] = [];
  for (let dz = -1; dz <= 2; dz++) {
    for (let dx = -1; dx <= 2; dx++) {
      if (dx >= 0 && dx < 2 && dz >= 0 && dz < 2) continue;
      cells.push(sim.grid.getIndex(x + dx, y, z + dz));
    }
  }
  return cells;
}

function fill(sim: SimulationEngine, cells: number[], block: BlockType): void {
  const grid = sim.grid;
  for (const idx of cells) {
    expect(grid.setBlock(grid.getX(idx), grid.getY(idx), grid.getZ(idx), block)).toBe(true);
  }
}

/** Trail cells between the warehouse's access ring and the test building sites. */
function layTrail(sim: SimulationEngine, cells: readonly (readonly [number, number])[]): void {
  for (const [x, z] of cells) expect(sim.grid.setTrail(x, 1, z, true)).toBe(true);
}

/** Runs ticks until done() holds; how many it took, or -1 when it never did within limit. */
function runUntil(sim: SimulationEngine, done: () => boolean, limit: number): number {
  for (let ticks = 0; ticks < limit; ticks++) {
    if (done()) return ticks;
    sim.step();
  }
  return done() ? limit : -1;
}

function stock(sim: SimulationEngine, resource: ResourceType): number {
  return sim.buildings.getStock(resource);
}

function states(sim: SimulationEngine): CarrierState[] {
  return sim.logistics.carriers.map((carrier) => carrier.state);
}

/** Loads the carriers hold at the moment. */
function inHand(sim: SimulationEngine): number {
  return sim.logistics.carriers.filter((carrier) => carrier.cargo !== NO_RESOURCE).length;
}

/**
 * Counts every plank that did not go into the distillery's price: in the warehouse, on
 * its way, in the distillery's input buffer, in its furnace (a cycle running), or burnt
 * into rum (wherever that is now).
 */
function planksAround(sim: SimulationEngine, distillery: Workshop): number {
  const rum = sim.buildings.getStock(ResourceType.Rum) - 10 + distillery.getGoodsCount(ResourceType.Rum);
  const furnace = distillery.isWorking ? 1 : 0;
  return stock(sim, ResourceType.Planks) + inHand(sim) + (6 - distillery.getReceiveRoom()) + furnace + rum;
}

function deliveries(sim: SimulationEngine): { building: number; resource: ResourceType; amount: number }[] {
  return sim.drainEvents()
    .filter((event) => event.type === "RESOURCE_DELIVERED")
    .map((event) => ({ building: event.building, resource: event.resource, amount: event.amount }));
}

describe("logistics", () => {
  it("starts with three idle carriers at the warehouse, with nothing to do", () => {
    const sim = new SimulationEngine();
    expect(sim.logistics.carriers.length).toBe(0);
    placeWarehouse(sim);
    const carriers = sim.logistics.carriers;
    const hub = sim.buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;

    expect(carriers.length).toBe(unitsConfig.carrier.count);
    const cells = new Set<number>();
    for (const carrier of carriers) {
      expect(carrier.state).toBe(CarrierState.Idle);
      expect(carrier.cargo).toBe(NO_RESOURCE);
      expect(hub.isAccessCell(carrier.x, carrier.y, carrier.z)).toBe(true);
      cells.add(sim.grid.getIndex(carrier.x, carrier.y, carrier.z));
    }
    expect(cells.size).toBe(carriers.length);

    steps(sim, 50);
    expect(states(sim)).toEqual([CarrierState.Idle, CarrierState.Idle, CarrierState.Idle]);
    expect(sim.logistics.queueLength).toBe(0);
    expect(sim.drainEvents()).toEqual([]);
  });

  it("carries each plank the sawmill makes to the warehouse", () => {
    const sim = new SimulationEngine();
    const sawmill = build(sim, BuildingType.Sawmill);
    layTrail(sim, [[306, 316]]);

    const ticks = runUntil(sim, () => stock(sim, ResourceType.Planks) === 20, 400);
    expect(ticks).toBeGreaterThan(40); // nothing to carry before the first plank exists
    expect(ticks).toBeLessThan(120);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    expect(deliveries(sim)).toEqual([{ building: HUB, resource: ResourceType.Planks, amount: 1 }]);
    expect(states(sim)).toEqual([CarrierState.Idle, CarrierState.Idle, CarrierState.Idle]);
  });

  it("fetches planks for the distillery from the warehouse and brings its rum back", () => {
    const sim = new SimulationEngine();
    const distillery = build(sim, BuildingType.Distillery);
    layTrail(sim, [[306, 316]]);

    expect(runUntil(sim, () => distillery.getReceiveRoom() < 6, 200)).toBeGreaterThan(0);
    expect(runUntil(sim, () => stock(sim, ResourceType.Rum) === 11, 400)).toBeGreaterThan(0);
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(0);
    expect(distillery.getReceiveRoom()).toBeLessThan(6);

    // Its whole input buffer was fetched plank by plank (more once it burnt some), and the rum went back.
    const brought = deliveries(sim);
    const planksBrought = brought.filter((d) => d.building === distillery.id);
    expect(planksBrought.length).toBeGreaterThanOrEqual(6);
    expect(planksBrought.every((d) => d.resource === ResourceType.Planks && d.amount === 1)).toBe(true);
    expect(brought.filter((d) => d.building === HUB && d.resource === ResourceType.Rum).length).toBe(1);
    expect(planksAround(sim, distillery)).toBe(17);
  });

  it("leaves a request waiting while no trail reaches the building, and sees to it once one does", () => {
    const sim = new SimulationEngine();
    const sawmill = build(sim, BuildingType.Sawmill);
    const gate = ring(sim, SITE.x, SITE.y, SITE.z);
    fill(sim, gate, BlockType.WetSand);

    steps(sim, 40);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);
    expect(sim.logistics.queueLength).toBe(1);
    expect(states(sim)).toEqual([CarrierState.Idle, CarrierState.Idle, CarrierState.Idle]);
    expect(stock(sim, ResourceType.Planks)).toBe(19);

    // Opening the ground is not enough: carriers only walk trails.
    fill(sim, gate, BlockType.Air);
    steps(sim, 10);
    expect(stock(sim, ResourceType.Planks)).toBe(19);
    expect(sim.logistics.queueLength).toBe(1);

    layTrail(sim, [[306, 316]]);
    expect(runUntil(sim, () => stock(sim, ResourceType.Planks) === 20, 100)).toBeGreaterThan(0);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
  });

  it("waits with its load when the way to the target is cut, and brings it once the way is open", () => {
    const sim = new SimulationEngine();
    const distillery = build(sim, BuildingType.Distillery);
    const gate = ring(sim, SITE.x, SITE.y, SITE.z);
    fill(sim, gate, BlockType.WetSand);

    steps(sim, 30);
    // Three loads left the warehouse; none can arrive.
    expect(stock(sim, ResourceType.Planks)).toBe(14);
    expect(distillery.getReceiveRoom()).toBe(6);
    expect(states(sim)).toEqual([CarrierState.ToTarget, CarrierState.ToTarget, CarrierState.ToTarget]);
    for (const carrier of sim.logistics.carriers) {
      expect([carrier.cargo, carrier.isMoving]).toEqual([ResourceType.Planks, false]);
    }
    expect(deliveries(sim)).toEqual([]);

    fill(sim, gate, BlockType.Air);
    layTrail(sim, [[306, 316]]);
    steps(sim, 100);

    // The three waiting loads arrived first of all; the rest of the buffer was fetched after them.
    const brought = deliveries(sim);
    expect(brought.slice(0, 3)).toEqual(
      Array.from({ length: 3 }, () => ({ building: distillery.id, resource: ResourceType.Planks, amount: 1 }))
    );
    expect(distillery.getReceiveRoom()).toBeLessThan(6);
    // Nothing was lost while the carriers stood waiting.
    expect(planksAround(sim, distillery)).toBe(17);
    expect(states(sim)).toEqual([CarrierState.Idle, CarrierState.Idle, CarrierState.Idle]);
  });

  it("gives a carrier whose ground is dug away its freedom, and puts its load back", () => {
    const sim = new SimulationEngine();
    build(sim, BuildingType.Distillery);
    fill(sim, ring(sim, SITE.x, SITE.y, SITE.z), BlockType.WetSand);
    steps(sim, 30);

    const carrier = sim.logistics.carriers[0];
    expect(sim.grid.setBlock(carrier.x, 0, carrier.z, BlockType.Air)).toBe(true);
    steps(sim, 1);

    expect([carrier.state, carrier.cargo, carrier.respawnCount]).toEqual([CarrierState.Idle, NO_RESOURCE, 1]);
    expect(sim.grid.isStandable(carrier.x, carrier.y, carrier.z)).toBe(true);
    expect(stock(sim, ResourceType.Planks)).toBe(15);
    expect(sim.drainEvents()).toEqual([]);
  });

  it("does not promise more loads than the warehouse has room for, whatever the resource", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.place(BuildingType.Warehouse, 304, 1, 316)).not.toBeNull();
    const logistics = new LogisticsManager(grid, new Pathfinder(grid), buildings);

    const sawmill = buildings.place(BuildingType.Sawmill, 307, 1, 316) as Workshop;
    const distillery = buildings.place(BuildingType.Distillery, 300, 1, 316) as Workshop;
    const quarry = buildings.place(BuildingType.Quarry, 307, 1, 319) as Workshop;
    expect([sawmill, distillery, quarry].every((b) => b !== null)).toBe(true);

    // Make one crate of each resource and fill the warehouse to the brim.
    for (let i = 0; i < 40; i++) sawmill.step();
    distillery.receiveGoods(ResourceType.Planks, 1);
    for (let i = 0; i < 50; i++) distillery.step();
    quarry.receiveGoods(ResourceType.Rum, 1);
    for (let i = 0; i < 60; i++) quarry.step();
    // Fill the input buffers too, so the only trips wanted are the three back to the warehouse.
    expect(distillery.receiveGoods(ResourceType.Planks, distillery.getReceiveRoom())).toBe(true);
    expect(quarry.receiveGoods(ResourceType.Rum, quarry.getReceiveRoom())).toBe(true);
    const hub = buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    const held = buildings.getStock(ResourceType.Planks) + buildings.getStock(ResourceType.Rum) +
      buildings.getStock(ResourceType.Cannonballs);
    expect(hub.receiveGoods(ResourceType.Planks, hub.def.outputStorage - held)).toBe(true);
    expect(hub.getReceiveRoom()).toBe(0);

    // One free slot: only one of the three ready crates may be promised a trip.
    expect(hub.takeGoods(ResourceType.Planks, 1)).toBe(true);
    logistics.step(100);
    const promised = logistics.queueLength + logistics.carriers.filter((c) => c.bringsTo(hub.id)).length;
    expect(promised).toBe(1);
  });

  it("carries the same way for the same ticks", () => {
    const script = (sim: SimulationEngine, tick: number, gate: number[]): void => {
      if (tick === 1) build(sim, BuildingType.Sawmill);
      if (tick === 60) build(sim, BuildingType.Distillery, SECOND_SITE);
      if (tick === 200) fill(sim, gate, BlockType.WetSand);
      if (tick === 260) fill(sim, gate, BlockType.Air);
    };
    const run = (): { log: string[]; events: string[] } => {
      const sim = new SimulationEngine();
      const gate = ring(sim, SITE.x, SITE.y, SITE.z);
      const log: string[] = [];
      for (let tick = 0; tick < 400; tick++) {
        script(sim, tick, gate);
        sim.step();
        log.push(JSON.stringify([
          stock(sim, ResourceType.Planks), stock(sim, ResourceType.Rum),
          sim.logistics.queueLength,
          sim.logistics.carriers.map((c: Carrier) => [c.x, c.y, c.z, c.state, c.cargo, c.stepElapsedMs])
        ]));
      }
      return { log, events: sim.drainEvents().map((event) => event.type) };
    };

    expect(run()).toEqual(run());
  });
});
