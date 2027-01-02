import * as THREE from "three";
import { CHUNK_SIZE } from "../ChunkGrid";
import { RockCellKind, RockField } from "./RockField";
import { rockVertexColor } from "./RockMaterial";
import { addRockWall } from "./RockWallBuilder";

const TOP_UV_SCALE = 0.34;
const CLIFF_SUBDIV = 2;
const NODE_SPACING = 0.5;

export interface RockMeshBuffers {
  readonly positions: number[];
  readonly normals: number[];
  readonly colors: number[];
  readonly uvs: number[];
  readonly indices: number[];
}

export function makeRockBuffers(): RockMeshBuffers {
  return { positions: [], normals: [], colors: [], uvs: [], indices: [] };
}

const tmpColor = new THREE.Color();

/** Flat, exact-height top of a walkable rock terrace cell. */
function addFlatTop(b: RockMeshBuffers, field: RockField, x: number, z: number): void {
  const base = b.positions.length / 3;
  const wx = x - 0.5;
  const wz = z - 0.5;
  const h = field.flatTopAt(x, z);
  const corners: readonly [number, number][] = [
    [wx, wz], [wx + 1, wz], [wx + 1, wz + 1], [wx, wz + 1]
  ];
  const turf = field.greenFadeAt(x, z);
  for (let c = 0; c < 4; c++) {
    const px = corners[c][0];
    const pz = corners[c][1];
    b.positions.push(px, h, pz);
    b.normals.push(0, 1, 0);
    b.uvs.push(px * TOP_UV_SCALE, pz * TOP_UV_SCALE);
    rockVertexColor(tmpColor, px, h, pz, "topSlope", turf);
    b.colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
  }
  // A=0 (north-west), B=1 (north-east), C=2 (south-east), D=3 (south-west).
  b.indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
}

/** Sculpted, triangulated cliff cap: 2 x 2 sub-quads per grid cell. */
function addCliffTop(b: RockMeshBuffers, field: RockField, x: number, z: number): void {
  const nodes = CLIFF_SUBDIV + 1;
  const base = b.positions.length / 3;
  const heights = new Float32Array(nodes * nodes);
  const wxs = new Float32Array(nodes);
  const wzs = new Float32Array(nodes);
  for (let i = 0; i < nodes; i++) {
    wxs[i] = x - 0.5 + i * NODE_SPACING;
    wzs[i] = z - 0.5 + i * NODE_SPACING;
  }
  for (let iz = 0; iz < nodes; iz++) {
    for (let ix = 0; ix < nodes; ix++) {
      heights[iz * nodes + ix] = field.cliffHeightAt(wxs[ix], wzs[iz]);
    }
  }
  for (let iz = 0; iz < nodes; iz++) {
    for (let ix = 0; ix < nodes; ix++) {
      const hL = heights[iz * nodes + Math.max(0, ix - 1)];
      const hR = heights[iz * nodes + Math.min(nodes - 1, ix + 1)];
      const hU = heights[Math.max(0, iz - 1) * nodes + ix];
      const hD = heights[Math.min(nodes - 1, iz + 1) * nodes + ix];
      const spanX = Math.min(nodes - 1, ix + 1) - Math.max(0, ix - 1);
      const spanZ = Math.min(nodes - 1, iz + 1) - Math.max(0, iz - 1);
      const gx = (hR - hL) / (spanX * NODE_SPACING);
      const gz = (hD - hU) / (spanZ * NODE_SPACING);
      const inv = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
      const px = wxs[ix];
      const pz = wzs[iz];
      const h = heights[iz * nodes + ix];
      b.positions.push(px, h, pz);
      b.normals.push(-gx * inv, inv, -gz * inv);
      b.uvs.push(px * TOP_UV_SCALE, pz * TOP_UV_SCALE);
      rockVertexColor(tmpColor, px, h, pz, "topCliff");
      b.colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }
  for (let iz = 0; iz < CLIFF_SUBDIV; iz++) {
    for (let ix = 0; ix < CLIFF_SUBDIV; ix++) {
      const a = base + iz * nodes + ix;
      const bb = a + 1;
      const d = a + nodes;
      const c = d + 1;
      b.indices.push(a, d, bb, bb, d, c);
    }
  }
}

export function buildRockChunk(
  field: RockField, cx: number, cz: number
): THREE.BufferGeometry | null {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  const x1 = Math.min(field.width - 1, x0 + CHUNK_SIZE - 1);
  const z1 = Math.min(field.depth - 1, z0 + CHUNK_SIZE - 1);
  const b = makeRockBuffers();
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const kind = field.kindAt(x, z);
      if (kind === RockCellKind.None) continue;
      if (kind === RockCellKind.Cliff) addCliffTop(b, field, x, z);
      else addFlatTop(b, field, x, z);
      for (let side = 0; side < 4; side++) addRockWall(b, field, x, z, kind, side);
    }
  }
  if (b.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(b.positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(b.colors, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uvs, 2));
  geo.setIndex(b.indices);
  geo.computeBoundingSphere();
  return geo;
}
