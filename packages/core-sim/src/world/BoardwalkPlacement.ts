import { accessDirection, BoardwalkPlan, BoardwalkCell } from "../economy/buildings/Boardwalk";
import { getAccessCells } from "../economy/buildings/BuildingAccess";
import { BuildingDef, BuildingRotation } from "../economy/buildings/BuildingTypes";
import { NaturalObjectManager } from "./NaturalObjectManager";
import { terrainOfSurface, isTreeNaturalType } from "./WorldRules";
import { NO_ENTITY, WorldState } from "./WorldState";

function landingAllowed(
  world: WorldState, objects: NaturalObjectManager, def: BuildingDef, flat: number
): boolean {
  if (world.buildingId[flat] !== NO_ENTITY) return false;
  if (world.fieldMask[flat] !== 0) return false;
  if (world.roadMask[flat] !== 0) return false;
  if (world.accessOwner[flat] !== NO_ENTITY) return false;
  if (world.boardwalkOwner[flat] !== NO_ENTITY) return false;
  const surface = terrainOfSurface(world.surfaceFlat(flat));
  if (!def.allowsTerrain(surface)) return false;
  const owner = world.objectId[flat];
  if (owner === NO_ENTITY) return true;
  const object = objects.get(owner);
  return object !== null && isTreeNaturalType(object.type);
}

/**
 * Straight boardwalk from a water-footprint building's access side to the first
 * land cell. It contains at least one water cell and ends on the landing cell.
 */
export function findHeightmapBoardwalk(
  world: WorldState, objects: NaturalObjectManager,
  def: BuildingDef, x: number, z: number, rotation: BuildingRotation
): BoardwalkPlan | null {
  if (!def.waterFootprint || def.boardwalkMaxLength < 2) return null;
  const dir = accessDirection(rotation);
  const accessCells = getAccessCells(def, x, z, rotation);
  if (accessCells.length === 0) return null;
  const startX = accessCells[0].x;
  const startZ = accessCells[0].z;
  const cells: BoardwalkCell[] = [];

  for (let k = 1; k <= def.boardwalkMaxLength; k++) {
    const cx = startX + dir.x * (k - 1);
    const cz = startZ + dir.z * (k - 1);
    if (!world.inBounds(cx, cz)) return null;
    const flat = world.flatIndex(cx, cz);
    if (world.isSeaFlat(flat)) {
      if (world.buildingId[flat] !== NO_ENTITY) return null;
      if (world.fieldMask[flat] !== 0) return null;
      if (world.roadMask[flat] !== 0) return null;
      if (world.accessOwner[flat] !== NO_ENTITY) return null;
      if (world.boardwalkOwner[flat] !== NO_ENTITY) return null;
      if (world.objectId[flat] !== NO_ENTITY) return null;
      cells.push({ x: cx, z: cz });
      continue;
    }
    if (k < 2) return null;
    if (!landingAllowed(world, objects, def, flat)) return null;
    cells.push({ x: cx, z: cz });
    return {
      length: k,
      landingX: cx,
      landingZ: cz,
      dirX: dir.x,
      dirZ: dir.z,
      cells
    };
  }
  return null;
}
