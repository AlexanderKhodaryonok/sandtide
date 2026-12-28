import * as THREE from "three";
import {
  MOUNTAIN_SAMPLES_PER_CELL,
  MOUNTAIN_STEP,
  MountainHeightField
} from "./MountainHeightField";
import type { MountainLodHeights } from "./MountainLodHeights";
import type { MountainSurfacing } from "./MountainSurfacing";

// Rows let the baked strata survive on tall vertical faces instead of
// interpolating a single top/bottom colour pair across the whole cliff.
const SKIRT_ROW_HEIGHT = 1.0;

/**
 * Vertical rock apron around the outer rim of the rendered mountain footprint.
 * Its top follows the (slightly tucked-under) surface edge and its bottom reaches
 * Y = 0 below both grass and sand, closing the gap where water used to show through.
 * `samplesPerCell` matches the chunk's render LOD so wall segments connect to the
 * coarser surface nodes and use the same stepwise silhouette.
 */
export function buildMountainSkirtGeometry(
  field: MountainHeightField,
  surface: MountainSurfacing,
  lodHeights: MountainLodHeights,
  cellMinX: number = field.minCellX,
  cellMaxX: number = field.minCellX + field.cellsX - 1,
  cellMinZ: number = field.minCellZ,
  cellMaxZ: number = field.minCellZ + field.cellsZ - 1,
  samplesPerCell: number = MOUNTAIN_SAMPLES_PER_CELL
): THREE.BufferGeometry | null {
  const S = MOUNTAIN_SAMPLES_PER_CELL;
  const stride = S / samplesPerCell;
  const positions: number[] = [];
  const colors: number[] = [];
  const grain: number[] = [];
  const wall: number[] = [];
  const indices: number[] = [];

  const isActive = (cx: number, cz: number): boolean =>
    cx >= 0 && cz >= 0 && cx < field.cellsX && cz < field.cellsZ &&
    field.cellActive[cz * field.cellsX + cx] !== 0;

  const nodeX = (ix: number): number => field.originX + ix * MOUNTAIN_STEP;
  const nodeZ = (iz: number): number => field.originZ + iz * MOUNTAIN_STEP;
  const nodeY = (ix: number, iz: number): number =>
    lodHeights.getHeight(field, ix, iz);

  const pushTopVertex = (ix: number, iz: number, y: number): void => {
    positions.push(nodeX(ix), y, nodeZ(iz));
    const fieldIdx = iz * field.cols + ix;
    const albedoOffset = fieldIdx * 4;
    colors.push(
      surface.albedo[albedoOffset],
      surface.albedo[albedoOffset + 1],
      surface.albedo[albedoOffset + 2]
    );
    grain.push(surface.albedo[albedoOffset + 3]);
    wall.push(255);
  };

  const pushWallVertex = (ix: number, iz: number, y: number): void => {
    const wx = nodeX(ix);
    const wz = nodeZ(iz);
    positions.push(wx, y, wz);
    const vertexIndex = grain.length;
    colors.push(0, 0, 0);
    grain.push(0);
    surface.writeWallColor(wx, y, wz, colors, grain, vertexIndex);
    wall.push(255);
  };

  const addWallSegment = (
    ax: number, az: number, bx: number, bz: number
  ): void => {
    const hA = nodeY(ax, az);
    const hB = nodeY(bx, bz);
    const rowCount = Math.max(
      1,
      Math.ceil(Math.max(hA, hB) / SKIRT_ROW_HEIGHT)
    );
    const base = positions.length / 3;
    for (let row = 0; row <= rowCount; row++) {
      const t = row / rowCount;
      const yA = hA * (1 - t);
      const yB = hB * (1 - t);
      if (row === 0) {
        pushTopVertex(ax, az, yA);
        pushTopVertex(bx, bz, yB);
      } else {
        pushWallVertex(ax, az, yA);
        pushWallVertex(bx, bz, yB);
      }
    }
    for (let row = 0; row < rowCount; row++) {
      const a = base + row * 2;
      const b = a + 1;
      const nextA = a + 2;
      const nextB = a + 3;
      indices.push(a, b, nextB, a, nextB, nextA);
    }
  };

  const lx0 = Math.max(0, cellMinX - field.minCellX);
  const lx1 = Math.min(field.cellsX - 1, cellMaxX - field.minCellX);
  const lz0 = Math.max(0, cellMinZ - field.minCellZ);
  const lz1 = Math.min(field.cellsZ - 1, cellMaxZ - field.minCellZ);
  for (let cz = lz0; cz <= lz1; cz++) {
    for (let cx = lx0; cx <= lx1; cx++) {
      if (!isActive(cx, cz)) continue;
      const bx = cx * S;
      const bz = cz * S;

      if (!isActive(cx, cz - 1)) {
        for (let q = 0; q < samplesPerCell; q++) {
          const ax = bx + q * stride;
          addWallSegment(ax, bz, ax + stride, bz);
        }
      }
      if (!isActive(cx, cz + 1)) {
        for (let q = 0; q < samplesPerCell; q++) {
          const ax = bx + S - q * stride;
          addWallSegment(ax, bz + S, ax - stride, bz + S);
        }
      }
      if (!isActive(cx - 1, cz)) {
        for (let q = 0; q < samplesPerCell; q++) {
          const az = bz + S - q * stride;
          addWallSegment(bx, az, bx, az - stride);
        }
      }
      if (!isActive(cx + 1, cz)) {
        for (let q = 0; q < samplesPerCell; q++) {
          const az = bz + q * stride;
          addWallSegment(bx + S, az, bx + S, az + stride);
        }
      }
    }
  }

  if (indices.length === 0) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Uint8BufferAttribute(new Uint8Array(colors), 3, true));
  geo.setAttribute("aGrain", new THREE.Uint8BufferAttribute(new Uint8Array(grain), 1, true));
  geo.setAttribute("aWall", new THREE.Uint8BufferAttribute(new Uint8Array(wall), 1, true));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geo.computeVertexNormals();
  return geo;
}
