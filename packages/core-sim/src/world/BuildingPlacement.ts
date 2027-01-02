import { getBuildingDef } from "../economy/buildings/BuildingDef";
import { getAccessCells } from "../economy/buildings/BuildingAccess";
import { BuildingDef, BuildingRotation, BuildingType } from "../economy/buildings/BuildingTypes";
import { findHeightmapBoardwalk } from "./BoardwalkPlacement";
import { findHeightmapFarmFieldSites } from "./FarmFields";
import { forEachRectCell, footprintCells } from "./FootprintMath";
import { NaturalObjectManager } from "./NaturalObjectManager";
import {
  BuildingPlacementResult, FarmFieldPlan, PlaceRejectReason
} from "./PlacementTypes";
import { isAccessCellClear, terrainOfSurface } from "./WorldRules";
import { NaturalObjectType } from "../terrain/TerrainSpecs";
import { NO_ENTITY, WorldState } from "./WorldState";

type BuildingRef = BuildingDef | BuildingType;

function resolveDef(ref: BuildingRef): BuildingDef {
  return typeof ref === "number" ? getBuildingDef(ref) : ref;
}

function hasWaterNear(
  world: WorldState, x: number, z: number, size: number, radius: number
): boolean {
  let found = false;
  forEachRectCell(
    world.width, world.depth, x, z, size, size, radius,
    (cx, cz) => {
      if (found) return;
      if (world.isSeaFlat(world.flatIndex(cx, cz))) found = true;
    }
  );
  return found;
}

function waterReason(
  world: WorldState, objects: NaturalObjectManager,
  def: BuildingDef, x: number, z: number, rotation: BuildingRotation
): BuildingPlacementResult {
  const cells = footprintCells(world.width, world.depth, x, z, def.size, def.size);
  for (let i = 0; i < cells.length; i++) {
    if (!world.isSeaFlat(cells[i])) return { reason: PlaceRejectReason.NotInWater, plan: null };
  }
  for (let i = 0; i < cells.length; i++) {
    const flat = cells[i];
    if (world.buildingId[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.BuildingOccupied, plan: null };
    if (world.fieldMask[flat] !== 0) return { reason: PlaceRejectReason.FieldOccupied, plan: null };
    if (world.roadMask[flat] !== 0) return { reason: PlaceRejectReason.RoadOccupied, plan: null };
    if (world.accessOwner[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.AccessOccupied, plan: null };
    if (world.boardwalkOwner[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.AccessOccupied, plan: null };
    if (world.objectId[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.ObjectInFootprint, plan: null };
  }
  const boardwalk = findHeightmapBoardwalk(world, objects, def, x, z, rotation);
  if (boardwalk === null) return { reason: PlaceRejectReason.NotNearShore, plan: null };
  return {
    reason: PlaceRejectReason.None,
    plan: {
      def, x, z, rotation,
      elevation: world.elevationFlat(cells[0]),
      cells: Int32Array.from(cells),
      boardwalk, fields: []
    }
  };
}

function landReason(
  world: WorldState, objects: NaturalObjectManager,
  def: BuildingDef, x: number, z: number, rotation: BuildingRotation
): BuildingPlacementResult {
  const cellList = footprintCells(world.width, world.depth, x, z, def.size, def.size);
  const cells = Int32Array.from(cellList);
  for (let i = 0; i < cells.length; i++) {
    if (!world.isLandFlat(cells[i])) return { reason: PlaceRejectReason.NotOnLand, plan: null };
  }
  const elevation = world.elevationFlat(cells[0]);
  for (let i = 1; i < cells.length; i++) {
    if (world.elevationFlat(cells[i]) !== elevation) {
      return { reason: PlaceRejectReason.UnevenGround, plan: null };
    }
  }
  for (let i = 0; i < cells.length; i++) {
    if (!def.allowsTerrain(terrainOfSurface(world.surfaceFlat(cells[i])))) {
      return { reason: PlaceRejectReason.TerrainNotAllowed, plan: null };
    }
  }
  for (let i = 0; i < cells.length; i++) {
    const flat = cells[i];
    if (world.buildingId[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.BuildingOccupied, plan: null };
    if (world.fieldMask[flat] !== 0) return { reason: PlaceRejectReason.FieldOccupied, plan: null };
    if (world.roadMask[flat] !== 0) return { reason: PlaceRejectReason.RoadOccupied, plan: null };
    if (world.accessOwner[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.AccessOccupied, plan: null };
    if (world.boardwalkOwner[flat] !== NO_ENTITY) return { reason: PlaceRejectReason.AccessOccupied, plan: null };
  }

  const requiredType = def.requiresDeposit === NaturalObjectType.None
    ? null : def.requiresDeposit;
  if (requiredType !== null) {
    const inFootprint = objects.objectsInFootprint(
      x, z, def.size, def.size,
      (object) => object.type === requiredType
    );
    if (inFootprint.length > 0) return { reason: PlaceRejectReason.DepositInFootprint, plan: null };
  }
  if (objects.objectsInFootprint(x, z, def.size, def.size).length > 0) {
    return { reason: PlaceRejectReason.ObjectInFootprint, plan: null };
  }
  if (
    def.requiresShoreDistanceMax >= 0 &&
    !hasWaterNear(world, x, z, def.size, def.requiresShoreDistanceMax)
  ) {
    return { reason: PlaceRejectReason.NotNearShore, plan: null };
  }
  if (requiredType !== null) {
    const deposit = objects.findNearestForFootprint(
      x, z, def.size, def.size, def.workRadius,
      (object) => object.type === requiredType && object.hp > 0
    );
    if (deposit === null) return { reason: PlaceRejectReason.NoDeposit, plan: null };
  }

  const access = getAccessCells(def, x, z, rotation);
  for (let i = 0; i < access.length; i++) {
    const x2 = access[i].x;
    const z2 = access[i].z;
    if (!world.inBounds(x2, z2)) return { reason: PlaceRejectReason.AccessBlocked, plan: null };
    if (!isAccessCellClear(world, objects, world.flatIndex(x2, z2), elevation)) {
      return { reason: PlaceRejectReason.AccessBlocked, plan: null };
    }
  }

  let fields: FarmFieldPlan[] = [];
  if (def.fieldCount > 0) {
    const sites = findHeightmapFarmFieldSites(world, objects, def, x, z, elevation, rotation);
    if (sites === null) return { reason: PlaceRejectReason.NotEnoughFieldSpace, plan: null };
    fields = sites;
  }
  return {
    reason: PlaceRejectReason.None,
    plan: { def, x, z, elevation, rotation, cells, boardwalk: null, fields }
  };
}

/** Checks all heightmap placement rules without mutating terrain or masks. */
export function evaluateBuildingPlacement(
  world: WorldState, objects: NaturalObjectManager,
  ref: BuildingRef, x: number, z: number,
  rotation: BuildingRotation = BuildingRotation.None
): BuildingPlacementResult {
  const def = resolveDef(ref);
  if (!def.buildable) return { reason: PlaceRejectReason.NotBuildable, plan: null };
  if (
    x < 0 || z < 0 ||
    x + def.size > world.width || z + def.size > world.depth
  ) {
    return { reason: PlaceRejectReason.OutOfBounds, plan: null };
  }
  return def.waterFootprint
    ? waterReason(world, objects, def, x, z, rotation)
    : landReason(world, objects, def, x, z, rotation);
}

export function canPlaceBuilding(
  world: WorldState, objects: NaturalObjectManager,
  ref: BuildingRef, x: number, z: number,
  rotation: BuildingRotation = BuildingRotation.None
): PlaceRejectReason {
  return evaluateBuildingPlacement(world, objects, ref, x, z, rotation).reason;
}
