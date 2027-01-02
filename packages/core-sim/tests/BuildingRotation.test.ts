import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingRotation, BuildingType, FishermanHut, HeightmapRoadGraph,
  PlaceRejectReason, SurfaceType, computeBuildingAccess, getBuildingDef
} from "../src";
import { ensure } from "./testSetup";
import { makeWorld, setSea } from "./worldSetup";

describe("building rotation", () => {
  it("turns the entrance around the footprint centre", () => {
    const def = getBuildingDef(BuildingType.FishermanHut);
    expect(computeBuildingAccess(def, 8, 8, BuildingRotation.QuarterTurn).door)
      .toEqual({ x: 96, z: 85 });
    expect(computeBuildingAccess(def, 8, 8, BuildingRotation.ThreeQuarterTurns).lantern)
      .toEqual({ x: 66, z: 85 });
  });

  it("lets a fishing hut put its entrance on the dry side of a shore", () => {
    const fixture = makeWorld(24, 24, SurfaceType.DrySand, 1);
    // Open water right south of the hut spot.
    for (const x of [8, 9]) setSea(fixture.world, x, 10);
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    ensure(buildings.place(BuildingType.Warehouse, 2, 2) !== null, "warehouse");

    expect(buildings.canPlace(
      BuildingType.FishermanHut, 8, 8, undefined, BuildingRotation.None
    )).toBe(PlaceRejectReason.AccessBlocked);
    expect(buildings.canPlace(
      BuildingType.FishermanHut, 8, 8, undefined, BuildingRotation.HalfTurn
    )).toBe(PlaceRejectReason.None);

    const hut = buildings.place(
      BuildingType.FishermanHut, 8, 8, BuildingRotation.HalfTurn
    ) as FishermanHut;
    ensure(hut !== null, "fishing hut");
    expect(hut.getDoorPoint()).toEqual({ x: 85, z: 74 });
    const access = roads.getAccess(hut.id);
    ensure(access !== null, "hut access attached");
    expect(access.doorFlat).toBe(fixture.world.flatIndex(
      Math.round(hut.getDoorPoint().x / 10), Math.round(hut.getDoorPoint().z / 10)
    ));
  });
});
