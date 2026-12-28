import * as THREE from "three";
import {
  MOUNTAIN_SAMPLES_PER_CELL,
  MOUNTAIN_STEP,
  MountainHeightField
} from "./MountainHeightField";

const SKIRT_BOTTOM_Y = 0;

/**
 * Vertical rock apron around the outer rim of the rendered mountain footprint.
 * Its top follows the (slightly tucked-under) surface edge and its bottom reaches
 * Y = 0 below both grass and sand, closing the gap where water used to show through.
 * When a logical cell range is supplied only walls belonging to those cells are built,
 * which lets MountainMesher generate chunks independently. `samplesPerCell` matches the
 * chunk's render LOD so its wall segments connect to the coarser surface nodes.
 */
export function buildMountainSkirtGeometry(
  field: MountainHeightField,
  cellMinX: number = field.minCellX,
  cellMaxX: number = field.minCellX + field.cellsX - 1,
  cellMinZ: number = field.minCellZ,
  cellMaxZ: number = field.minCellZ + field.cellsZ - 1,
  samplesPerCell: number = MOUNTAIN_SAMPLES_PER_CELL
): THREE.BufferGeometry | null {
  const S = MOUNTAIN_SAMPLES_PER_CELL;
  const stride = S / samplesPerCell;
  const positions: number[] = [];
  const ground: number[] = [];
  const rock: number[] = [];
  const ore: number[] = [];
  const cavity: number[] = [];
  const wall: number[] = [];
  const indices: number[] = [];

  const isActive = (cx: number, cz: number): boolean =>
    cx >= 0 && cz >= 0 && cx < field.cellsX && cz < field.cellsZ &&
    field.cellActive[cz * field.cellsX + cx] !== 0;

  const nodeX = (ix: number): number => field.originX + ix * MOUNTAIN_STEP;
  const nodeZ = (iz: number): number => field.originZ + iz * MOUNTAIN_STEP;
  const nodeY = (ix: number, iz: number): number => field.heights[iz * field.cols + ix];

  const addWallSegment = (
    ax: number, az: number, bx: number, bz: number
  ): void => {
    const hA = nodeY(ax, az);
    const hB = nodeY(bx, bz);
    const base = positions.length / 3;
    positions.push(
      nodeX(ax), hA, nodeZ(az),
      nodeX(bx), hB, nodeZ(bz),
      nodeX(bx), SKIRT_BOTTOM_Y, nodeZ(bz),
      nodeX(ax), SKIRT_BOTTOM_Y, nodeZ(az)
    );
    // Walls are rock regardless of the ground type at their foot.
    for (let i = 0; i < 4; i++) {
      ground.push(0);
      rock.push(1);
      ore.push(0);
      cavity.push(0.25);
      wall.push(1);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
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
  geo.setAttribute("aGround", new THREE.Float32BufferAttribute(ground, 1));
  geo.setAttribute("aRock", new THREE.Float32BufferAttribute(rock, 1));
  geo.setAttribute("aOre", new THREE.Float32BufferAttribute(ore, 1));
  geo.setAttribute("aCavity", new THREE.Float32BufferAttribute(cavity, 1));
  geo.setAttribute("aWall", new THREE.Float32BufferAttribute(wall, 1));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geo.computeVertexNormals();
  return geo;
}
