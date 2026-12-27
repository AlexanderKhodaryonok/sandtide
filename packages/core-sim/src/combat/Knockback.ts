import { isSolidBlock, BlockType } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { Squad } from "./Squad";

export interface KnockbackResult {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly fallHeight: number;
  readonly deepSea: boolean;
  readonly movedCells: number;
}

/** Whether another squad already stands in the cell (the knocked squad is excluded). */
export type KnockbackOccupancy = (x: number, y: number, z: number, moving: Squad) => boolean;

function isBlocked(grid: VoxelGrid, x: number, y: number, z: number): boolean {
  if (!grid.isInBounds(x, y, z)) return true;
  const idx = grid.getIndex(x, y, z);
  if (grid.structureMask[idx] !== 0) return true;
  if (grid.buildingId[idx] !== NO_BUILDING) return true;
  return isSolidBlock(grid.blockType[idx] as BlockType);
}

/**
 * Pushes a squad up to `cells` cells along (dx, dz). A ledge may be dropped
 * down, never climbed; solid blocks, buildings, the flag and other squads stop
 * the push. Stepping onto a deep-sea column is reported as a lethal landing.
 */
export function resolveKnockback(
  grid: VoxelGrid,
  squad: Squad,
  dx: number,
  dz: number,
  cells: number,
  isOccupied: KnockbackOccupancy
): KnockbackResult {
  const startY = squad.y;
  let x = squad.x;
  let y = squad.y;
  let z = squad.z;
  let moved = 0;

  for (let step = 0; step < cells; step++) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nx >= grid.width || nz < 0 || nz >= grid.depth || grid.seaMask[grid.getFlatIndex(nx, nz)] === 1) {
      const seaX = nx >= 0 && nx < grid.width ? nx : x;
      const seaZ = nz >= 0 && nz < grid.depth ? nz : z;
      return { x: seaX, y: 0, z: seaZ, fallHeight: startY, deepSea: true, movedCells: moved };
    }

    if (isBlocked(grid, nx, y, nz) || isOccupied(nx, y, nz, squad)) break;

    let landY = -1;
    if (grid.isStandable(nx, y, nz)) {
      landY = y;
    } else {
      for (let ny = y - 1; ny >= 1; ny--) {
        if (isBlocked(grid, nx, ny, nz) || isOccupied(nx, ny, nz, squad)) break;
        if (grid.isStandable(nx, ny, nz)) {
          landY = ny;
          break;
        }
      }
    }
    if (landY < 1) break;
    x = nx;
    y = landY;
    z = nz;
    moved++;
  }

  return { x, y, z, fallHeight: startY - y, deepSea: false, movedCells: moved };
}
