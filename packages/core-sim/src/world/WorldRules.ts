import pathfindingConfig from "../../../shared-data/pathfinding.json";
import terrainConfig from "../../../shared-data/terrain.json";
import { PropType } from "../grid/PropType";
import { SurfaceType } from "../terrain/HeightmapGrid";
import { NaturalObjectType } from "../terrain/TerrainSpecs";
import { TerrainType } from "../economy/buildings/Terrain";
import { NO_ENTITY, WorldState } from "./WorldState";
import type { NaturalObjectManager } from "./NaturalObjectManager";

export const MAX_WALKABLE_STEP = terrainConfig.heightmap.maxWalkableStep;
export const WALK_STEP_COST = pathfindingConfig.walkStepCost;
export const CLIMB_STEP_COST = pathfindingConfig.climbStepCost;
export const MIN_STEP_COST = Math.min(WALK_STEP_COST, CLIMB_STEP_COST);

/** Step cost depends only on whether the two cells share an elevation tier. */
export function gridStepCost(fromElevation: number, toElevation: number): number {
  return fromElevation === toElevation ? WALK_STEP_COST : CLIMB_STEP_COST;
}

export function terrainOfSurface(surface: SurfaceType): TerrainType | null {
  if (surface === SurfaceType.WetSand || surface === SurfaceType.DrySand) {
    return TerrainType.Beach;
  }
  if (surface === SurfaceType.Grass) return TerrainType.Grove;
  if (surface === SurfaceType.Rock) return TerrainType.Rock;
  return null;
}

export function isTreeNaturalType(type: NaturalObjectType): boolean {
  return type === NaturalObjectType.PalmTree || type === NaturalObjectType.ForestTree;
}

export function blocksMovementType(type: NaturalObjectType): boolean {
  return (
    type === NaturalObjectType.PalmTree ||
    type === NaturalObjectType.ForestTree ||
    type === NaturalObjectType.Boulder
  );
}

export function naturalTypeOfProp(type: PropType): NaturalObjectType | null {
  switch (type) {
    case PropType.PalmTree: return NaturalObjectType.PalmTree;
    case PropType.ForestTree: return NaturalObjectType.ForestTree;
    case PropType.Boulder: return NaturalObjectType.Boulder;
    case PropType.OreVein: return NaturalObjectType.OreVein;
    case PropType.GraniteDeposit: return NaturalObjectType.GraniteDeposit;
    default: return null;
  }
}

export function canStepElevation(fromElevation: number, toElevation: number): boolean {
  return Math.abs(toElevation - fromElevation) <= MAX_WALKABLE_STEP;
}

export function areCardinalNeighbors(
  width: number, fromFlat: number, toFlat: number
): boolean {
  const fx = fromFlat % width;
  const fz = (fromFlat / width) | 0;
  const tx = toFlat % width;
  const tz = (toFlat / width) | 0;
  return Math.abs(fx - tx) + Math.abs(fz - tz) === 1;
}

function isLandSurfaceCell(world: WorldState, flat: number): boolean {
  return world.isLandFlat(flat) && world.surfaceFlat(flat) !== SurfaceType.Seabed;
}

export function isWalkerCell(world: WorldState, objects: NaturalObjectManager, flat: number): boolean {
  if (!isLandSurfaceCell(world, flat)) return false;
  if (world.buildingId[flat] !== NO_ENTITY) return false;
  return !objects.blocksCellFlat(flat);
}

export function canWalkStep(
  world: WorldState, objects: NaturalObjectManager, fromFlat: number, toFlat: number
): boolean {
  if (!areCardinalNeighbors(world.width, fromFlat, toFlat)) return false;
  if (!isWalkerCell(world, objects, fromFlat)) return false;
  if (!isWalkerCell(world, objects, toFlat)) return false;
  return canStepElevation(world.elevationFlat(fromFlat), world.elevationFlat(toFlat));
}

/** Road cells are land without buildings/fields; trees may be cleared, other objects block. */
export function isRoadTerrainCell(
  world: WorldState, objects: NaturalObjectManager, flat: number, allowTrees: boolean
): boolean {
  if (!isLandSurfaceCell(world, flat)) return false;
  if (world.buildingId[flat] !== NO_ENTITY) return false;
  if (world.fieldMask[flat] !== 0) return false;
  const owner = world.objectId[flat];
  if (owner === NO_ENTITY) return true;
  const object = objects.get(owner);
  if (object === null) return true;
  return allowTrees && isTreeNaturalType(object.type);
}

export function canRoadStep(
  world: WorldState, fromFlat: number, toFlat: number
): boolean {
  if (!areCardinalNeighbors(world.width, fromFlat, toFlat)) return false;
  return canStepElevation(world.elevationFlat(fromFlat), world.elevationFlat(toFlat));
}

/** Access spur cells ignore trees but reject water, buildings, fields and boulders. */
export function isAccessCellClear(
  world: WorldState, objects: NaturalObjectManager, flat: number, level: number
): boolean {
  if (!isLandSurfaceCell(world, flat)) return false;
  if (world.buildingId[flat] !== NO_ENTITY) return false;
  if (world.fieldMask[flat] !== 0) return false;
  if (world.elevationFlat(flat) !== level) return false;
  const owner = world.objectId[flat];
  if (owner === NO_ENTITY) return true;
  const object = objects.get(owner);
  return object === null || object.type !== NaturalObjectType.Boulder;
}
