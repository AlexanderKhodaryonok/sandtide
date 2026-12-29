import { BlockType } from "../../grid/BlockType";
import { distanceSqToFootprint } from "../../grid/GridQuery";
import { SUGAR_CANE_CROP } from "../../grid/PropConfig";
import { PropType, isCropProp } from "../../grid/PropType";
import { RoadGraph } from "../../grid/RoadGraph";
import { NO_BUILDING, VoxelGrid } from "../../grid/VoxelGrid";
import { getAccessCells } from "./BuildingAccess";
import { Building } from "./Building";
import { BuildingDef, BuildingRotation } from "./BuildingDef";

interface CircleOffset {
  readonly dx: number;
  readonly dz: number;
  readonly distanceSq: number;
}

function circleOffsets(radius: number): CircleOffset[] {
  const offsets: CircleOffset[] = [];
  const limit = Math.floor(radius);
  for (let dz = -limit; dz <= limit; dz++) {
    for (let dx = -limit; dx <= limit; dx++) {
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq <= radius * radius) offsets.push({ dx, dz, distanceSq });
    }
  }
  offsets.sort((a, b) =>
    a.distanceSq - b.distanceSq || a.dz - b.dz || a.dx - b.dx
  );
  return offsets;
}

/** A circular cane plot owned by one farm: centre cell, radius and all plot cells. */
export class CaneField {
  public readonly cells: Int32Array;

  public constructor(
    grid: VoxelGrid, public readonly x: number, public readonly y: number,
    public readonly z: number, public readonly radius: number
  ) {
    const offsets = circleOffsets(radius);
    const cells = new Int32Array(offsets.length);
    for (let i = 0; i < offsets.length; i++) {
      cells[i] = grid.getIndex(x + offsets[i].dx, y, z + offsets[i].dz);
    }
    this.cells = cells;
  }
}

/** True when the cell index holds a mature sugar cane bed. */
export function isMatureCane(grid: VoxelGrid, index: number): boolean {
  if (index < 0) return false;
  return grid.getPropType(grid.getX(index), grid.getY(index), grid.getZ(index)) ===
    PropType.SugarCaneCrop &&
    grid.propGrowth[index] >= SUGAR_CANE_CROP.matureGrowth;
}

/** Nearest mature bed across all fields to the worker position; ties keep the lower index. */
export function findMatureCane(
  grid: VoxelGrid, fields: readonly CaneField[], fromX: number, fromZ: number
): number {
  let best = -1;
  let bestDistance = 0;
  for (let f = 0; f < fields.length; f++) {
    const cells = fields[f].cells;
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      if (!isMatureCane(grid, idx)) continue;
      const dx = grid.getX(idx) - fromX;
      const dz = grid.getZ(idx) - fromZ;
      const distance = dx * dx + dz * dz;
      if (best < 0 || distance < bestDistance || (distance === bestDistance && idx < best)) {
        best = idx;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** Whether a reserved field cell is ready for planting. */
export function isFieldCellPlantable(grid: VoxelGrid, index: number, level: number): boolean {
  if (index < 0) return false;
  const x = grid.getX(index);
  const y = grid.getY(index);
  const z = grid.getZ(index);
  if (y < 1 || y !== level || grid.fieldMask[index] === 0) return false;
  if (grid.propType[index] !== PropType.None || grid.buildingId[index] !== NO_BUILDING) return false;
  if (grid.blockType[index] !== BlockType.Air || grid.waterLevel[index] !== 0) return false;
  return grid.blockType[grid.getIndex(x, y - 1, z)] === BlockType.GrassSoil;
}

/** Nearest free cell on the farm's own fields to the worker position. */
export function findFreeFieldCell(
  grid: VoxelGrid, fields: readonly CaneField[], fromX: number, fromZ: number
): number {
  let best = -1;
  let bestDistance = 0;
  for (let f = 0; f < fields.length; f++) {
    const field = fields[f];
    for (let i = 0; i < field.cells.length; i++) {
      const idx = field.cells[i];
      if (!isFieldCellPlantable(grid, idx, field.y)) continue;
      const dx = grid.getX(idx) - fromX;
      const dz = grid.getZ(idx) - fromZ;
      const distance = dx * dx + dz * dz;
      if (best < 0 || distance < bestDistance || (distance === bestDistance && idx < best)) {
        best = idx;
        bestDistance = distance;
      }
    }
  }
  return best;
}

function addAccessCells(
  flat: Set<number>, grid: VoxelGrid, def: BuildingDef,
  x: number, z: number, rotation: BuildingRotation
): void {
  const cells = getAccessCells(def, x, z, rotation);
  for (let i = 0; i < cells.length; i++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = cells[i].x + dx;
        const cz = cells[i].z + dz;
        if (grid.isInBounds(cx, 0, cz)) flat.add(grid.getFlatIndex(cx, cz));
      }
    }
  }
}

/**
 * Deterministically picks non-overlapping circular field sites around a farm.
 * Flat same-level grass is required; existing props inside a chosen circle are
 * cleared when the field is reserved.
 */
export function findCaneFieldSites(
  grid: VoxelGrid, def: BuildingDef, bx: number, by: number, bz: number,
  rotation: BuildingRotation, roads: RoadGraph, buildings: readonly Building[]
): CaneField[] | null {
  if (def.fieldCount <= 0) return [];
  if (by < 1 || by >= grid.height) return null;
  const blocked = new Set<number>();
  for (let dz = 0; dz < def.size; dz++) {
    for (let dx = 0; dx < def.size; dx++) {
      blocked.add(grid.getFlatIndex(bx + dx, bz + dz));
    }
  }
  addAccessCells(blocked, grid, def, bx, bz, rotation);
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    addAccessCells(blocked, grid, b.def, b.x, b.z, b.rotation);
  }
  const offsets = circleOffsets(def.fieldRadius);
  const validCenter = (cx: number, cz: number): boolean => {
    for (let i = 0; i < offsets.length; i++) {
      const x = cx + offsets[i].dx;
      const z = cz + offsets[i].dz;
      if (!grid.isInBounds(x, by, z)) return false;
      if (blocked.has(grid.getFlatIndex(x, z))) return false;
      const idx = grid.getIndex(x, by, z);
      if (grid.buildingId[idx] !== NO_BUILDING || grid.fieldMask[idx] !== 0) return false;
      if (grid.blockType[idx] !== BlockType.Air || grid.waterLevel[idx] !== 0) return false;
      if (grid.blockType[grid.getIndex(x, by - 1, z)] !== BlockType.GrassSoil) return false;
      if (roads.isCellOnRoad(x, z)) return false;
    }
    return true;
  };
  const minX = Math.max(0, bx - def.fieldSearchRadius);
  const maxX = Math.min(grid.width - 1, bx + def.size - 1 + def.fieldSearchRadius);
  const minZ = Math.max(0, bz - def.fieldSearchRadius);
  const maxZ = Math.min(grid.depth - 1, bz + def.size - 1 + def.fieldSearchRadius);
  const maxDistance = def.fieldSearchRadius * def.fieldSearchRadius;
  const candidates: { field: CaneField; distance: number }[] = [];
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      const distance = distanceSqToFootprint(cx, cz, bx, bz, def.size);
      if (distance > maxDistance || !validCenter(cx, cz)) continue;
      candidates.push({
        field: new CaneField(grid, cx, by, cz, def.fieldRadius), distance
      });
    }
  }
  candidates.sort((a, b) =>
    a.distance - b.distance || a.field.z - b.field.z || a.field.x - b.field.x
  );
  const chosen: CaneField[] = [];
  const usedCells = new Set<number>();
  for (let c = 0; c < candidates.length && chosen.length < def.fieldCount; c++) {
    const field = candidates[c].field;
    let overlaps = false;
    for (let i = 0; i < field.cells.length; i++) {
      if (usedCells.has(field.cells[i])) { overlaps = true; break; }
    }
    if (overlaps) continue;
    chosen.push(field);
    for (let i = 0; i < field.cells.length; i++) usedCells.add(field.cells[i]);
  }
  return chosen.length === def.fieldCount ? chosen : null;
}

/** Reserves field cells and clears wild props inside them when a farm is placed. */
export function reserveCaneFields(grid: VoxelGrid, fields: readonly CaneField[]): void {
  for (let f = 0; f < fields.length; f++) {
    const cells = fields[f].cells;
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      const x = grid.getX(idx);
      const y = grid.getY(idx);
      const z = grid.getZ(idx);
      if (grid.propType[idx] !== PropType.None) grid.clearProp(x, y, z);
      grid.reserveFieldCell(x, y, z);
    }
  }
}

/** Releases every field cell and clears its crops when a farm is demolished. */
export function clearCaneFields(grid: VoxelGrid, fields: readonly CaneField[]): void {
  for (let f = 0; f < fields.length; f++) {
    const cells = fields[f].cells;
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      const x = grid.getX(idx);
      const y = grid.getY(idx);
      const z = grid.getZ(idx);
      if (isCropProp(grid.propType[idx] as PropType)) grid.clearProp(x, y, z);
      grid.clearFieldCell(x, y, z);
    }
  }
}
