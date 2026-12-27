import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, CarrierState, LogisticsManager, Pathfinder,
  ResourceType, SimulationEngine, VoxelGrid, Workshop
} from "../src";

const SITE = { x: 307, y: 1, z: 316 };
const SECOND_SITE = { x: 307, y: 1, z: 319 };

function ensureWarehouse(sim: SimulationEngine): void {
  if (sim.buildings.hub !== null) return;
  sim.executeCommand({ type: "BUILD", building: BuildingType.Warehouse, x: 304, y: 1, z: 316 });
  expect(sim.drainEvents().map((event) => event.type)).toEqual(["BUILDING_PLACED"]);
}

function build(sim: SimulationEngine, type: BuildingType, site = SITE): Workshop {
  ensureWarehouse(sim);
  sim.executeCommand({ type: "BUILD", building: type, ...site });
  const events = sim.drainEvents();
  expect(events.map((event) => event.type)).toEqual(["BUILDING_PLACED"]);
  return sim.buildings.get(sim.buildings.count - 1) as Workshop;
}

/** Runs ticks until done() holds; how many it took, or -1 when it never did within limit. */
function runUntil(sim: SimulationEngine, done: () => boolean, limit: number): number {
  for (let ticks = 0; ticks < limit; ticks++) {
    if (done()) return ticks;
    sim.step();
  }
  return done() ? limit : -1;
}

function deliveries(sim: SimulationEngine): { building: number; resource: ResourceType; amount: number }[] {
  return sim.drainEvents()
    .filter((event) => event.type === "RESOURCE_DELIVERED")
    .map((event) => ({ building: event.building, resource: event.resource, amount: event.amount }));
}

function layTrail(grid: VoxelGrid, cells: readonly (readonly [number, number])[]): void {
  for (const [x, z] of cells) expect(grid.setTrail(x, 1, z, true)).toBe(true);
}

/** Trail column touching the warehouse and both standard building sites. */
function connectSites(grid: VoxelGrid): void {
  layTrail(grid, [[306, 316], [306, 317], [306, 318]]);
}

/** A flat sand grid with the start warehouse, sawmill and distillery: nothing else lies between them. */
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

describe("direct logistics", () => {
  it("carries planks straight from the sawmill to a distillery that has room", () => {
    const sim = new SimulationEngine();
    const sawmill = build(sim, BuildingType.Sawmill, SITE);
    const distillery = build(sim, BuildingType.Distillery, SECOND_SITE);
    connectSites(sim.grid);
    // Empty the warehouse so the distillery can only be fed by the sawmill.
    const hub = sim.buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    expect(hub.takeGoods(ResourceType.Planks, sim.buildings.getStock(ResourceType.Planks))).toBe(true);

    expect(runUntil(sim, () => distillery.isWorking, 300)).toBeGreaterThan(0);
    // Let the current output leave too: without trails carriers are slower than the sawmill's cycle.
    runUntil(sim, () => sawmill.getGoodsCount(ResourceType.Planks) === 0, 300);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(0);

    const brought = deliveries(sim).filter((d) => d.resource === ResourceType.Planks);
    expect(brought.length).toBeGreaterThan(0);
    expect(brought.every((d) => d.building === distillery.id && d.amount === 1)).toBe(true);
  });

  it("carries rum straight from the distillery to a quarry that has room", () => {
    const sim = new SimulationEngine();
    const distillery = build(sim, BuildingType.Distillery, SITE);
    const quarry = build(sim, BuildingType.Quarry, SECOND_SITE);
    connectSites(sim.grid);
    // Empty the warehouse so the quarry can only be fed by the distillery.
    const hub = sim.buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    expect(hub.takeGoods(ResourceType.Rum, sim.buildings.getStock(ResourceType.Rum))).toBe(true);

    expect(runUntil(sim, () => quarry.isWorking, 500)).toBeGreaterThan(0);
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(0);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(0);

    const brought = deliveries(sim).filter((d) => d.building === quarry.id);
    expect(brought.length).toBeGreaterThan(0);
    expect(brought.every((d) => d.resource === ResourceType.Rum && d.amount === 1)).toBe(true);
  });

  it("sends the sawmill's plank to the warehouse when the distillery's input buffer is full", () => {
    const { grid, buildings, logistics } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, SITE.x, SITE.y, SITE.z) as Workshop;
    const distillery = buildings.place(BuildingType.Distillery, 300, 1, 316) as Workshop;
    layTrail(grid, [[306, 316]]);
    for (let i = 0; i < 40; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);
    expect(distillery.receiveGoods(ResourceType.Planks, distillery.getReceiveRoom())).toBe(true);
    expect(distillery.getReceiveRoom()).toBe(0);

    const hub = buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    const before = hub.getGoodsCount(ResourceType.Planks);
    for (let i = 0; i < 100; i++) logistics.step(100);

    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    expect(distillery.getReceiveRoom()).toBe(0);
    expect(hub.getGoodsCount(ResourceType.Planks)).toBe(before + 1);
  });

  it("prefers the local producer over the warehouse and promises no more loads than fit", () => {
    const { grid, buildings, logistics } = flatWorld();
    const sawmill = buildings.place(BuildingType.Sawmill, SITE.x, SITE.y, SITE.z) as Workshop;
    const distillery = buildings.place(BuildingType.Distillery, 300, 1, 316) as Workshop;
    // One trail reaches the sawmill on the east side, another the distillery on the west.
    layTrail(grid, [[306, 316], [302, 316], [303, 316]]);
    for (let i = 0; i < 40; i++) sawmill.step();
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);

    const hub = buildings.hub;
    expect(hub).not.toBeNull();
    if (hub === null) return;
    const hubPlanks = hub.getGoodsCount(ResourceType.Planks);
    logistics.step(100);

    const promised = logistics.queueLength + logistics.carriers.filter((c) => c.bringsTo(distillery.id)).length;
    expect(promised).toBe(6);
    expect(logistics.carriers.some((c) => c.reservesFrom(sawmill.id, ResourceType.Planks))).toBe(true);

    // Let every promised load arrive: the distillery fills exactly, the rest of the planks stays in the warehouse.
    for (let i = 0; i < 200; i++) logistics.step(100);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);
    expect(distillery.getReceiveRoom()).toBe(0);
    expect(hub.getGoodsCount(ResourceType.Planks)).toBe(hubPlanks - 5);
    expect(logistics.carriers.every((c) => c.state === CarrierState.Idle)).toBe(true);
  });

  it("still tops up consumers from the warehouse when no producer has goods", () => {
    const sim = new SimulationEngine();
    const quarry = build(sim, BuildingType.Quarry, SITE);
    layTrail(sim.grid, [[306, 316]]);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBe(10);

    expect(runUntil(sim, () => quarry.isWorking, 300)).toBeGreaterThan(0);
    expect(sim.buildings.getStock(ResourceType.Rum)).toBeLessThan(10);
    const brought = deliveries(sim).filter((d) => d.building === quarry.id);
    expect(brought).toContainEqual({ building: quarry.id, resource: ResourceType.Rum, amount: 1 });
  });
});
