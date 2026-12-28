import { DataUtils } from "three";
import {
  LOWLAND_FADE,
  MOUNTAIN_ROCK_DARK_COLOR,
  MOUNTAIN_ROCK_LIGHT_COLOR,
  SNOW_LINE_HALF_RANGE,
  mountainLowlandTop,
  mountainSnowLine
} from "./MountainPalette";
import {
  MOUNTAIN_STEP,
  MountainHeightField,
  writeFieldNormal
} from "./MountainHeightField";
import { valueNoise3D } from "./MountainNoise";

export const CAVITY_SPAN = 4;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge1 <= edge0) return value >= edge1 ? 1 : 0;
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function toByte(value: number): number {
  return Math.round(clamp01(value) * 255);
}

export function computeCavity(field: MountainHeightField): Float32Array {
  const cavity = new Float32Array(field.cols * field.rows);
  updateCavityRect(field, cavity, 0, field.cols - 1, 0, field.rows - 1);
  return cavity;
}

/** Recomputes cavity only for nodes whose +-CAVITY_SPAN neighbourhood changed. */
export function updateCavityRect(
  field: MountainHeightField,
  cavity: Float32Array,
  ix0: number,
  ix1: number,
  iz0: number,
  iz1: number
): void {
  const cols = field.cols;
  const rows = field.rows;
  const heights = field.heights;
  const x0 = Math.max(0, ix0);
  const x1 = Math.min(cols - 1, ix1);
  const z0 = Math.max(0, iz0);
  const z1 = Math.min(rows - 1, iz1);
  if (x0 > x1 || z0 > z1) return;
  for (let iz = z0; iz <= z1; iz++) {
    for (let ix = x0; ix <= x1; ix++) {
      const idx = iz * cols + ix;
      if (field.used[idx] !== 1) {
        cavity[idx] = 0;
        continue;
      }
      let farSum = 0;
      let farCount = 0;
      if (ix >= CAVITY_SPAN) {
        farSum += heights[idx - CAVITY_SPAN];
        farCount++;
      }
      if (ix < cols - CAVITY_SPAN) {
        farSum += heights[idx + CAVITY_SPAN];
        farCount++;
      }
      if (iz >= CAVITY_SPAN) {
        farSum += heights[idx - cols * CAVITY_SPAN];
        farCount++;
      }
      if (iz < rows - CAVITY_SPAN) {
        farSum += heights[idx + cols * CAVITY_SPAN];
        farCount++;
      }
      cavity[idx] =
        farCount > 0 ? clamp01((farSum / farCount - heights[idx]) / 0.8) : 0;
    }
  }
}

function writeRockColor(
  tone: number,
  ore: number,
  out: Uint8Array | number[],
  offset: number
): void {
  const mix = clamp01(tone);
  const dark = MOUNTAIN_ROCK_DARK_COLOR;
  const light = MOUNTAIN_ROCK_LIGHT_COLOR;
  const oreShade = 1 - clamp01(ore) * 0.58;
  out[offset] = toByte((dark.r + (light.r - dark.r) * mix) * oreShade);
  out[offset + 1] = toByte((dark.g + (light.g - dark.g) * mix) * oreShade);
  out[offset + 2] = toByte((dark.b + (light.b - dark.b) * mix) * oreShade);
}

/**
 * CPU bake of the mountain surface at full field resolution.
 * - albedo: linear granite RGB + broad grain (RGBA8), sampled by all LODs.
 * - masks: groundSand, lowlandMask, snowMask, cavity (RGBA8).
 * - normals: full-field normal.xyz + height (RGBA16F), used for LOD-stable shading.
 */
export class MountainSurfacing {
  public cols = 0;
  public rows = 0;
  public albedo = new Uint8Array(0);
  public masks = new Uint8Array(0);
  public normals = new Uint16Array(0);
  private readonly normalScratch = new Float32Array(3);

  private ensureSize(cols: number, rows: number): void {
    if (cols === this.cols && rows === this.rows) return;
    this.cols = cols;
    this.rows = rows;
    const count = cols * rows;
    this.albedo = new Uint8Array(count * 4);
    this.masks = new Uint8Array(count * 4);
    this.normals = new Uint16Array(count * 4);
  }

  public rebuildAll(field: MountainHeightField, cavity: Float32Array): void {
    this.ensureSize(field.cols, field.rows);
    this.bakeRect(field, cavity, 0, field.cols - 1, 0, field.rows - 1);
  }

  public updateRect(
    field: MountainHeightField,
    cavity: Float32Array,
    ix0: number,
    ix1: number,
    iz0: number,
    iz1: number
  ): void {
    if (field.cols !== this.cols || field.rows !== this.rows) {
      this.rebuildAll(field, cavity);
      return;
    }
    const x0 = Math.max(0, ix0);
    const x1 = Math.min(field.cols - 1, ix1);
    const z0 = Math.max(0, iz0);
    const z1 = Math.min(field.rows - 1, iz1);
    if (x0 > x1 || z0 > z1) return;
    this.bakeRect(field, cavity, x0, x1, z0, z1);
  }

  private bakeRect(
    field: MountainHeightField,
    cavity: Float32Array,
    ix0: number,
    ix1: number,
    iz0: number,
    iz1: number
  ): void {
    const cols = field.cols;
    const heights = field.heights;
    const snowLine = mountainSnowLine(field.maxHeight);
    const lowlandTop = mountainLowlandTop(field.maxHeight);
    const scratch = this.normalScratch;
    for (let iz = iz0; iz <= iz1; iz++) {
      const wz = field.originZ + iz * MOUNTAIN_STEP;
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = field.originX + ix * MOUNTAIN_STEP;
        const idx = iz * cols + ix;
        const wy = heights[idx];
        const nLow = valueNoise3D(wx * 0.55 + 3.1, wy * 0.55 + 7.7, wz * 0.55 + 1.3);
        const nMid = valueNoise3D(wx * 1.55 + 9.2, wy * 1.55 + 2.4, wz * 1.55 + 6.8);
        const nFine = valueNoise3D(wx * 4.4 + 4.6, wy * 4.4 + 8.9, wz * 4.4 + 2.7);
        const broadGrain = clamp01(nLow * 0.52 + nMid * 0.30);
        const strata =
          0.5 + 0.5 * Math.sin(wy * 1.15 + (nLow - 0.5) * 4.6 + (nMid - 0.5) * 1.57);
        const cavityValue = cavity[idx];
        const rockTone = clamp01(
          0.18 + strata * 0.34 + broadGrain * 0.48 - cavityValue * 0.42
        );
        const aOff = idx * 4;
        this.albedo[aOff + 3] = toByte(broadGrain);
        writeRockColor(rockTone, field.oreRatio[idx], this.albedo, aOff);

        writeFieldNormal(field, ix, iz, scratch, 0);
        const nx = scratch[0];
        const ny = scratch[1];
        const nz = scratch[2];
        const nOff = idx * 4;
        this.normals[nOff] = DataUtils.toHalfFloat(nx);
        this.normals[nOff + 1] = DataUtils.toHalfFloat(ny);
        this.normals[nOff + 2] = DataUtils.toHalfFloat(nz);
        this.normals[nOff + 3] = DataUtils.toHalfFloat(wy);

        const mOff = idx * 4;
        const flatMask = smoothstep(
          0.728,
          0.822,
          ny + (nLow - 0.5) * 0.10 + (nMid - 0.5) * 0.05
        );
        const lowlandHeight =
          1 -
          smoothstep(
            lowlandTop - 0.6,
            lowlandTop + LOWLAND_FADE,
            wy + (nLow - 0.5) * 0.8
          );
        const lowlandMask =
          flatMask * lowlandHeight * (1 - clamp01(field.rockBase[idx]) * 0.32);
        const snowNoise = nLow * 0.62 + nMid * 0.38;
        const snowEdge =
          snowLine +
          (snowNoise - 0.5) * SNOW_LINE_HALF_RANGE +
          (nFine - 0.5) * 0.22;
        const snowMask = smoothstep(snowEdge - 0.2, snowEdge + 0.75, wy);
        this.masks[mOff] = toByte(field.groundSand[idx]);
        this.masks[mOff + 1] = toByte(lowlandMask);
        this.masks[mOff + 2] = toByte(snowMask);
        this.masks[mOff + 3] = toByte(cavityValue);
      }
    }
  }

  /** Writes a vertical-skirt rock sample in the same linear palette as the surface. */
  public writeWallColor(
    wx: number,
    wy: number,
    wz: number,
    colors: Uint8Array | number[],
    grain: Uint8Array | number[],
    vertexIndex: number
  ): void {
    const nLow = valueNoise3D(wx * 0.55 + 3.1, wy * 0.55 + 7.7, wz * 0.55 + 1.3);
    const nMid = valueNoise3D(wx * 1.55 + 9.2, wy * 1.55 + 2.4, wz * 1.55 + 6.8);
    const broadGrain = clamp01(nLow * 0.52 + nMid * 0.30);
    const strata =
      0.5 + 0.5 * Math.sin(wy * 1.15 + (nLow - 0.5) * 4.6 + (nMid - 0.5) * 1.57);
    const rockTone = clamp01(0.18 + strata * 0.34 + broadGrain * 0.48 - 0.25 * 0.42);
    grain[vertexIndex] = toByte(broadGrain);
    writeRockColor(rockTone, 0, colors, vertexIndex * 3);
  }
}
