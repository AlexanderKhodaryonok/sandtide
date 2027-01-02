import gridConfig from "../../../../shared-data/grid.json";
import { SurfaceType } from "../../terrain/HeightmapGrid";
import { NO_ENTITY, WorldState } from "../../world/WorldState";
import { FarmCropDef } from "./FarmCrop";

/** A circular farm plot: centre cell, radius and all plot cells. */
export class FarmField {
  public constructor(
    public readonly x: number,
    public readonly z: number,
    public readonly elevation: number,
    public readonly radius: number,
    public readonly cells: Int32Array
  ) {}
}

/** Number of economy ticks a crop takes from minGrowth to maturity. */
export function cropGrowTicks(crop: FarmCropDef): number {
  return Math.max(1, Math.round(crop.rules.growSec * 1000 / gridConfig.economyTickMs));
}

/** Growth value of a planted bed at the given elapsed ticks. */
export function cropGrowthAt(crop: FarmCropDef, elapsedTicks: number, totalTicks: number): number {
  const clamped = Math.max(0, Math.min(totalTicks, elapsedTicks));
  const span = crop.rules.matureGrowth - crop.rules.minGrowth;
  return Math.min(
    crop.rules.matureGrowth,
    crop.rules.minGrowth + Math.floor((span * clamped) / totalTicks)
  );
}

/** True when the cell holds a mature bed of this farm's crop. */
export function isMatureCrop(
  beds: ReadonlyMap<number, number>, index: number, crop: FarmCropDef, totalTicks: number
): boolean {
  if (index < 0) return false;
  const elapsed = beds.get(index);
  return elapsed !== undefined && elapsed >= totalTicks && crop.rules.matureGrowth > 0;
}

/** Nearest mature bed across all fields to the worker position; ties keep the lower index. */
export function findMatureCrop(
  world: WorldState, fields: readonly FarmField[], beds: ReadonlyMap<number, number>,
  crop: FarmCropDef, totalTicks: number, fromX: number, fromZ: number
): number {
  let best = -1;
  let bestDistance = 0;
  for (let f = 0; f < fields.length; f++) {
    const cells = fields[f].cells;
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      if (!isMatureCrop(beds, idx, crop, totalTicks)) continue;
      const dx = world.xOf(idx) - fromX;
      const dz = world.zOf(idx) - fromZ;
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
export function isFieldCellPlantable(
  world: WorldState, index: number, ownerId: number, elevation: number
): boolean {
  if (!world.isValidFlat(index)) return false;
  if (world.fieldMask[index] === 0 || world.fieldOwner[index] !== ownerId) return false;
  if (world.isSeaFlat(index)) return false;
  if (world.surfaceFlat(index) !== SurfaceType.Grass) return false;
  if (world.elevationFlat(index) !== elevation) return false;
  if (world.buildingId[index] !== NO_ENTITY) return false;
  if (world.roadMask[index] !== 0) return false;
  if (world.objectId[index] !== NO_ENTITY) return false;
  if (world.accessOwner[index] !== NO_ENTITY) return false;
  if (world.boardwalkOwner[index] !== NO_ENTITY) return false;
  return true;
}

/** Nearest free cell on the farm's own fields to the worker position. */
export function findFreeFieldCell(
  world: WorldState, fields: readonly FarmField[], beds: ReadonlyMap<number, number>,
  ownerId: number, elevation: number, fromX: number, fromZ: number
): number {
  let best = -1;
  let bestDistance = 0;
  for (let f = 0; f < fields.length; f++) {
    const field = fields[f];
    for (let i = 0; i < field.cells.length; i++) {
      const idx = field.cells[i];
      if (beds.has(idx)) continue;
      if (!isFieldCellPlantable(world, idx, ownerId, elevation)) continue;
      const dx = world.xOf(idx) - fromX;
      const dz = world.zOf(idx) - fromZ;
      const distance = dx * dx + dz * dz;
      if (best < 0 || distance < bestDistance || (distance === bestDistance && idx < best)) {
        best = idx;
        bestDistance = distance;
      }
    }
  }
  return best;
}
