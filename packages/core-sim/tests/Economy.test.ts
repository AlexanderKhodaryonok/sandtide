import { describe, expect, it } from "vitest";
import economyConfig from "../../shared-data/economy.json";
import {
  BlockType, BuildRejectReason, BuildingType, Distillery, FalconetTurret, Quarry, RESOURCE_COUNT,
  ResourceType, Sawmill, SimulationEngine, VoxelGrid, Warehouse, getBuildingDef
} from "../src";

const START = economyConfig.startWarehouse;

function steps(subject: { step(): void }, count: number): void {
  for (let i = 0; i < count; i++) subject.step();
}

function build(sim: SimulationEngine, type: BuildingType, x: number, y: number, z: number): void {
  sim.executeCommand({ type: "BUILD", building: type, x, y, z });
}

function rejected(sim: SimulationEngine, type: BuildingType, x: number, y: number, z: number): BuildRejectReason {
  build(sim, type, x, y, z);
  const events = sim.drainEvents();
  expect(events.length).toBe(1);
  expect(events[0].type).toBe("BUILD_REJECTED");
  if (events[0].type !== "BUILD_REJECTED") throw new Error("unexpected event");
  return events[0].reason;
}

/** The four cells a 2×2 building with its corner on (x, y, z) occupies. */
function footprint(x: number, y: number, z: number): number[][] {
  return [[x, y, z], [x + 1, y, z], [x, y, z + 1], [x + 1, y, z + 1]];
}

function buildingIdsAt(grid: VoxelGrid, cells: number[][]): number[] {
  return cells.map(([x, y, z]) => grid.buildingId[grid.getIndex(x, y, z)]);
}

describe("economy config", () => {
  it("has a resource name for every member of ResourceType, and no other", () => {
    const members = Object.keys(ResourceType).filter((key) => isNaN(Number(key))).sort();

    expect(Object.keys(economyConfig.startStock).sort()).toEqual(members);
    expect(RESOURCE_COUNT).toBe(members.length);
  });

  it("has a definition for every member of BuildingType", () => {
    const members = Object.keys(BuildingType).filter((key) => isNaN(Number(key)));

    for (const name of members) {
      const type = BuildingType[name as keyof typeof BuildingType];
      const def = getBuildingDef(type);
      expect(def.type).toBe(type);
      expect(def.size).toBeGreaterThan(0);
    }
  });

  it("carries the balance table: costs, cycles, buffers", () => {
    const sawmill = getBuildingDef(BuildingType.Sawmill);
    const distillery = getBuildingDef(BuildingType.Distillery);
    const quarry = getBuildingDef(BuildingType.Quarry);
    const falconet = getBuildingDef(BuildingType.FalconetTurret);
    const warehouse = getBuildingDef(BuildingType.Warehouse);

    expect(sawmill.size).toBe(2);
    expect(sawmill.cost[ResourceType.Planks]).toBe(6);
    expect(Array.from(sawmill.inputs)).toEqual([0, 0, 0]);
    expect(Array.from(sawmill.outputs)).toEqual([1, 0, 0]);
    expect([sawmill.cycleTicks, sawmill.inputStorage, sawmill.outputStorage]).toEqual([40, 0, 8]);

    expect(distillery.cost[ResourceType.Planks]).toBe(8);
    expect(Array.from(distillery.inputs)).toEqual([1, 0, 0]);
    expect(Array.from(distillery.outputs)).toEqual([0, 1, 0]);
    expect([distillery.cycleTicks, distillery.inputStorage, distillery.outputStorage]).toEqual([50, 6, 6]);

    expect(quarry.cost[ResourceType.Planks]).toBe(10);
    expect(Array.from(quarry.inputs)).toEqual([0, 1, 0]);
    expect(Array.from(quarry.outputs)).toEqual([0, 0, 2]);
    expect([quarry.cycleTicks, quarry.inputStorage, quarry.outputStorage]).toEqual([60, 4, 10]);

    expect(falconet.size).toBe(1);
    expect(falconet.cost[ResourceType.Planks]).toBe(12);
    expect(Array.from(falconet.inputs)).toEqual([0, 0, 1]);
    expect(Array.from(falconet.outputs)).toEqual([0, 0, 0]);
    expect([falconet.cycleTicks, falconet.inputStorage, falconet.outputStorage]).toEqual([30, 5, 0]);

    expect([warehouse.size, warehouse.inputStorage, warehouse.outputStorage]).toEqual([2, 0, 100]);
  });
});

describe("buildings", () => {
  it("makes a plank every forty ticks and stands still once its output buffer is full", () => {
    const sawmill = new Sawmill(1, 10, 1, 10);

    expect(sawmill.isWorking).toBe(false);
    sawmill.step();
    expect(sawmill.isWorking).toBe(true);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(0);

    steps(sawmill, 39);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(1);

    steps(sawmill, 7 * 40);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);
    expect(sawmill.getOutputFill()).toBe(1);

    steps(sawmill, 80);
    expect(sawmill.getGoodsCount(ResourceType.Planks)).toBe(8);
    expect(sawmill.isWorking).toBe(false);

    expect(sawmill.takeGoods(ResourceType.Planks, 8)).toBe(true);
    sawmill.step();
    expect(sawmill.isWorking).toBe(true);
  });

  it("burns a plank into a barrel of rum every fifty ticks, and only when a plank came in", () => {
    const distillery = new Distillery(1, 10, 1, 10);

    steps(distillery, 200);
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(0);
    expect(distillery.isWorking).toBe(false);

    expect(distillery.receiveGoods(ResourceType.Planks, 1)).toBe(true);
    expect(distillery.getReceiveRoom()).toBe(5);
    expect(distillery.getInputFill()).toBeCloseTo(1 / 6);
    distillery.step();
    expect(distillery.getReceiveRoom()).toBe(6);

    steps(distillery, 48);
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(0);
    distillery.step();
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(1);
    expect(distillery.getOutputFill()).toBeCloseTo(1 / 6);
    expect(distillery.isWorking).toBe(false);
  });

  it("digs two cannonballs out of a barrel of rum every sixty ticks", () => {
    const quarry = new Quarry(1, 10, 1, 10);
    quarry.receiveGoods(ResourceType.Rum, 1);

    steps(quarry, 60);
    expect([quarry.getGoodsCount(ResourceType.Rum), quarry.getGoodsCount(ResourceType.Cannonballs)]).toEqual([0, 2]);
  });

  it("only takes its inputs in and gives its outputs up, and takes goods back where they came from", () => {
    const distillery = new Distillery(1, 10, 1, 10);

    expect(distillery.receiveGoods(ResourceType.Rum, 1)).toBe(false);
    expect(distillery.returnGoods(ResourceType.Planks, 1)).toBe(false);
    expect(distillery.returnGoods(ResourceType.Rum, 1)).toBe(true);
    expect(distillery.getGoodsCount(ResourceType.Rum)).toBe(1);
    expect(distillery.takeGoods(ResourceType.Planks, 1)).toBe(false);
    expect(distillery.takeGoods(ResourceType.Rum, 1)).toBe(true);
    expect(distillery.receiveGoods(ResourceType.Planks, 1)).toBe(true);
  });

  it("holds five cannonballs in a falconet's buffer and takes nothing else", () => {
    const falconet = new FalconetTurret(1, 10, 2, 10);

    expect([falconet.getAmmoCount(), falconet.getReceiveRoom(), falconet.getInputFill()]).toEqual([0, 5, 0]);
    expect(falconet.receiveGoods(ResourceType.Planks, 1)).toBe(false);
    expect(falconet.receiveGoods(ResourceType.Rum, 1)).toBe(false);
    expect(falconet.receiveGoods(ResourceType.Cannonballs, 5)).toBe(true);
    expect(falconet.receiveGoods(ResourceType.Cannonballs, 1)).toBe(false);
    expect([falconet.getAmmoCount(), falconet.getReceiveRoom(), falconet.getInputFill()]).toEqual([5, 0, 1]);
    // The gun is not a supplier: its rounds are not offered to other buildings.
    expect(falconet.getGoodsCount(ResourceType.Cannonballs)).toBe(0);
    expect(falconet.getOutputFill()).toBe(0);

    expect(falconet.takeGoods(ResourceType.Planks, 1)).toBe(false);
    expect(falconet.takeGoods(ResourceType.Cannonballs, 2)).toBe(true);
    expect(falconet.takeGoods(ResourceType.Cannonballs, 4)).toBe(false);
    expect([falconet.getAmmoCount(), falconet.getReceiveRoom()]).toEqual([3, 2]);
    expect(falconet.returnGoods(ResourceType.Rum, 1)).toBe(false);
    expect(falconet.returnGoods(ResourceType.Cannonballs, 2)).toBe(true);
    expect(falconet.getAmmoCount()).toBe(5);
  });

  it("keeps a warehouse's storage for all its resources alike", () => {
    const warehouse = new Warehouse(0, 10, 1, 10);

    expect(warehouse.receiveGoods(ResourceType.Planks, 60)).toBe(true);
    expect(warehouse.receiveGoods(ResourceType.Rum, 40)).toBe(true);
    expect(warehouse.getOutputFill()).toBe(1);
    expect(warehouse.receiveGoods(ResourceType.Cannonballs, 1)).toBe(false);
    expect(warehouse.takeGoods(ResourceType.Rum, 41)).toBe(false);
    expect(warehouse.takeGoods(ResourceType.Rum, 40)).toBe(true);
    expect(warehouse.receiveGoods(ResourceType.Cannonballs, 1)).toBe(true);
    expect(warehouse.getInputFill()).toBe(0);
  });
});

describe("SimulationEngine buildings", () => {
  it("starts with the warehouse on dry land, holding the starting stock", () => {
    const sim = new SimulationEngine();
    const hub = sim.buildings.hub;

    expect(sim.buildings.count).toBe(1);
    expect(hub).toBeInstanceOf(Warehouse);
    expect([hub.x, hub.y, hub.z]).toEqual([START.x, START.y, START.z]);
    expect(buildingIdsAt(sim.grid, footprint(START.x, START.y, START.z))).toEqual([0, 0, 0, 0]);
    for (const [x, y, z] of footprint(START.x, START.y, START.z)) {
      expect(sim.grid.isStandable(x, y, z)).toBe(false);
      expect(sim.grid.isStandable(x, y + 1, z)).toBe(false);
    }
    expect(hub.getAccessCells(sim.grid).length).toBeGreaterThan(0);
    expect([
      sim.buildings.getStock(ResourceType.Planks),
      sim.buildings.getStock(ResourceType.Rum),
      sim.buildings.getStock(ResourceType.Cannonballs)
    ]).toEqual([25, 10, 10]);
    expect(sim.canBuild(BuildingType.Sawmill, START.x, START.y, START.z)).toBe(BuildRejectReason.Obstructed);
  });

  it("puts a sawmill beside the warehouse and charges the warehouse for it", () => {
    const sim = new SimulationEngine();
    build(sim, BuildingType.Sawmill, 15, 1, 16);

    expect(sim.drainEvents()).toEqual([{ type: "BUILDING_PLACED", building: BuildingType.Sawmill, x: 15, y: 1, z: 16 }]);
    expect(sim.buildings.count).toBe(2);
    expect(sim.buildings.get(1)).toBeInstanceOf(Sawmill);
    expect(buildingIdsAt(sim.grid, footprint(15, 1, 16))).toEqual([1, 1, 1, 1]);
    expect(buildingIdsAt(sim.grid, footprint(START.x, START.y, START.z))).toEqual([0, 0, 0, 0]);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(19);
    expect(sim.canBuild(BuildingType.Sawmill, 15, 1, 16)).toBe(BuildRejectReason.Obstructed);
  });

  it("refuses what does not fit, says why, and charges nothing", () => {
    const sim = new SimulationEngine();

    expect(rejected(sim, BuildingType.Sawmill, 23, 1, 12)).toBe(BuildRejectReason.OutOfBounds);
    expect(rejected(sim, BuildingType.Sawmill, 10, 1, 23)).toBe(BuildRejectReason.OutOfBounds);
    expect(rejected(sim, BuildingType.Sawmill, 2, 1, 12)).toBe(BuildRejectReason.NoGround); // open sea
    expect(rejected(sim, BuildingType.Sawmill, 13, 1, 9)).toBe(BuildRejectReason.Obstructed); // the pool
    expect(rejected(sim, BuildingType.Sawmill, 12, 1, 9)).toBe(BuildRejectReason.Obstructed); // the pool wall
    expect(rejected(sim, BuildingType.Sawmill, 12, 3, 9)).toBe(BuildRejectReason.NoGround); // half on the wall top
    expect(rejected(sim, BuildingType.Sawmill, START.x, START.y, START.z)).toBe(BuildRejectReason.Obstructed);
    expect(rejected(sim, BuildingType.Sawmill, 10, 1, 11)).toBe(BuildRejectReason.UnitInWay); // the test unit
    expect(rejected(sim, BuildingType.Sawmill, 10, 1, 14)).toBe(BuildRejectReason.UnitInWay); // a carrier
    expect(sim.buildings.count).toBe(1);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(25);
  });

  it("refuses a building the warehouse cannot pay for", () => {
    const sim = new SimulationEngine();

    build(sim, BuildingType.Quarry, 15, 1, 16);
    build(sim, BuildingType.Distillery, 8, 1, 16);
    build(sim, BuildingType.Sawmill, 15, 1, 19);
    expect(sim.drainEvents().map((event) => event.type)).toEqual(["BUILDING_PLACED", "BUILDING_PLACED", "BUILDING_PLACED"]);
    expect(sim.buildings.getStock(ResourceType.Planks)).toBe(1);

    expect(rejected(sim, BuildingType.Sawmill, 8, 1, 19)).toBe(BuildRejectReason.NotEnoughResources);
    expect(sim.buildings.count).toBe(4);
  });

  it("keeps blocks and water out of a building, and its ground under it", () => {
    const sim = new SimulationEngine();
    build(sim, BuildingType.Sawmill, 15, 1, 16);
    sim.drainEvents();
    const grid = sim.grid;

    expect(grid.setBlock(15, 1, 16, BlockType.WetSand)).toBe(false);
    expect(grid.setBlock(15, 2, 16, BlockType.WetSand)).toBe(false);
    expect(grid.setBlock(15, 0, 16, BlockType.Air)).toBe(false);

    // Both levels of the body belong to the building.
    expect(buildingIdsAt(grid, footprint(15, 2, 16))).toEqual([1, 1, 1, 1]);

    // Flood the cells east of it: the water must stay out of the building.
    grid.waterLevel[grid.getIndex(17, 1, 16)] = 4;
    grid.waterLevel[grid.getIndex(17, 1, 17)] = 4;
    grid.waterLevel[grid.getIndex(17, 2, 16)] = 4;
    grid.waterLevel[grid.getIndex(17, 2, 17)] = 4;
    steps(sim, 6);
    expect(grid.waterLevel[grid.getIndex(16, 1, 16)]).toBe(0);
    expect(grid.waterLevel[grid.getIndex(16, 1, 17)]).toBe(0);
    expect(grid.waterLevel[grid.getIndex(16, 2, 16)]).toBe(0);
    expect(grid.waterLevel[grid.getIndex(16, 2, 17)]).toBe(0);

    // Water elsewhere keeps a building off that ground as well.
    grid.waterLevel[grid.getIndex(17, 1, 19)] = 1;
    expect(rejected(sim, BuildingType.Sawmill, 16, 1, 19)).toBe(BuildRejectReason.Obstructed);
  });

  it("does not let the ground under a building collapse when it is dug out from below", () => {
    const sim = new SimulationEngine();
    const grid = sim.grid;
    // A 2×2 platform one block above the sand, with a sawmill on top of it.
    for (const [x, z] of [[14, 19], [15, 19], [14, 20], [15, 20]]) {
      expect(grid.setBlock(x, 1, z, BlockType.WetSand)).toBe(true);
    }
    build(sim, BuildingType.Sawmill, 14, 2, 19);
    expect(sim.drainEvents().map((event) => event.type)).toEqual(["BUILDING_PLACED"]);

    // Digging the sand under a pillar would make the pillar collapse: it stays, it carries the building.
    expect(grid.setBlock(14, 0, 19, BlockType.Air)).toBe(true);
    expect(grid.hasSolidBlock(14, 1, 19)).toBe(true);
    expect(buildingIdsAt(grid, footprint(14, 2, 19))).toEqual([1, 1, 1, 1]);
  });
});
