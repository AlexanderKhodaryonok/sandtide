import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, DeliveryEvent, FalconetTurret,
  HeightmapRoadGraph, LogisticsManager, NaturalObjectType, PowderMill, ResourceType,
  Smeltery, SurfaceType, Warehouse, Workshop
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeSpec, makeWorld, setLand } from "./worldSetup";

describe("heavy industry chain", () => {
  it("chains IronOre and Coal into Iron, then Iron and Coal into Falconet ammo", () => {
    const fixture = makeWorld(30, 24, SurfaceType.Grass, 2);
    for (let z = 1; z <= 12; z++) {
      for (let x = 14; x <= 25; x++) {
        setLand(fixture.world, x, z, SurfaceType.Rock, 2);
      }
    }
    ensure(fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.OreVein, 14, 5, 0, 1, 1, 80)
    ) > 0, "ore vein");

    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 2) as Warehouse;
    ensure(warehouse !== null, "warehouse");
    warehouse.takeGoods(ResourceType.Cannonballs, warehouse.getGoodsCount(ResourceType.Cannonballs));
    warehouse.takeGoods(ResourceType.Rum, warehouse.getGoodsCount(ResourceType.Rum));
    warehouse.takeGoods(ResourceType.Bread, warehouse.getGoodsCount(ResourceType.Bread));
    ensure(warehouse.receiveGoods(ResourceType.Planks, 40), "warehouse planks");
    ensure(warehouse.receiveGoods(ResourceType.Granite, 8), "warehouse granite");
    ensure(warehouse.receiveGoods(ResourceType.Iron, 1), "warehouse iron");

    const coalMine = buildings.place(BuildingType.CoalMine, 20, 2) as Workshop;
    const ironMine = buildings.place(BuildingType.IronMine, 15, 6) as Workshop;
    const smeltery = buildings.place(BuildingType.Smeltery, 8, 14) as Smeltery;
    const powderMill = buildings.place(BuildingType.PowderMill, 14, 18) as PowderMill;
    const falconet = buildings.place(BuildingType.FalconetTurret, 4, 18) as FalconetTurret;
    ensure(
      [coalMine, ironMine, smeltery, powderMill, falconet].every((b) => b !== null),
      "industry buildings"
    );

    connectRoad(fixture, roads, warehouse, coalMine);
    connectRoad(fixture, roads, coalMine, ironMine);
    connectRoad(fixture, roads, ironMine, smeltery);
    connectRoad(fixture, roads, smeltery, powderMill);
    connectRoad(fixture, roads, powderMill, falconet);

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
