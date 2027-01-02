import { getAccessCells } from "../economy/buildings/BuildingAccess";
import { BuildingDef, BuildingRotation } from "../economy/buildings/BuildingTypes";
import { SurfaceType } from "../terrain/HeightmapGrid";
import { distanceSqToRect } from "./FootprintMath";
import { NaturalObjectManager } from "./NaturalObjectManager";
import { FarmFieldPlan } from "./PlacementTypes";
import { NO_ENTITY, WorldState } from "./WorldState";

interface CircleOffset {
  readonly dx: number;
  readonly dz: number;
  readonly distanceSq: number;
}

export function circleOffsets(radius: number): CircleOffset[] {
  const offsets: CircleOffset[] = [];
  const limit = Math.floor(radius);
  const radiusSq = radius * radius;
  for (let dz = -limit; dz <= limit; dz++) {
    for (let dx = -limit; dx <= limit; dx++) {
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq <= radiusSq) offsets.push({ dx, dz, distanceSq });
    }
  }
  offsets.sort((a, b) =>
    a.distanceSq - b.distanceSq || a.dz - b.dz || a.dx - b.dx
  );
  return offsets;
}

function addBlockedAround(
  world: WorldState, blocked: Set<number>, cells: readonly { x: number; z: number }[]
): void {
  for (let i = 0; i < cells.length; i++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cells[i].x + dx;
        const z = cells[i].z + dz;
        if (!world.inBounds(x, z)) continue;
        blocked.add(world.flatIndex(x, z));
      }
    }
  }
}

function fieldCells(
  world: WorldState, cx: number, cz: number, offsets: readonly CircleOffset[]
): Int32Array {
  const cells = new Int32Array(offsets.length);
  for (let i = 0; i < offsets.length; i++) {
    cells[i] = world.flatIndex(cx + offsets[i].dx, cz + offsets[i].dz);
  }
  return cells;
}

/** Deterministically finds the farm's circular field sites on flat same-level grass. */
export function findHeightmapFarmFieldSites(
  world: WorldState, objects: NaturalObjectManager,
  def: BuildingDef, bx: number, bz: number, elevation: number,
  rotation: BuildingRotation
): FarmFieldPlan[] | null {
  if (def.fieldCount <= 0) return [];
  const blocked: Set<number> = new Set<number>();
  for (let dz = 0; dz < def.size; dz++) {
    for (let dx = 0; dx < def.size; dx++) {
      blocked.add(world.flatIndex(bx + dx, bz + dz));
    }
  }
  addBlockedAround(world, blocked, getAccessCells(def, bx, bz, rotation));
  const offsets = circleOffsets(def.fieldRadius);
  const validCenter = (cx: number, cz: number): boolean => {
    for (let i = 0; i < offsets.length; i++) {
      const x = cx + offsets[i].dx;
      const z = cz + offsets[i].dz;
      if (!world.inBounds(x, z)) return false;
      const flat = world.flatIndex(x, z);
      if (blocked.has(flat)) return false;
      if (world.isSeaFlat(flat)) return false;
      if (world.surfaceFlat(flat) !== SurfaceType.Grass) return false;
      if (world.elevationFlat(flat) !== elevation) return false;
      if (world.buildingId[flat] !== NO_ENTITY) return false;
      if (world.fieldMask[flat] !== 0) return false;
      if (world.roadMask[flat] !== 0) return false;
      if (world.accessOwner[flat] !== NO_ENTITY) return false;
      if (world.boardwalkOwner[flat] !== NO_ENTITY) return false;
      if (objects.objectAtFlat(flat) !== null) return false;
    }
    return true;
  };

  const search = def.fieldSearchRadius;
  const minX = Math.max(0, bx - search);
  const maxX = Math.min(world.width - 1, bx + def.size - 1 + search);
  const minZ = Math.max(0, bz - search);
  const maxZ = Math.min(world.depth - 1, bz + def.size - 1 + search);
  const maxDistance = search * search;
  const candidates: { field: FarmFieldPlan; distance: number }[] = [];
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      const distance = distanceSqToRect(cx, cz, bx, bz, def.size, def.size);
      if (distance > maxDistance || !validCenter(cx, cz)) continue;
      candidates.push({
        field: {
          x: cx, z: cz, radius: def.fieldRadius,
          cells: fieldCells(world, cx, cz, offsets)
        },
        distance
      });
    }
  }
  candidates.sort((a, b) =>
    a.distance - b.distance || a.field.z - b.field.z || a.field.x - b.field.x
  );
  const chosen: FarmFieldPlan[] = [];
  const used: Set<number> = new Set<number>();
  for (let c = 0; c < candidates.length && chosen.length < def.fieldCount; c++) {
    const field = candidates[c].field;
    let overlaps = false;
    for (let i = 0; i < field.cells.length; i++) {
      if (used.has(field.cells[i])) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    chosen.push(field);
    for (let i = 0; i < field.cells.length; i++) used.add(field.cells[i]);
  }
  return chosen.length === def.fieldCount ? chosen : null;
}

function collectFieldCells(fields: readonly FarmFieldPlan[]): number[] {
  const cells: number[] = [];
  for (let f = 0; f < fields.length; f++) {
    const field = fields[f].cells;
    for (let i = 0; i < field.length; i++) cells.push(field[i]);
  }
  return cells;
}

export function reserveHeightmapFarmFields(
  world: WorldState, ownerId: number, fields: readonly FarmFieldPlan[]
): boolean {
  return world.reserveFieldCells(ownerId, collectFieldCells(fields));
}

export function releaseHeightmapFarmFields(
  world: WorldState, ownerId: number, fields: readonly FarmFieldPlan[]
): boolean {
  return world.releaseFieldCells(ownerId, collectFieldCells(fields));
}
