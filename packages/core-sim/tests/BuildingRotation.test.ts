import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, BuildingManager, BuildingRotation, BuildingType,
  FishermanHut, RoadGraph, VoxelGrid, computeBuildingAccess,
  getBuildingDef
} from "../src";
import { ensure } from "./testSetup";

describe("building rotation", () => {
  it("turns the entrance around the footprint centre", () => {
    const def = getBuildingDef(BuildingType.FishermanHut);
    expect(computeBuildingAccess(def, 8, 8, BuildingRotation.QuarterTurn).door)
      .toEqual({ x: 96, z: 85 });
    expect(computeBuildingAccess(def, 8, 8, BuildingRotation.ThreeQuarterTurns).lantern)
      .toEqual({ x: 66, z: 85 });
  });

  it("lets a fishing hut put its entrance on the dry side of a shore", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 24; z++) {
      for (let x = 0; x < 24; x++) grid.setBlock(x, 0, z, BlockType.DrySand);
    }
    // Open water right south of the hut spot.
    for (const x of [8, 9]) {
      grid.setBlock(x, 0, 10, BlockType.Air);
      grid.seaMask[grid.getFlatIndex(x, 10)] = 1;
    }
    const buildings = new BuildingManager(grid);
    ensure(buildings.place(BuildingType.Warehouse, 2, 1, 2) !== null, "warehouse");

    expect(buildings.canPlace(
      BuildingType.FishermanHut, 8, 1, 8, undefined, BuildingRotation.None
    )).toBe(BuildRejectReason.AccessBlocked);
    expect(buildings.canPlace(
      BuildingType.FishermanHut, 8, 1, 8, undefined, BuildingRotation.HalfTurn
    )).toBe(BuildRejectReason.None);

    const hut = buildings.place(
      BuildingType.FishermanHut, 8, 1, 8, BuildingRotation.HalfTurn
    ) as FishermanHut;
    ensure(hut !== null, "fishing hut");
    expect(hut.getDoorPoint()).toEqual({ x: 85, z: 74 });
    const roads = new RoadGraph();
    expect(roads.attachBuilding(hut.id, hut.getDoorPoint(), hut.getLanternPoint()).lantern)
      .toEqual(hut.getLanternPoint());
  });
});
