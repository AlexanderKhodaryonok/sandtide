import { describe, expect, it } from "vitest";
import {
  BlockType, Building, BuildingManager, BuildingType, DeliveryEvent, FalconetTurret,
  LogisticsManager, PowderMill, PropType, ResourceType, RoadGraph, RoadPlanner, Smeltery, VoxelGrid,
  Warehouse, Workshop, applyRoadPlan
} from "../src";
import { ensure } from "./testSetup";

function attach(roads: RoadGraph, building: Building): void {
  roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
}

function connect(roads: RoadGraph, grid: VoxelGrid, from: Building, to: Building): void {
  const a = roads.getAccess(from.id)!;
  const b = roads.getAccess(to.id)!;
  const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
  ensure(plan.isValid, `road plan from building ${from.id} to ${to.id}`);
  applyRoadPlan(roads, plan);
}

describe("heavy industry chain", () => {
  it("chains IronOre and Coal into Iron, then Iron and Coal into Falconet ammo", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 24; z++) {
      for (let x = 0; x < 30; x++) grid.setBlock(x, 0, z, BlockType.GrassSoil);
    }
    for (let z = 1; z <= 12; z++) {
      for (let x = 14; x <= 25; x++) grid.setBlock(x, 0, z, BlockType.SlopeRock);
    }
    ensure(grid.setProp(14, 1, 5, PropType.OreVein, 80), "ore vein");

    const buildings = new BuildingManager(grid);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 1, 2) as Warehouse;
    warehouse.takeGoods(ResourceType.Cannonballs, warehouse.getGoodsCount(ResourceType.Cannonballs));
    warehouse.takeGoods(ResourceType.Rum, warehouse.getGoodsCount(ResourceType.Rum));
    warehouse.takeGoods(ResourceType.Bread, warehouse.getGoodsCount(ResourceType.Bread));
    ensure(warehouse.receiveGoods(ResourceType.Planks, 40), "warehouse planks");
    ensure(warehouse.receiveGoods(ResourceType.Granite, 8), "warehouse granite");
    ensure(warehouse.receiveGoods(ResourceType.Iron, 1), "warehouse iron");

    const coalMine = buildings.place(BuildingType.CoalMine, 20, 1, 2) as Workshop;
    const ironMine = buildings.place(BuildingType.IronMine, 15, 1, 6) as Workshop;
    const smeltery = buildings.place(BuildingType.Smeltery, 8, 1, 14) as Smeltery;
    const powderMill = buildings.place(BuildingType.PowderMill, 14, 1, 18) as PowderMill;
    const falconet = buildings.place(BuildingType.FalconetTurret, 4, 1, 18) as FalconetTurret;
    ensure(
      [coalMine, ironMine, smeltery, powderMill, falconet].every((b) => b !== null),
      "industry buildings"
    );

    const roads = new RoadGraph();
    for (const building of [warehouse, coalMine, ironMine, smeltery, powderMill, falconet]) {
      attach(roads, building);
    }
    connect(roads, grid, warehouse, coalMine);
    connect(roads, grid, coalMine, ironMine);
    connect(roads, grid, ironMine, smeltery);
    connect(roads, grid, smeltery, powderMill);
    connect(roads, grid, powderMill, falconet);

    const logistics = new LogisticsManager(buildings, roads);
    ensure(coalMine.receiveGoods(ResourceType.CrabMeat, 1), "coal mine food");
    ensure(ironMine.receiveGoods(ResourceType.CrabMeat, 1), "iron mine food");

    const events: DeliveryEvent[] = [];
    let produced = false;
    for (let tick = 0; tick < 4000 && !produced; tick++) {
      buildings.step();
      events.push(...logistics.step(100));
      const iron = smeltery.getGoodsCount(ResourceType.Iron) + buildings.getStock(ResourceType.Iron);
      const balls = powderMill.getGoodsCount(ResourceType.Cannonballs) +
        buildings.getStock(ResourceType.Cannonballs) + falconet.getAmmoCount();
      produced = iron > 0 && balls > 0 && falconet.getAmmoCount() > 0;
    }

    expect(produced).toBe(true);
    expect(events).toContainEqual(expect.objectContaining({
      building: falconet.id, resource: ResourceType.Cannonballs
    }));
    expect(events.some((e) => e.building === smeltery.id && e.resource === ResourceType.Coal)).toBe(true);
    expect(events.some((e) => e.building === smeltery.id && e.resource === ResourceType.IronOre)).toBe(true);
    expect(events.some((e) => e.building === powderMill.id && e.resource === ResourceType.Iron)).toBe(true);
  });
});
