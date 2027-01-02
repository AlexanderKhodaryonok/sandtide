import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, DeliveryEvent, HeightmapRoadGraph, LogisticsManager,
  NaturalObjectType, PlaceRejectReason, Quarry, ResourceType, SurfaceType, Warehouse
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeSpec, makeWorld, setLand } from "./worldSetup";

function quarryOnRock(depositHp = 85): Quarry {
  const fixture = makeWorld(16, 12, SurfaceType.Rock, 2);
  const deposit = fixture.objects.addFromSpec(
    makeSpec(NaturalObjectType.GraniteDeposit, 3, 3, 0, 1, 1, depositHp)
  );
  ensure(deposit > 0, "granite deposit");
  const manager = new BuildingManager(fixture.world, fixture.objects);
  const elevation = fixture.world.elevationFlat(fixture.world.flatIndex(5, 5));
  return new Quarry(1, 5, 5, elevation, manager.worldContext);
}

/** Runs a quarry on one unit of food for the given ticks; returns the granite it produced. */
function graniteAfter(resource: ResourceType, ticks: number): number {
  const quarry = quarryOnRock();
  ensure(quarry.receiveGoods(resource, 1), `quarry accepts ${ResourceType[resource]}`);
  for (let i = 0; i < ticks; i++) quarry.step();
  return quarry.getGoodsCount(ResourceType.Granite);
}

describe("economy configuration", () => {
  it("accepts any Food category resource and carries nutrition across cycles", () => {
    expect(graniteAfter(ResourceType.Fish, 90)).toBe(2);
    expect(graniteAfter(ResourceType.Bread, 90)).toBe(2);
    expect(graniteAfter(ResourceType.CrabMeat, 180)).toBe(4);
  });

  it("still speeds up a mine cycle when Rum arrives instead of Food", () => {
    const quarry = quarryOnRock();
    ensure(quarry.receiveGoods(ResourceType.Rum, 1), "quarry accepts Rum");
    for (let i = 0; i < 59; i++) quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(0);
    quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(2);
  });

  it("accepts Quarry on flat ground next to a granite deposit, but not on its cells", () => {
    const fixture = makeWorld(16, 12, SurfaceType.Grass, 2);
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    ensure(buildings.place(BuildingType.Warehouse, 2, 2) !== null, "warehouse");

    expect(buildings.canPlace(BuildingType.Quarry, 5, 2)).toBe(PlaceRejectReason.NoDeposit);
    ensure(fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 10, 4)
    ) > 0, "deposit beside the quarry");
    expect(buildings.canPlace(BuildingType.Quarry, 5, 2)).toBe(PlaceRejectReason.None);
    ensure(fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 5, 2)
    ) > 0, "deposit inside the quarry footprint");
    expect(buildings.canPlace(BuildingType.Quarry, 5, 2))
      .toBe(PlaceRejectReason.DepositInFootprint);
  });

  it("delivers concrete Food resources through category matching before Rum", () => {
    const fixture = makeWorld(20, 12, SurfaceType.Grass, 2);
    for (let z = 0; z < 12; z++) {
      for (let x = 10; x < 20; x++) setLand(fixture.world, x, z, SurfaceType.Rock, 2);
    }
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 4) as Warehouse;
    ensure(warehouse !== null, "warehouse");
    ensure(fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 11, 6, 0, 1, 1, 85)
    ) > 0, "granite deposit");
    const quarry = buildings.place(BuildingType.Quarry, 12, 4) as Quarry;
    ensure(quarry !== null, "quarry");
    ensure(warehouse.takeGoods(ResourceType.Fish, warehouse.getGoodsCount(ResourceType.Fish)), "take Fish");
    ensure(warehouse.takeGoods(ResourceType.Bread, warehouse.getGoodsCount(ResourceType.Bread)), "take Bread");

    connectRoad(fixture, roads, warehouse, quarry);
    const logistics = new LogisticsManager(buildings, roads);
    const deliveries: DeliveryEvent[] = [];
    for (let i = 0; i < 600 && deliveries.length === 0; i++) {
      buildings.step();
      deliveries.push(...logistics.step(100));
    }
    expect(deliveries[0]).toMatchObject({ building: quarry.id, resource: ResourceType.CrabMeat });
  });
});
