import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, HeightmapRoadGraph, PlaceRejectReason, SurfaceType
} from "../src";
import { ensure } from "./testSetup";
import { makeWorld } from "./worldSetup";

describe("building entity state and masks", () => {
  it("keeps hit points on the building and releases its footprint on removal", () => {
    const fixture = makeWorld(14, 12, SurfaceType.Grass, 2);
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    ensure(buildings.place(BuildingType.Warehouse, 2, 2) !== null, "warehouse");
    const hall = buildings.place(BuildingType.TownHall, 7, 2);
    ensure(hall !== null, "town hall");
    expect(hall.maxHp).toBeGreaterThan(0);

    expect(hall.takeDamage(50)).toBe(50);
    expect([hall.hp, hall.isAlive]).toEqual([hall.maxHp - 50, true]);
    expect(hall.footprint.every((flat) => fixture.world.buildingId[flat] === hall.id))
      .toBe(true);

    buildings.remove(hall.id);
    expect(hall.footprint.every((flat) => fixture.world.buildingId[flat] === -1)).toBe(true);
    expect(buildings.canPlace(BuildingType.TownHall, 7, 2)).toBe(PlaceRejectReason.None);
  });
});
