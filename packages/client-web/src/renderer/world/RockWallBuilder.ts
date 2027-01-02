import * as THREE from "three";
import type { RockMeshBuffers } from "./RockChunkBuilder";
import { RockCellKind, RockField } from "./RockField";
import { rockVertexColor } from "./RockMaterial";
import { rockValueNoise } from "./RockNoise";

const WALL_UV_SCALE = 0.32;
const CLIFF_RECESS = 0.1;
const SLOPE_RECESS = 0.07;
const SKIRT_DEPTH = 4.0;
const WALL_BASE_TUCK = 0.24;

const SIDE_DX = [1, -1, 0, 0];
const SIDE_DZ = [0, 0, 1, -1];
const SIDE_OUT_X = [1, -1, 0, 0];
const SIDE_OUT_Z = [0, 0, 1, -1];

const tmpColor = new THREE.Color();

/** Side wall between a rock cell top and a lower neighbour, with a buried skirt. */
export function addRockWall(
  b: RockMeshBuffers,
  field: RockField,
  x: number, z: number,
  kind: RockCellKind,
  side: number
): void {
  const nx = x + SIDE_DX[side];
  const nz = z + SIDE_DZ[side];
  const nKind = field.kindAt(nx, nz);
  const sides: readonly [number, number, number, number][] = [
    [x + 1, z + 1, x + 1, z], // east: south -> north
    [x, z, x, z + 1], // west: north -> south
    [x, z + 1, x + 1, z + 1], // south: west -> east
    [x + 1, z, x, z] // north: east -> west
  ];
  const spec = sides[side];
  const c0x = spec[0];
  const c0z = spec[1];
  const c1x = spec[2];
  const c1z = spec[3];
  const top0 = field.cornerTopAt(x, z, kind, c0x, c0z);
  const top1 = field.cornerTopAt(x, z, kind, c1x, c1z);
  const n0 = field.neighborTop(nx, nz, c0x, c0z);
  const n1 = field.neighborTop(nx, nz, c1x, c1z);
  if (nKind !== RockCellKind.None && top0 <= n0 + 0.01 && top1 <= n1 + 0.01) return;

  const outX = SIDE_OUT_X[side];
  const outZ = SIDE_OUT_Z[side];
  let base0 = Math.min(n0, top0) - WALL_BASE_TUCK;
  let base1 = Math.min(n1, top1) - WALL_BASE_TUCK;
  let skirt = false;
  if (nKind === RockCellKind.None && top0 <= n0 + 0.02 && top1 <= n1 + 0.02) {
    // Same-level outer rim: a short rock/soil skirt hides any seam with the
    // surrounding grass or sand.
    base0 = top0 - SKIRT_DEPTH;
    base1 = top1 - SKIRT_DEPTH;
    skirt = true;
  }
  const heightA = top0 - base0;
  const heightB = top1 - base1;
  const maxHeight = Math.max(heightA, heightB);
  if (maxHeight <= 0.05) return;

  const segX = kind === RockCellKind.Cliff && !skirt ? 2 : maxHeight >= 1.6 ? 2 : 1;
  const segY = Math.max(1, Math.min(16, Math.ceil(maxHeight / (skirt ? 0.85 : 0.8))));
  const recessMax = skirt ? 0 : kind === RockCellKind.Cliff ? CLIFF_RECESS : SLOPE_RECESS;
  const startWX = c0x - 0.5;
  const startWZ = c0z - 0.5;
  const endWX = c1x - 0.5;
  const endWZ = c1z - 0.5;
  const edgeDX = endWX - startWX;
  const edgeDZ = endWZ - startWZ;
  const cols = segX + 1;
  const rows = segY + 1;
  const nodeBase = b.positions.length / 3;
  const nodeX = new Float32Array(cols * rows);
  const nodeY = new Float32Array(cols * rows);
  const nodeZ = new Float32Array(cols * rows);
  const horizontal = new Float32Array(cols);

  for (let u = 0; u < cols; u++) {
    const t = u / segX;
    const px = startWX + edgeDX * t;
    const pz = startWZ + edgeDZ * t;
    horizontal[u] = (side < 2 ? pz : px) * WALL_UV_SCALE;
  }
  for (let v = 0; v < rows; v++) {
    const s = v / segY;
    for (let u = 0; u < cols; u++) {
      const t = u / segX;
      const px = startWX + edgeDX * t;
      const pz = startWZ + edgeDZ * t;
      const top = kind === RockCellKind.Cliff && !skirt
        ? field.cliffHeightAt(px, pz)
        : top0 + (top1 - top0) * t;
      const base = base0 + (base1 - base0) * t;
      const y = base + (top - base) * s;
      let recess = 0;
      if (recessMax > 0) {
        const wobble = rockValueNoise(
          px * 0.47 + pz * 0.31, y * 0.58 + x * 0.13, 521
        );
        const ripple = 0.55 + 0.45 * wobble;
        recess = recessMax * Math.sin(Math.PI * s) * Math.sin(Math.PI * t) * ripple;
      }
      const localX = px - outX * recess;
      const localZ = pz - outZ * recess;
      const node = v * cols + u;
      nodeX[node] = localX;
      nodeY[node] = y;
      nodeZ[node] = localZ;
      b.positions.push(localX, y, localZ);
      b.uvs.push(horizontal[u] + (recess > 0 ? 0.009 : 0), y * WALL_UV_SCALE);
      rockVertexColor(tmpColor, localX, y, localZ, "wall");
      if (skirt) tmpColor.multiplyScalar(0.82);
      b.colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
      b.normals.push(outX, 0, outZ);
    }
  }

  for (let v = 0; v < rows; v++) {
    for (let u = 0; u < cols; u++) {
      const left = v * cols + Math.max(0, u - 1);
      const right = v * cols + Math.min(cols - 1, u + 1);
      const down = Math.max(0, v - 1) * cols + u;
      const up = Math.min(rows - 1, v + 1) * cols + u;
      const ux = nodeX[right] - nodeX[left];
      const uy = nodeY[right] - nodeY[left];
      const uz = nodeZ[right] - nodeZ[left];
      const vx = nodeX[up] - nodeX[down];
      const vy = nodeY[up] - nodeY[down];
      const vz = nodeZ[up] - nodeZ[down];
      let nxOut = uy * vz - uz * vy;
      let nyOut = uz * vx - ux * vz;
      let nzOut = ux * vy - uy * vx;
      let len = Math.sqrt(nxOut * nxOut + nyOut * nyOut + nzOut * nzOut);
      if (len < 1e-5 || nxOut * outX + nzOut * outZ < 0) {
        nxOut = outX;
        nyOut = 0;
        nzOut = outZ;
        len = 1;
      }
      const vi = nodeBase + v * cols + u;
      b.normals[vi * 3] = nxOut / len;
      b.normals[vi * 3 + 1] = nyOut / len;
      b.normals[vi * 3 + 2] = nzOut / len;
    }
  }

  for (let u = 0; u < segX; u++) {
    for (let v = 0; v < segY; v++) {
      const bl = nodeBase + v * cols + u;
      const br = bl + 1;
      const tl = bl + cols;
      const tr = tl + 1;
      b.indices.push(bl, br, tr, bl, tr, tl);
    }
  }
}
