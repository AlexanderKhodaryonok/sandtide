import { BlockType } from "./BlockType";
import { PropType } from "./PropType";
import { VoxelGrid } from "./VoxelGrid";

export interface PropMatch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly index: number;
  readonly type: PropType;
  readonly hp: number;
  readonly distanceSq: number;
}

/** Squared horizontal distance from a cell to a size×size footprint rectangle. */
export function distanceSqToFootprint(
  x: number, z: number, bx: number, bz: number, size: number
): number {
  const maxX = bx + size - 1;
  const maxZ = bz + size - 1;
  const dx = x < bx ? bx - x : x > maxX ? x - maxX : 0;
  const dz = z < bz ? bz - z : z > maxZ ? z - maxZ : 0;
  return dx * dx + dz * dz;
}

/** Visits every x/z cell within radius of a footprint rectangle in deterministic z/x order. */
export function forEachFootprintCell(
  grid: VoxelGrid,
  bx: number, bz: number, size: number, radius: number,
  visit: (x: number, z: number, distanceSq: number) => void
): void {
  const minX = Math.max(0, bx - radius);
  const maxX = Math.min(grid.width - 1, bx + size - 1 + radius);
  const minZ = Math.max(0, bz - radius);
  const maxZ = Math.min(grid.depth - 1, bz + size - 1 + radius);
  const radiusSq = radius * radius;
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const d2 = distanceSqToFootprint(x, z, bx, bz, size);
      if (d2 <= radiusSq) visit(x, z, d2);
    }
  }
}

/** Nearest matching prop within radius of a footprint; ties keep the lower cell index. */
export function findNearestProp(
  grid: VoxelGrid,
  bx: number, bz: number, size: number, radius: number,
  accept: (type: PropType, hp: number, growth: number) => boolean
): PropMatch | null {
  let best: PropMatch | null = null;
  let bestIndex = -1;
  forEachFootprintCell(grid, bx, bz, size, radius, (x, z, distanceSq) => {
    if (best !== null && distanceSq > best.distanceSq) return;
    for (let y = 1; y < grid.height; y++) {
      const index = grid.getIndex(x, y, z);
      const type = grid.propType[index] as PropType;
      if (type === PropType.None) continue;
      const hp = grid.propHp[index];
      if (!accept(type, hp, grid.propGrowth[index])) continue;
      if (
        best === null || distanceSq < best.distanceSq ||
        (distanceSq === best.distanceSq && index < bestIndex)
      ) {
        best = { x, y, z, index, type, hp, distanceSq };
        bestIndex = index;
      }
    }
  });
  return best;
}

/** Column contains water at any level. */
export function columnHasWater(grid: VoxelGrid, x: number, z: number): boolean {
  for (let y = 0; y < grid.height; y++) {
    if (grid.waterLevel[grid.getIndex(x, y, z)] > 0) return true;
  }
  return false;
}

/** True when ocean or water lies within maxDistance cells of the footprint perimeter. */
export function hasWaterWithin(
  grid: VoxelGrid, bx: number, bz: number, size: number, maxDistance: number
): boolean {
  let found = false;
  forEachFootprintCell(grid, bx, bz, size, maxDistance, (x, z) => {
    if (found) return;
    if (grid.seaMask[grid.getFlatIndex(x, z)] === 1 || columnHasWater(grid, x, z)) {
      found = true;
    }
  });
  return found;
}

/** Counts free passable same-level neighbors (8-directional) around a cell. */
export function countFreeNeighbors(grid: VoxelGrid, x: number, y: number, z: number): number {
  let count = 0;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nx = x + dx;
      const nz = z + dz;
      if (!grid.isInBounds(nx, y, nz)) continue;
      if (grid.waterLevel[grid.getIndex(nx, y, nz)] !== 0) continue;
      if (grid.isStandable(nx, y, nz)) count++;
    }
  }
  return count;
}

/** Ground block under the highest standable cell of a column, or null when none. */
export function findStandableSurface(
  grid: VoxelGrid, x: number, z: number
): { y: number; ground: BlockType } | null {
  for (let y = grid.height - 1; y >= 1; y--) {
    if (!grid.isStandable(x, y, z)) continue;
    const ground = grid.blockType[grid.getIndex(x, y - 1, z)] as BlockType;
    return { y, ground };
  }
  return null;
}
