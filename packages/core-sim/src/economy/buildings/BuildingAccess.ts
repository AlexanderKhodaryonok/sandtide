import roadsConfig from "../../../../shared-data/roads.json";
import { RoadPoint } from "../../grid/RoadTypes";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { BuildingAccessSide, BuildingDef } from "./BuildingTypes";

export interface BuildingAccessLayout {
  readonly door: RoadPoint;
  readonly lantern: RoadPoint;
}

export interface SpawnCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type CellOccupancy = (x: number, y: number, z: number) => boolean;

function round(value: number): number {
  return Math.round(value);
}

/**
 * Fixed world-space door and lantern positions for a building footprint. The layout
 * is data-driven per building type and uses integer deci-cell coordinates.
 */
export function computeBuildingAccess(def: BuildingDef, x: number, z: number): BuildingAccessLayout {
  const deci = roadsConfig.deciPerCell;
  const centerX = (x + (def.size - 1) / 2) * deci + def.accessOffset * deci;
  const centerZ = (z + (def.size - 1) / 2) * deci + def.accessOffset * deci;
  const minX = x * deci - deci * 0.5;
  const maxX = (x + def.size) * deci - deci * 0.5;
  const minZ = z * deci - deci * 0.5;
  const maxZ = (z + def.size) * deci - deci * 0.5;
  const spur = def.accessSpur * deci;
  switch (def.accessSide) {
    case BuildingAccessSide.South:
      return {
        door: { x: round(centerX), z: round(maxZ + 1) },
        lantern: { x: round(centerX), z: round(maxZ + spur) }
      };
    case BuildingAccessSide.North:
      return {
        door: { x: round(centerX), z: round(minZ - 1) },
        lantern: { x: round(centerX), z: round(minZ - spur) }
      };
    case BuildingAccessSide.East:
      return {
        door: { x: round(maxX + 1), z: round(centerZ) },
        lantern: { x: round(maxX + spur), z: round(centerZ) }
      };
    case BuildingAccessSide.West:
      return {
        door: { x: round(minX - 1), z: round(centerZ) },
        lantern: { x: round(minX - spur), z: round(centerZ) }
      };
  }
}

/** All samples from door to lantern must stand on clear ground at the building's level. */
export function isAccessClear(
  grid: VoxelGrid, def: BuildingDef, x: number, y: number, z: number
): boolean {
  const layout = computeBuildingAccess(def, x, z);
  const deci = roadsConfig.deciPerCell;
  const dx = layout.lantern.x - layout.door.x;
  const dz = layout.lantern.z - layout.door.z;
  const length = Math.hypot(dx, dz);
  const samples = Math.max(1, Math.ceil(length / roadsConfig.validationStepDeci));
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const wx = layout.door.x + dx * t;
    const wz = layout.door.z + dz * t;
    const cx = Math.round(wx / deci);
    const cz = Math.round(wz / deci);
    if (!grid.isStandable(cx, y, cz)) return false;
    if (grid.waterLevel[grid.getIndex(cx, y, cz)] !== 0) return false;
  }
  return true;
}

/** Nearest free, passable cell on the building's level, starting at the door and spiralling out. */
export function findCarrierSpawnCell(
  grid: VoxelGrid, def: BuildingDef, x: number, y: number, z: number,
  isOccupied?: CellOccupancy
): SpawnCell | null {
  const door = computeBuildingAccess(def, x, z).door;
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
        if (!grid.isStandable(cx, y, cz)) continue;
        if (grid.waterLevel[grid.getIndex(cx, y, cz)] !== 0) continue;
        if (isOccupied !== undefined && isOccupied(cx, y, cz)) continue;
        return { x: cx, y, z: cz };
      }
    }
  }
  return null;
}
