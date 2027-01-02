import roadsConfig from "../../../../shared-data/roads.json";
import { RoadPoint } from "../../world/RoadPoint";
import { NaturalObjectManager } from "../../world/NaturalObjectManager";
import { isWalkerCell } from "../../world/WorldRules";
import { WorldState } from "../../world/WorldState";
import { BuildingAccessSide, BuildingDef, BuildingRotation } from "./BuildingTypes";

export interface BuildingAccessLayout {
  readonly door: RoadPoint;
  readonly lantern: RoadPoint;
}

export interface SpawnCell {
  readonly x: number;
  readonly z: number;
}

export type CellOccupancy = (x: number, z: number) => boolean;

function round(value: number): number {
  return Math.round(value);
}

function quarterTurns(rotation: BuildingRotation): number {
  const step = Math.trunc(rotation) % 4;
  return step < 0 ? step + 4 : step;
}

/** Rotates a deci-cell offset around the footprint centre by quarter turns (+Y yaw). */
function rotateQuarter(x: number, z: number, rotation: BuildingRotation): { x: number; z: number } {
  switch (quarterTurns(rotation)) {
    case 1:
      return { x: z, z: -x };
    case 2:
      return { x: -x, z: -z };
    case 3:
      return { x: -z, z: x };
    default:
      return { x, z };
  }
}

/** Base-orientation point at `reach` deci-cells from the centre, shifted along the wall. */
function baseAccessPoint(
  side: BuildingAccessSide, reach: number, offset: number
): { x: number; z: number } {
  switch (side) {
    case BuildingAccessSide.South:
      return { x: offset, z: reach };
    case BuildingAccessSide.North:
      return { x: offset, z: -reach };
    case BuildingAccessSide.East:
      return { x: reach, z: offset };
    case BuildingAccessSide.West:
      return { x: -reach, z: offset };
  }
}

/**
 * World-space door and lantern positions for a building footprint, rotated around
 * its centre. The base layout is data-driven per building type and uses integer
 * deci-cell coordinates.
 */
export function computeBuildingAccess(
  def: BuildingDef, x: number, z: number, rotation: BuildingRotation = BuildingRotation.None
): BuildingAccessLayout {
  const deci = roadsConfig.deciPerCell;
  const centerX = (x + (def.size - 1) / 2) * deci;
  const centerZ = (z + (def.size - 1) / 2) * deci;
  // The wall sits half a footprint from the centre; the door is one deci-cell outside it.
  const wall = (def.size * deci) / 2;
  const offset = def.accessOffset * deci;
  const doorBase = baseAccessPoint(def.accessSide, wall + 1, offset);
  const lanternBase = baseAccessPoint(def.accessSide, wall + def.accessSpur * deci, offset);
  const doorLocal = rotateQuarter(doorBase.x, doorBase.z, rotation);
  const lanternLocal = rotateQuarter(lanternBase.x, lanternBase.z, rotation);
  return {
    door: { x: round(centerX + doorLocal.x), z: round(centerZ + doorLocal.z) },
    lantern: { x: round(centerX + lanternLocal.x), z: round(centerZ + lanternLocal.z) }
  };
}

/** Distinct grid cells sampled from door to lantern at the same terrain height. */
export function getAccessCellsBetween(
  door: RoadPoint, lantern: RoadPoint
): { x: number; z: number }[] {
  const deci = roadsConfig.deciPerCell;
  const dx = lantern.x - door.x;
  const dz = lantern.z - door.z;
  const length = Math.hypot(dx, dz);
  const samples = Math.max(1, Math.ceil(length / roadsConfig.validationStepDeci));
  const cells: { x: number; z: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const cx = Math.round((door.x + dx * t) / deci);
    const cz = Math.round((door.z + dz * t) / deci);
    const last = cells.length > 0 ? cells[cells.length - 1] : null;
    if (last === null || last.x !== cx || last.z !== cz) cells.push({ x: cx, z: cz });
  }
  return cells;
}

/** Distinct grid cells sampled from the door to the lantern. */
export function getAccessCells(
  def: BuildingDef, x: number, z: number, rotation: BuildingRotation = BuildingRotation.None
): { x: number; z: number }[] {
  const layout = computeBuildingAccess(def, x, z, rotation);
  return getAccessCellsBetween(layout.door, layout.lantern);
}

/** Nearest free, passable cell near the door, spiralling out on the heightmap. */
export function findCarrierSpawnCell(
  world: WorldState, objects: NaturalObjectManager, def: BuildingDef,
  x: number, z: number, isOccupied?: CellOccupancy,
  rotation: BuildingRotation = BuildingRotation.None,
  doorOverride?: RoadPoint
): SpawnCell | null {
  const door = doorOverride ?? computeBuildingAccess(def, x, z, rotation).door;
  const deci = roadsConfig.deciPerCell;
  const startX = Math.round(door.x / deci);
  const startZ = Math.round(door.z / deci);
  const maxRadius = def.size + 2;
  for (let radius = 0; radius <= maxRadius; radius++) {
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== radius) continue;
        const cx = startX + dx;
        const cz = startZ + dz;
        if (!world.inBounds(cx, cz)) continue;
        const flat = world.flatIndex(cx, cz);
        if (!isWalkerCell(world, objects, flat)) continue;
        if (isOccupied !== undefined && isOccupied(cx, cz)) continue;
        return { x: cx, z: cz };
      }
    }
  }
  return null;
}
