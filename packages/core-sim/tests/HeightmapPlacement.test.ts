import { describe, expect, it } from "vitest";
import {
  BuildingRotation, BuildingType, NaturalObjectType, PlaceRejectReason,
  SurfaceType, canPlaceBuilding, evaluateBuildingPlacement, getAccessCells,
  getBuildingDef, releaseHeightmapFarmFields, reserveHeightmapFarmFields
} from "../src";
import { fillSea, makeSpec, makeWorld, setLand, setSea } from "./worldSetup";
import { ensure } from "./testSetup";

function pierWorld() {
  const fixture = makeWorld(12, 10);
  fillSea(fixture);
  for (let z = 6; z < fixture.world.depth; z++) {
    for (let x = 0; x < fixture.world.width; x++) {
      setLand(fixture.world, x, z, SurfaceType.DrySand, 1);
    }
  }
  return fixture;
}

describe("heightmap building placement", () => {
  it("requires flat land with an allowed surface", () => {
    const { world, objects } = makeWorld(8, 8);
    expect(evaluateBuildingPlacement(world, objects, BuildingType.Warehouse, 2, 2).reason)
      .toBe(PlaceRejectReason.None);

    world.grid.elevation[world.flatIndex(3, 3)] = 3;
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.UnevenGround);
    world.grid.elevation[world.flatIndex(3, 3)] = 2;
    setSea(world, 2, 2);
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.NotOnLand);
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, -1, 2))
      .toBe(PlaceRejectReason.OutOfBounds);

    const dry = makeWorld(8, 8, SurfaceType.DrySand, 1);
    expect(canPlaceBuilding(dry.world, dry.objects, BuildingType.CaneFarm, 2, 2))
      .toBe(PlaceRejectReason.TerrainNotAllowed);
  });

  it("never changes the relief during placement checks", () => {
    const { world, objects } = makeWorld(10, 10);
    const elevation = Array.from(world.grid.elevation);
    const surface = Array.from(world.grid.surface);
    const sea = Array.from(world.grid.seaMask);
    const result = evaluateBuildingPlacement(
      world, objects, BuildingType.Warehouse, 2, 2, BuildingRotation.None
    );
    ensure(result.plan !== null, "warehouse plan exists");
    ensure(world.reserveBuildingCells(1, result.plan.cells), "warehouse footprint reserved");
    expect(Array.from(world.grid.elevation)).toEqual(elevation);
    expect(Array.from(world.grid.surface)).toEqual(surface);
    expect(Array.from(world.grid.seaMask)).toEqual(sea);
  });

  it("reserves and releases building cells atomically per owner", () => {
    const { world } = makeWorld(8, 8);
    const cells = [world.flatIndex(2, 2), world.flatIndex(3, 2)];
    expect(world.reserveBuildingCells(4, cells)).toBe(true);
    expect(world.reserveBuildingCells(5, cells)).toBe(false);
    expect(world.releaseBuildingCells(5, cells)).toBe(false);
    expect(cells.map((flat) => world.buildingId[flat])).toEqual([4, 4]);
    expect(
      world.releaseBuildingCells(4, cells) &&
      cells.every((flat) => world.buildingId[flat] === -1)
    ).toBe(true);
  });

  it("reports occupied building, field, road and object footprints", () => {
    const { world, objects } = makeWorld(8, 8);
    const warehouse = evaluateBuildingPlacement(world, objects, BuildingType.Warehouse, 2, 2);
    ensure(warehouse.plan !== null, "warehouse plan exists");
    const footprint = Array.from(warehouse.plan.cells);

    ensure(world.reserveFieldCells(3, [footprint[4]]), "field cell reserved");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.FieldOccupied);
    ensure(world.releaseFieldCells(3, [footprint[4]]), "field cell released");

    ensure(world.reserveRoadCells([footprint[0]]), "road cell reserved");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.RoadOccupied);
    ensure(world.releaseRoadCells([footprint[0]]), "road cell released");

    const objectId = objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, 3, 3)
    );
    ensure(objectId > 0, "boulder added");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.ObjectInFootprint);
    ensure(objects.remove(objectId), "boulder removed");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.None);
  });

  it("enforces shore distance and deposit proximity", () => {
    const shore = makeWorld(12, 12, SurfaceType.DrySand, 1);
    expect(canPlaceBuilding(shore.world, shore.objects, BuildingType.FishermanHut, 5, 5))
      .toBe(PlaceRejectReason.NotNearShore);
    setSea(shore.world, 8, 5);
    expect(canPlaceBuilding(shore.world, shore.objects, BuildingType.FishermanHut, 5, 5))
      .toBe(PlaceRejectReason.None);

    const mine = makeWorld(12, 12);
    expect(canPlaceBuilding(mine.world, mine.objects, BuildingType.Quarry, 4, 4))
      .toBe(PlaceRejectReason.NoDeposit);
    const near = mine.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 9, 5)
    );
    ensure(near > 0, "granite deposit added");
    expect(canPlaceBuilding(mine.world, mine.objects, BuildingType.Quarry, 4, 4))
      .toBe(PlaceRejectReason.None);
    ensure(mine.objects.addFromSpec(
      makeSpec(NaturalObjectType.GraniteDeposit, 5, 5)
    ) > 0, "deposit inside footprint added");
    expect(canPlaceBuilding(mine.world, mine.objects, BuildingType.Quarry, 4, 4))
      .toBe(PlaceRejectReason.DepositInFootprint);
  });

  it("blocks placement when the access spur is obstructed", () => {
    const { world, objects } = makeWorld(10, 10);
    const def = getBuildingDef(BuildingType.Warehouse);
    const accessCells = getAccessCells(def, 2, 2, BuildingRotation.None);
    ensure(accessCells.length > 0, "warehouse access cells");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.None);
    const blocker = objects.addFromSpec(
      makeSpec(NaturalObjectType.Boulder, accessCells[0].x, accessCells[0].z)
    );
    ensure(blocker > 0, "boulder blocks access");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.AccessBlocked);
    ensure(objects.remove(blocker), "boulder removed");
    expect(canPlaceBuilding(world, objects, BuildingType.Warehouse, 2, 2))
      .toBe(PlaceRejectReason.None);
  });

  it("places the trading pier over sea with a boardwalk to the shore", () => {
    const { world, objects } = pierWorld();
    const result = evaluateBuildingPlacement(
      world, objects, BuildingType.TradingPier, 2, 2, BuildingRotation.None
    );
    expect(result.reason).toBe(PlaceRejectReason.None);
    ensure(result.plan !== null && result.plan.boardwalk !== null, "pier plan");
    const boardwalk = result.plan.boardwalk;
    expect(boardwalk.length).toBe(2);
    expect([boardwalk.landingX, boardwalk.landingZ, boardwalk.cells.length])
      .toEqual([3, 6, 2]);
    expect(boardwalk.cells.map((cell) => world.flatIndex(cell.x, cell.z)))
      .toEqual([world.flatIndex(3, 5), world.flatIndex(3, 6)]);

    const rotated = makeWorld(10, 10);
    fillSea(rotated);
    for (let z = 0; z < rotated.world.depth; z++) {
      for (let x = 6; x < rotated.world.width; x++) {
        setLand(rotated.world, x, z, SurfaceType.DrySand, 1);
      }
    }
    const east = evaluateBuildingPlacement(
      rotated.world, rotated.objects, BuildingType.TradingPier,
      2, 2, BuildingRotation.QuarterTurn
    );
    ensure(east.plan !== null && east.plan.boardwalk !== null, "rotated pier plan");
    expect([east.reason, east.plan.boardwalk.dirX, east.plan.boardwalk.dirZ])
      .toEqual([PlaceRejectReason.None, 1, 0]);
  });

  it("rejects the trading pier without open sea and a shore landing", () => {
    const inland = pierWorld();
    setLand(inland.world, 2, 2, SurfaceType.DrySand, 1);
    expect(canPlaceBuilding(inland.world, inland.objects, BuildingType.TradingPier, 2, 2))
      .toBe(PlaceRejectReason.NotInWater);

    const shoreAtStart = pierWorld();
    setLand(shoreAtStart.world, 3, 5, SurfaceType.DrySand, 1);
    expect(canPlaceBuilding(
      shoreAtStart.world, shoreAtStart.objects, BuildingType.TradingPier, 2, 2
    )).toBe(PlaceRejectReason.NotNearShore);

    const tooFar = makeWorld(12, 14);
    fillSea(tooFar);
    for (let z = 11; z < tooFar.world.depth; z++) {
      for (let x = 0; x < tooFar.world.width; x++) {
        setLand(tooFar.world, x, z, SurfaceType.DrySand, 1);
      }
    }
    expect(canPlaceBuilding(tooFar.world, tooFar.objects, BuildingType.TradingPier, 2, 2))
      .toBe(PlaceRejectReason.NotNearShore);

    const blocked = pierWorld();
    blocked.world.buildingId[blocked.world.flatIndex(3, 6)] = 5;
    expect(canPlaceBuilding(blocked.world, blocked.objects, BuildingType.TradingPier, 2, 2))
      .toBe(PlaceRejectReason.NotNearShore);
  });

  it("finds three non-overlapping farm fields on flat grass", () => {
    const { world, objects } = makeWorld(16, 16);
    const result = evaluateBuildingPlacement(
      world, objects, BuildingType.CaneFarm, 6, 6, BuildingRotation.None
    );
    expect(result.reason).toBe(PlaceRejectReason.None);
    ensure(result.plan !== null, "farm plan exists");
    const fields = result.plan.fields;
    expect(fields.length).toBe(3);
    const cells = fields.flatMap((field) => Array.from(field.cells));
    expect(new Set(cells).size).toBe(cells.length);
    expect(cells.every((flat) =>
      world.surfaceFlat(flat) === SurfaceType.Grass &&
      world.elevationFlat(flat) === 2 &&
      world.fieldMask[flat] === 0
    )).toBe(true);

    const tiny = makeWorld(5, 5);
    expect(canPlaceBuilding(tiny.world, tiny.objects, BuildingType.CaneFarm, 1, 1))
      .toBe(PlaceRejectReason.NotEnoughFieldSpace);
  });

  it("reserves and releases farm field cells only for their owner", () => {
    const { world, objects } = makeWorld(16, 16);
    const result = evaluateBuildingPlacement(
      world, objects, BuildingType.CaneFarm, 6, 6, BuildingRotation.None
    );
    ensure(result.plan !== null, "farm plan exists");
    const fields = result.plan.fields;
    const cells = fields.flatMap((field) => Array.from(field.cells));
    expect(reserveHeightmapFarmFields(world, 42, fields)).toBe(true);
    expect(cells.every((flat) =>
      world.fieldMask[flat] === 1 && world.fieldOwner[flat] === 42
    )).toBe(true);
    expect(reserveHeightmapFarmFields(world, 43, fields)).toBe(false);
    expect(releaseHeightmapFarmFields(world, 43, fields)).toBe(false);
    expect(
      releaseHeightmapFarmFields(world, 42, fields) &&
      cells.every((flat) => world.fieldMask[flat] === 0 && world.fieldOwner[flat] === -1)
    ).toBe(true);
  });
});
