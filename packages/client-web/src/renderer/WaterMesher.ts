import { BlockType, VoxelGrid, isSolidBlock } from "@sandtide/core-sim";
import * as THREE from "three";

const MAX_WATER_LEVEL = 4;
const WATER_FILL_HEIGHT = 0.86;

export interface WaterRenderQuery {
  readonly highestY: number;
  readonly minSurfaceY: number;
  /** Whether a cell's water surface is not hidden by solid blocks or the terrain mesh. */
  readonly isVisible: (x: number, y: number, z: number, topY: number) => boolean;
}

interface WaterCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly flat: number;
  readonly level: number;
  readonly top: number;
}

function cellTop(y: number, level: number): number {
  return y - 0.5 + (level / MAX_WATER_LEVEL) * WATER_FILL_HEIGHT;
}

function pushQuad(
  positions: number[],
  normals: number[],
  nx: number,
  ny: number,
  nz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  dx: number, dy: number, dz: number
): void {
  // Two CCW triangles (a, b, c) and (a, c, d).
  positions.push(
    ax, ay, az, bx, by, bz, cx, cy, cz,
    ax, ay, az, cx, cy, cz, dx, dy, dz
  );
  for (let i = 0; i < 6; i++) normals.push(nx, ny, nz);
}

function addTop(
  positions: number[], normals: number[],
  x0: number, x1: number, z0: number, z1: number, y: number
): void {
  pushQuad(
    positions, normals, 0, 1, 0,
    x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0
  );
}

function addSideX(
  positions: number[], normals: number[],
  x: number, z0: number, z1: number, bottom: number, top: number, positive: boolean
): void {
  if (positive) {
    pushQuad(
      positions, normals, 1, 0, 0,
      x, bottom, z1, x, bottom, z0, x, top, z0, x, top, z1
    );
  } else {
    pushQuad(
      positions, normals, -1, 0, 0,
      x, bottom, z0, x, bottom, z1, x, top, z1, x, top, z0
    );
  }
}

function addSideZ(
  positions: number[], normals: number[],
  z: number, x0: number, x1: number, bottom: number, top: number, positive: boolean
): void {
  if (positive) {
    pushQuad(
      positions, normals, 0, 0, 1,
      x0, bottom, z, x1, bottom, z, x1, top, z, x0, top, z
    );
  } else {
    pushQuad(
      positions, normals, 0, 0, -1,
      x1, bottom, z, x0, bottom, z, x0, top, z, x1, top, z
    );
  }
}

/**
 * Builds one merged water mesh for raised water (never the sea-level plane):
 * top faces of equal-level cells are greedily merged into rectangles and internal
 * side faces are omitted, so a flat water body has no per-cell seams.
 */
export function buildWaterGeometry(grid: VoxelGrid, query: WaterRenderQuery): THREE.BufferGeometry {
  const W = grid.width;
  const D = grid.depth;
  const plane = W * D;
  const positions: number[] = [];
  const normals: number[] = [];
  const layers: (WaterCell[] | undefined)[] = new Array(query.highestY + 1);
  const minX = new Int32Array(query.highestY + 1).fill(W);
  const maxX = new Int32Array(query.highestY + 1).fill(-1);
  const minZ = new Int32Array(query.highestY + 1).fill(D);
  const maxZ = new Int32Array(query.highestY + 1).fill(-1);

  for (let y = 1; y <= query.highestY; y++) {
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const idx = grid.getIndex(x, y, z);
        const level = grid.waterLevel[idx];
        if (level === 0) continue;
        const top = cellTop(y, level);
        if (top <= query.minSurfaceY) continue;
        if (!query.isVisible(x, y, z, top)) continue;
        let cells = layers[y];
        if (cells === undefined) {
          cells = [];
          layers[y] = cells;
        }
        const flat = z * W + x;
        cells.push({ x, y, z, flat, level, top });
        if (x < minX[y]) minX[y] = x;
        if (x > maxX[y]) maxX[y] = x;
        if (z < minZ[y]) minZ[y] = z;
        if (z > maxZ[y]) maxZ[y] = z;
      }
    }
  }

  // Reused per-layer masks: zero between layers because greedy consumes every cell.
  const levelMask = new Uint8Array(plane);
  const topMask = new Float32Array(plane);

  for (let y = 1; y <= query.highestY; y++) {
    const cells = layers[y];
    if (cells === undefined) continue;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      levelMask[cell.flat] = cell.level;
      topMask[cell.flat] = cell.top;
    }

    // Greedy-merge horizontal top faces of equal water level in this layer.
    const x0 = minX[y];
    const x1 = maxX[y];
    const z0 = minZ[y];
    const z1 = maxZ[y];
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const k = z * W + x;
        const level = levelMask[k];
        if (level === 0) continue;
        let width = 1;
        while (x + width <= x1 && levelMask[k + width] === level) width++;
        let depth = 1;
        expand: while (z + depth <= z1) {
          const row = (z + depth) * W + x;
          for (let i = 0; i < width; i++) {
            if (levelMask[row + i] !== level) break expand;
          }
          depth++;
        }
        for (let dz = 0; dz < depth; dz++) {
          const row = (z + dz) * W + x;
          for (let dx = 0; dx < width; dx++) levelMask[row + dx] = 0;
        }
        addTop(
          positions, normals,
          x - 0.5, x + width - 0.5, z - 0.5, z + depth - 0.5,
          cellTop(y, level)
        );
      }
    }

    // Exposed side walls: skipped inside a body or against solid blocks, shortened to
    // the neighbour's surface when it holds lower water.
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const { x, z, top } = cell;
      const bottom = y - 0.5;
      for (let dir = 0; dir < 4; dir++) {
        const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
        const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
        if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const nFlat = nz * W + nx;
        const nTop = topMask[nFlat];
        if (nTop >= top - 1e-5) continue;
        if (nTop > 0) {
          if (dir === 0) addSideX(positions, normals, x + 0.5, z - 0.5, z + 0.5, nTop, top, true);
          else if (dir === 1) addSideX(positions, normals, x - 0.5, z - 0.5, z + 0.5, nTop, top, false);
          else if (dir === 2) addSideZ(positions, normals, z + 0.5, x - 0.5, x + 0.5, nTop, top, true);
          else addSideZ(positions, normals, z - 0.5, x - 0.5, x + 0.5, nTop, top, false);
          continue;
        }
        const neighborBlock = grid.blockType[grid.getIndex(nx, y, nz)] as BlockType;
        if (isSolidBlock(neighborBlock)) continue;
        if (dir === 0) addSideX(positions, normals, x + 0.5, z - 0.5, z + 0.5, bottom, top, true);
        else if (dir === 1) addSideX(positions, normals, x - 0.5, z - 0.5, z + 0.5, bottom, top, false);
        else if (dir === 2) addSideZ(positions, normals, z + 0.5, x - 0.5, x + 0.5, bottom, top, true);
        else addSideZ(positions, normals, z - 0.5, x - 0.5, x + 0.5, bottom, top, false);
      }
    }

    for (let i = 0; i < cells.length; i++) topMask[cells[i].flat] = 0;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return geometry;
}
