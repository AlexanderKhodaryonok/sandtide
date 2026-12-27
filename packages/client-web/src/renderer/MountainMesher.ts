import { BlockType, VoxelGrid, isSolidBlock } from "@sandtide/core-sim";
import * as THREE from "three";
import {
  MOUNTAIN_SAMPLES_PER_CELL,
  MOUNTAIN_STEP,
  MountainHeightField
} from "./MountainHeightField";
import { valueNoise2D } from "./MountainNoise";

// One continuous fine-resolution low-poly mountain mesh: giant warm limestone
// massifs with rounded summits, eroded radial flutes, mossy foothills and snow
// that only caps the highest summit.

const MOUNTAIN_SEED = 0x5a17d1;
const SNOW_CAP_DEPTH = 4.5;
const SNOW_LINE_NOISE = 0.9;
const SNOW_FADE = 0.6;
const SNOW_SLOPE_MIN = 0.62;
const SNOW_SLOPE_FULL = 0.8;

const STONE_LIGHT = new THREE.Color(0x938872);
const STONE_MID = new THREE.Color(0x6c6353);
const STONE_DARK = new THREE.Color(0x312d27);
const MOSS = new THREE.Color(0x505d31);
const SNOW_BRIGHT = new THREE.Color(0xf6f3ea);
const SNOW_SHADOW = new THREE.Color(0xccd9e7);
const ORE_COLOR = new THREE.Color(0x2a2724);
const SUN_DIR = new THREE.Vector3(0.35, 0.8, 0.4).normalize();

const STONE_LIGHT_R = STONE_LIGHT.r;
const STONE_LIGHT_G = STONE_LIGHT.g;
const STONE_LIGHT_B = STONE_LIGHT.b;
const STONE_MID_R = STONE_MID.r;
const STONE_MID_G = STONE_MID.g;
const STONE_MID_B = STONE_MID.b;
const STONE_DARK_R = STONE_DARK.r;
const STONE_DARK_G = STONE_DARK.g;
const STONE_DARK_B = STONE_DARK.b;
const MOSS_R = MOSS.r;
const MOSS_G = MOSS.g;
const MOSS_B = MOSS.b;
const SNOW_BRIGHT_R = SNOW_BRIGHT.r;
const SNOW_BRIGHT_G = SNOW_BRIGHT.g;
const SNOW_BRIGHT_B = SNOW_BRIGHT.b;
const SNOW_SHADOW_R = SNOW_SHADOW.r;
const SNOW_SHADOW_G = SNOW_SHADOW.g;
const SNOW_SHADOW_B = SNOW_SHADOW.b;
const ORE_R = ORE_COLOR.r;
const ORE_G = ORE_COLOR.g;
const ORE_B = ORE_COLOR.b;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function buildTerrainIndices(field: MountainHeightField): Uint32Array {
  const S = MOUNTAIN_SAMPLES_PER_CELL;
  const quadsX = field.cellsX * S;
  const quadsZ = field.cellsZ * S;
  const active = field.cellActive;
  let count = 0;
  for (let qz = 0; qz < quadsZ; qz++) {
    const row = ((qz / S) | 0) * field.cellsX;
    for (let qx = 0; qx < quadsX; qx++) {
      if (active[row + ((qx / S) | 0)] !== 0) count++;
    }
  }
  const indices = new Uint32Array(count * 6);
  const cols = field.cols;
  let ptr = 0;
  for (let qz = 0; qz < quadsZ; qz++) {
    const row = ((qz / S) | 0) * field.cellsX;
    for (let qx = 0; qx < quadsX; qx++) {
      if (active[row + ((qx / S) | 0)] === 0) continue;
      const a = qz * cols + qx;
      const b = a + 1;
      const d = a + cols;
      const c = d + 1;
      // Same diagonal (a-c) as MountainHeightField.sampleHeight.
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = a;
      indices[ptr++] = d;
      indices[ptr++] = c;
    }
  }
  return indices;
}

function paintMountain(
  field: MountainHeightField,
  normals: Float32Array,
  colors: Float32Array
): void {
  const cols = field.cols;
  const rows = field.rows;
  const heights = field.heights;
  const maxHeight = field.maxHeight;
  const lowMossLimit = maxHeight * 0.34;
  const midMossLow = maxHeight * 0.22;
  const midMossHigh = maxHeight * 0.72;

  for (let iz = 0; iz < rows; iz++) {
    const wz = field.originZ + iz * MOUNTAIN_STEP;
    for (let ix = 0; ix < cols; ix++) {
      const idx = iz * cols + ix;
      if (field.used[idx] !== 1) continue;
      const k = idx * 3;
      const wx = field.originX + ix * MOUNTAIN_STEP;
      const wy = heights[idx];
      const nx = normals[k];
      const ny = normals[k + 1];
      const nz = normals[k + 2];

      // Curvature over a one-cell neighbourhood darkens eroded gullies between ribs.
      const span = 4;
      let farSum = 0;
      let farCount = 0;
      if (ix >= span) {
        farSum += heights[idx - span];
        farCount++;
      }
      if (ix < cols - span) {
        farSum += heights[idx + span];
        farCount++;
      }
      if (iz >= span) {
        farSum += heights[idx - cols * span];
        farCount++;
      }
      if (iz < rows - span) {
        farSum += heights[idx + cols * span];
        farCount++;
      }
      const cavity = farCount > 0 ? clamp01((farSum / farCount - wy) / 0.8) : 0;

      const heightTone = smoothstep(1.5, Math.max(4, maxHeight * 0.62), wy);
      let r = STONE_MID_R + (STONE_LIGHT_R - STONE_MID_R) * heightTone;
      let g = STONE_MID_G + (STONE_LIGHT_G - STONE_MID_G) * heightTone;
      let b = STONE_MID_B + (STONE_LIGHT_B - STONE_MID_B) * heightTone;

      const variation =
        0.86 +
        (valueNoise2D(wx * 0.055 + 3.7, wz * 0.055 - 2.1, MOUNTAIN_SEED + 41) * 0.6 +
          valueNoise2D(wx * 0.18 - 6.3, wz * 0.18 + 5.4, MOUNTAIN_SEED + 42) * 0.4) *
          0.24;
      r *= variation;
      g *= variation;
      b *= variation;

      const steep = 1 - smoothstep(0.5, 0.86, ny);
      const lit = smoothstep(-0.15, 0.75, nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z);
      const darkMix = Math.min(0.82, steep * 0.42 + (1 - lit) * 0.34 + cavity * 0.45);
      r += (STONE_DARK_R - r) * darkMix;
      g += (STONE_DARK_G - g) * darkMix;
      b += (STONE_DARK_B - b) * darkMix;

      const ore = field.oreRatio[idx] * 0.68;
      if (ore > 0) {
        r += (ORE_R - r) * ore;
        g += (ORE_G - g) * ore;
        b += (ORE_B - b) * ore;
      }

      const mossNoise =
        valueNoise2D(wx * 0.09 + 5.4, wz * 0.09 - 8.2, MOUNTAIN_SEED + 61) * 0.65 +
        valueNoise2D(wx * 0.24 - 1.7, wz * 0.24 + 4.2, MOUNTAIN_SEED + 62) * 0.35;
      const lowMoss =
        (1 - smoothstep(lowMossLimit * 0.55, lowMossLimit, wy)) *
        smoothstep(0.5, 0.68, mossNoise) *
        smoothstep(0.55, 0.75, ny);
      const ledgeBand =
        smoothstep(midMossLow, midMossLow * 1.6, wy) * (1 - smoothstep(midMossHigh * 0.8, midMossHigh, wy));
      const ledgeMoss =
        ledgeBand * smoothstep(0.66, 0.8, mossNoise) * smoothstep(0.78, 0.9, ny) * 0.55;
      const moss = clamp01(Math.max(lowMoss, ledgeMoss)) * 0.8;
      if (moss > 0) {
        r += (MOSS_R - r) * moss;
        g += (MOSS_G - g) * moss;
        b += (MOSS_B - b) * moss;
      }

      const snowNoise =
        valueNoise2D(wx * 0.075 + 17.3, wz * 0.075 - 9.1, MOUNTAIN_SEED + 71) * 0.65 +
        valueNoise2D(wx * 0.19 + 3.7, wz * 0.19 + 6.1, MOUNTAIN_SEED + 72) * 0.35;
      const snowThreshold = Math.max(4.5, maxHeight - SNOW_CAP_DEPTH) + snowNoise * SNOW_LINE_NOISE;
      const heightSnow = smoothstep(snowThreshold, snowThreshold + SNOW_FADE, wy);
      const slopeSnow = smoothstep(SNOW_SLOPE_MIN, SNOW_SLOPE_FULL, ny);
      const snow = heightSnow * slopeSnow;
      if (snow > 0) {
        const dot = nx * SUN_DIR.x + ny * SUN_DIR.y + nz * SUN_DIR.z;
        const raw = clamp01(dot * 0.5 + 0.5);
        let shade = smoothstep(0.22, 0.84, raw);
        shade = clamp01(shade + (snowNoise - 0.5) * 0.08 - cavity * 0.18);
        const sr = SNOW_SHADOW_R + (SNOW_BRIGHT_R - SNOW_SHADOW_R) * shade;
        const sg = SNOW_SHADOW_G + (SNOW_BRIGHT_G - SNOW_SHADOW_G) * shade;
        const sb = SNOW_SHADOW_B + (SNOW_BRIGHT_B - SNOW_SHADOW_B) * shade;
        r += (sr - r) * snow;
        g += (sg - g) * snow;
        b += (sb - b) * snow;
      }

      colors[k] = r;
      colors[k + 1] = g;
      colors[k + 2] = b;
    }
  }
}

export class MountainMesher {
  public readonly group = new THREE.Group();
  private readonly material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.0
  });

  private mesh: THREE.Mesh | null = null;
  private gridW = 0;
  private gridD = 0;
  private topType: Uint8Array = new Uint8Array(0);
  private topY: Int16Array = new Int16Array(0);
  private field: MountainHeightField | null = null;

  public rebuild(grid: VoxelGrid): void {
    const W = grid.width;
    const D = grid.depth;
    const H = grid.height;
    const total = W * D;
    this.gridW = W;
    this.gridD = D;

    const topType = new Uint8Array(total);
    const topY = new Int16Array(total).fill(-1);
    const groundTopY = new Int16Array(total).fill(-1);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const flat = z * W + x;
        for (let y = H - 1; y >= 0; y--) {
          const bt = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
          if (!isSolidBlock(bt)) continue;
          topY[flat] = y;
          if (bt === BlockType.SlopeRock) topType[flat] = 1;
          else if (bt === BlockType.CliffRock) topType[flat] = 2;
          else groundTopY[flat] = y;
          break;
        }
      }
    }
    this.topType = topType;
    this.topY = topY;

    const field = MountainHeightField.build(grid, topType, topY, groundTopY);
    this.field = field;
    if (field === null) {
      this.setGeometry(null);
      return;
    }

    const nodeCount = field.heights.length;
    const positions = new Float32Array(nodeCount * 3);
    const cols = field.cols;
    const rows = field.rows;
    for (let iz = 0; iz < rows; iz++) {
      const wz = field.originZ + iz * MOUNTAIN_STEP;
      for (let ix = 0; ix < cols; ix++) {
        const idx = iz * cols + ix;
        const k = idx * 3;
        positions[k] = field.originX + ix * MOUNTAIN_STEP;
        positions[k + 1] = field.heights[idx];
        positions[k + 2] = wz;
      }
    }
    const indices = buildTerrainIndices(field);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeVertexNormals();

    const colors = new Float32Array(nodeCount * 3);
    const normalAttr = geo.getAttribute("normal") as THREE.BufferAttribute;
    paintMountain(field, normalAttr.array as Float32Array, colors);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    this.setGeometry(geo);
  }

  /** Rendered mountain surface height on SlopeRock, or NaN elsewhere. */
  public sampleHeight(wx: number, wz: number): number {
    const x = Math.floor(wx + 0.5);
    const z = Math.floor(wz + 0.5);
    if (x < 0 || z < 0 || x >= this.gridW || z >= this.gridD) return NaN;
    const flat = z * this.gridW + x;
    if (this.topType[flat] !== 1 || this.field === null) return NaN;
    return this.field.sampleHeight(wx, wz);
  }

  private setGeometry(geo: THREE.BufferGeometry | null): void {
    if (this.mesh === null) {
      if (geo === null) return;
      this.mesh = new THREE.Mesh(geo, this.material);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.group.add(this.mesh);
      return;
    }
    this.mesh.geometry.dispose();
    if (geo === null) {
      this.mesh.geometry = new THREE.BufferGeometry();
      this.mesh.visible = false;
    } else {
      this.mesh.geometry = geo;
      this.mesh.visible = true;
    }
  }

  public dispose(): void {
    if (this.mesh !== null) {
      this.group.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    this.material.dispose();
  }
}
