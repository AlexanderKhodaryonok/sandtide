import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, CaneFarm, HeightmapRoadGraph, IronMine, NaturalObject,
  NaturalObjectType, Quarry, ResourceType, SurfaceType, WheatFarm, Workshop
} from "../src";
import { ensure } from "./testSetup";
import { makeSpec, makeWorld, type WorldFixture } from "./worldSetup";

function flatGrass(width: number, depth: number): WorldFixture {
  return makeWorld(width, depth, SurfaceType.Grass, 2);
}

function findGrowingCell(farm: CaneFarm | WheatFarm): number {
  for (const field of farm.fields) {
    for (let i = 0; i < field.cells.length; i++) {
      const flat = field.cells[i];
      if (farm.getCropGrowth(flat) > 0) return flat;
    }
  }
  return -1;
}

function findTree(fixture: WorldFixture): NaturalObject | null {
  const trees = fixture.objects.all().filter(
    (object) => object.type === NaturalObjectType.ForestTree ||
      object.type === NaturalObjectType.PalmTree
  );
  return trees.length > 0 ? trees[0] : null;
}

describe("basic resource cycle", () => {
  it("grows a forester sapling to a mature tree and lets a woodcutter fell it for Logs", () => {
    const fixture = flatGrass(20, 12);
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1) !== null, "warehouse");
    ensure(buildings.place(BuildingType.ForesterHut, 9, 3) !== null, "forester hut");
    const woodcutter = buildings.place(BuildingType.WoodcutterHut, 11, 3);
    ensure(woodcutter !== null, "woodcutter hut");

    for (let i = 0; i < 100; i++) buildings.step();
    const sapling = findTree(fixture);
    ensure(sapling !== null, "forester planted a sapling");
    expect(sapling.growth).toBe(20);

    for (let i = 0; i < 200; i++) buildings.step();
    expect(fixture.objects.get(sapling.id)?.growth).toBe(100);
    for (let i = 0; i < 20; i++) buildings.step();
    expect(fixture.objects.get(sapling.id)).toBeNull();
    expect(woodcutter.getGoodsCount(ResourceType.Logs)).toBe(1);
  });

  it("plants, grows and harvests sugar cane with the farm planter", () => {
    const fixture = flatGrass(18, 14);
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    buildings.place(BuildingType.Warehouse, 1, 1);
    const farm = buildings.place(BuildingType.CaneFarm, 7, 4) as CaneFarm;
    ensure(farm !== null, "cane farm");
    expect({
      fields: farm.fields.map((field) => [field.radius, field.cells.length]),
      reserved: farm.fields.every((field) =>
        Array.from(field.cells).every((flat) => fixture.world.fieldMask[flat] === 1)
      )
    }).toEqual({ fields: [[2, 13], [2, 13], [2, 13]], reserved: true });

    let crop = -1;
    for (let i = 0; i < 120 && crop < 0; i++) {
      buildings.step();
      crop = findGrowingCell(farm);
    }
    if (crop < 0) throw new Error("Planter did not plant any cane bed");
    expect(farm.getCropGrowth(crop)).toBe(10);

    for (let i = 0; i < 200; i++) buildings.step();
    expect(farm.getCropGrowth(crop)).toBe(100);
    for (let i = 0; i < 80 && farm.getGoodsCount(ResourceType.SugarCane) === 0; i++) {
      buildings.step();
    }
    expect({
      sugar: farm.getGoodsCount(ResourceType.SugarCane),
      bedRestarted: farm.getCropGrowth(crop) < 100
    }).toEqual({ sugar: 2, bedRestarted: true });

    buildings.remove(farm.id);
    expect({
      crops: farm.plantedBedCount === 0,
      mask: farm.fields.every((field) =>
        Array.from(field.cells).every((flat) => fixture.world.fieldMask[flat] === 0)
      )
    }).toEqual({ crops: true, mask: true });
  });

  it("grows wheat on reserved fields, harvests Grain and clears the fields on removal", () => {
    const fixture = flatGrass(18, 14);
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    buildings.place(BuildingType.Warehouse, 1, 1);
    const farm = buildings.place(BuildingType.WheatFarm, 7, 4) as WheatFarm;
    ensure(farm !== null, "wheat farm");
    expect(farm.fields.every((field) =>
      Array.from(field.cells).every((flat) => fixture.world.fieldMask[flat] === 1)
    )).toBe(true);

    let crop = -1;
    for (let i = 0; i < 120 && crop < 0; i++) {
      buildings.step();
      crop = findGrowingCell(farm);
    }
    expect(crop).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 200; i++) buildings.step();
    for (let i = 0; i < 160 && farm.getGoodsCount(ResourceType.Grain) === 0; i++) {
      buildings.step();
    }
    expect(farm.getGoodsCount(ResourceType.Grain)).toBe(2);

    buildings.remove(farm.id);
    expect(farm.fields.every((field) =>
      Array.from(field.cells).every((flat) =>
        fixture.world.fieldMask[flat] === 0 && farm.getCropGrowth(flat) === 0
      )
    )).toBe(true);
  });

  it("mills Grain into Flour at the Windmill through the standard workshop cycle", () => {
    const fixture = flatGrass(16, 14);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, undefined, true);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1) !== null, "warehouse");
    const mill = buildings.place(BuildingType.Windmill, 7, 4) as Workshop | null;
    ensure(mill !== null, "windmill");
    ensure(mill.receiveGoods(ResourceType.Grain, 1), "windmill grain");
    for (let i = 0; i < 60; i++) mill.step();
    expect(mill.getGoodsCount(ResourceType.Flour)).toBe(1);
  });

  it("feeds a quarry with Food-nutrition cycles and depletes a granite deposit", () => {
    const fixture = makeWorld(16, 12, SurfaceType.Rock, 2);
    const depositId = fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 4, 4, 0, 1, 1, 25)
    );
    ensure(depositId > 0, "granite deposit");
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1) !== null, "warehouse");
    const quarry = buildings.place(BuildingType.Quarry, 6, 1) as Quarry | null;
    ensure(quarry !== null, "quarry");

    ensure(quarry.receiveGoods(ResourceType.Fish, 1), "quarry fish");
    for (let i = 0; i < 90; i++) quarry.step();
    expect(fixture.objects.get(depositId)?.hp).toBe(15);
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(2);

    ensure(quarry.receiveGoods(ResourceType.CrabMeat, 1), "quarry crab meat");
    for (let i = 0; i < 180; i++) quarry.step();
    expect(quarry.getGoodsCount(ResourceType.Granite)).toBe(6);
    expect(fixture.objects.get(depositId)).toBeNull();
  });

  it("mines iron ore from an ore vein and depletes it", () => {
    const fixture = makeWorld(16, 12, SurfaceType.Rock, 2);
    const depositId = fixture.objects.addFromSpec(
      makeSpec(NaturalObjectType.OreVein, 4, 4, 0, 1, 1, 25)
    );
    ensure(depositId > 0, "ore vein");
    const buildings = new BuildingManager(fixture.world, fixture.objects);
    ensure(buildings.place(BuildingType.Warehouse, 1, 1) !== null, "warehouse");
    const mine = buildings.place(BuildingType.IronMine, 6, 1) as IronMine | null;
    ensure(mine !== null, "iron mine");

    ensure(mine.receiveGoods(ResourceType.Fish, 1), "mine fish");
    for (let i = 0; i < 90; i++) mine.step();
    expect(mine.getGoodsCount(ResourceType.IronOre)).toBe(2);

    ensure(mine.receiveGoods(ResourceType.CrabMeat, 1), "mine crab meat");
    for (let i = 0; i < 180; i++) mine.step();
    expect(fixture.objects.get(depositId)).toBeNull();
    expect(mine.getGoodsCount(ResourceType.IronOre)).toBe(6);
  });
});
