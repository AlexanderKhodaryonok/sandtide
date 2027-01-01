import { integerHash2 } from "@sandtide/core-sim";
import terrainConfig from "../../../shared-data/terrain.json";
import * as THREE from "three";

export type MountainSurface = "topSlope" | "topCliff" | "wall";

const TEXTURE_SIZE = 512;
const SNOW_MIN_Y = (terrainConfig.mountain as { snowMinSurfaceY: number }).snowMinSurfaceY;
const TAU = Math.PI * 2;

const LOW_ROCK = new THREE.Color(0xbc9a6d);
const MID_ROCK = new THREE.Color(0xa89d89);
const HIGH_ROCK = new THREE.Color(0xcac4b6);
const DARK_ROCK = new THREE.Color(0x756a5b);
const MOSS_GREEN = new THREE.Color(0x687e42);
const MOSS_DRY = new THREE.Color(0x92945c);
const SNOW_LIGHT = new THREE.Color(0xedf1f2);
const SNOW_SHADE = new THREE.Color(0xc8d2d7);
const TURF_GREEN = new THREE.Color(0x66b247);
const MOSS_TONE = new THREE.Color();
const SNOW_TONE = new THREE.Color();

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = integerHash2(ix, iz, seed);
  const b = integerHash2(ix + 1, iz, seed);
  const c = integerHash2(ix, iz + 1, seed);
  const d = integerHash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Smooth value noise that wraps every `period` cells, so the rock texture tiles. */
function tileNoise(
  u: number, v: number, cellX: number, cellY: number, seed: number
): number {
  const gx = u / cellX;
  const gy = v / cellY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = smooth(gx - ix);
  const fy = smooth(gy - iy);
  const px = Math.max(1, Math.round(TEXTURE_SIZE / cellX));
  const py = Math.max(1, Math.round(TEXTURE_SIZE / cellY));
  const wrap = (a: number, p: number): number => ((a % p) + p) % p;
  const h = (ax: number, ay: number): number =>
    integerHash2(wrap(ax, px), wrap(ay, py), seed);
  const a = h(ix, iy);
  const b = h(ix + 1, iy);
  const c = h(ix, iy + 1);
  const d = h(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

interface RockTextures {
  readonly albedo: THREE.CanvasTexture;
  readonly normal: THREE.CanvasTexture;
}

function createRockTextures(): RockTextures {
  const S = TEXTURE_SIZE;
  const height = new Float32Array(S * S);
  const crack = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    const warp = (tileNoise(0, y, 1, 64, 337) - 0.5) * 70;
    for (let x = 0; x < S; x++) {
      const wy = (((y + warp) % S) + S) % S;
      const broad = tileNoise(x, y, 64, 64, 301);
      const mottled = tileNoise(x, y, 32, 32, 359);
      const stretched = tileNoise(x, wy, 128, 32, 409);
      const grain = tileNoise(x, y, 8, 8, 613);
      const fine = integerHash2(x, y, 733);
      const veinNoise = tileNoise(x, y, 64, 32, 907);
      const fissure = Math.max(0, 1 - Math.abs(veinNoise - 0.5) * 26);
      const smallVein = tileNoise(x, y, 32, 16, 941);
      const hairline = Math.max(0, 1 - Math.abs(smallVein - 0.5) * 34);
      const c = clamp01(fissure * 0.85 + hairline * 0.35) * (0.5 + 0.5 * broad);
      const h = broad * 0.24 + mottled * 0.26 + stretched * 0.14 + grain * 0.13 +
        fine * 0.08 - c * 0.3;
      height[y * S + x] = h;
      crack[y * S + x] = c;
    }
  }
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < height.length; i++) {
    if (height[i] < minH) minH = height[i];
    if (height[i] > maxH) maxH = height[i];
  }
  const range = maxH - minH || 1;
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - minH) / range;

  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = albedoCanvas.height = S;
  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = normalCanvas.height = S;
  const actx = albedoCanvas.getContext("2d")!;
  const nctx = normalCanvas.getContext("2d")!;
  const aimg = actx.createImageData(S, S);
  const nimg = nctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    const up = ((y + S - 1) % S) * S;
    const down = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const o = i * 4;
      const h = height[i];
      const c = crack[i];
      const warmth = tileNoise(x, y, 128, 128, 1013);
      const grain = 0.955 + (integerHash2(x, y, 1117) - 0.5) * 0.07;
      const value = (0.84 + h * 0.16) * (1 - c * 0.34) * grain;
      const r = clamp01(value * (1.0 + (warmth - 0.5) * 0.06));
      const g = clamp01(value * (0.99 + (warmth - 0.5) * 0.015));
      const b = clamp01(value * (0.965 - (warmth - 0.5) * 0.045));
      aimg.data[o] = Math.round(r * 255);
      aimg.data[o + 1] = Math.round(g * 255);
      aimg.data[o + 2] = Math.round(b * 255);
      aimg.data[o + 3] = 255;

      const hl = height[y * S + ((x + S - 1) % S)];
      const hr = height[y * S + ((x + 1) % S)];
      const hu = height[up + x];
      const hd = height[down + x];
      const nx = -(hr - hl) * 2.4;
      const ny = -(hd - hu) * 2.4;
      const inv = 1 / Math.sqrt(4 + nx * nx + ny * ny);
      nimg.data[o] = (nx * inv * 0.5 + 0.5) * 255;
      nimg.data[o + 1] = (ny * inv * 0.5 + 0.5) * 255;
      nimg.data[o + 2] = (2 * inv * 0.5 + 0.5) * 255;
      nimg.data[o + 3] = 255;
    }
  }
  actx.putImageData(aimg, 0, 0);
  nctx.putImageData(nimg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = 4;
  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 4;
  return { albedo, normal };
}

export class MountainRockMaterial {
  public readonly material: THREE.MeshStandardMaterial;
  private readonly textures: RockTextures;

  constructor() {
    this.textures = createRockTextures();
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.textures.albedo,
      normalMap: this.textures.normal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.94,
      metalness: 0
    });
  }

  public dispose(): void {
    this.material.dispose();
    this.textures.albedo.dispose();
    this.textures.normal.dispose();
  }
}

/**
 * Paints one rock vertex in linear colour space. Macro strata and moss live here;
 * fine grain comes from the shared tiling texture, so no procedural shader is needed.
 */
export function mountainVertexColor(
  out: THREE.Color,
  x: number, y: number, z: number,
  surface: MountainSurface,
  turf = 0
): void {
  const t = clamp01((y - 1.5) / 14.0);
  if (t < 0.45) out.copy(LOW_ROCK).lerp(MID_ROCK, t / 0.45);
  else out.copy(MID_ROCK).lerp(HIGH_ROCK, (t - 0.45) / 0.55);

  const warp = valueNoise(x * 0.075, z * 0.075, 17) * 2.4 +
    valueNoise(x * 0.21, z * 0.21, 43) * 0.9;
  const band = Math.sin(y * 2.05 + warp) * 0.5 + 0.5;
  const band2 = Math.sin(y * 5.4 + warp * 1.7 + 0.8) * 0.5 + 0.5;
  const streak = band * 0.68 + band2 * 0.32;
  if (surface === "wall") out.lerp(HIGH_ROCK, 0.12);
  out.lerp(DARK_ROCK, (1 - streak) * (surface === "wall" ? 0.27 : 0.13));

  const blotch = valueNoise(x * 0.19, z * 0.19, 79) * 0.62 +
    valueNoise(x * 0.47, z * 0.47, 131) * 0.38;
  if (surface === "wall") {
    out.lerp(DARK_ROCK, 0.01 + (1 - blotch) * 0.05);
  } else {
    const patch = clamp01((blotch - 0.36) * 2.4);
    const lowland = clamp01((2.7 - y) / 1.1);
    const cliffMoss = Math.max(0.34, clamp01((11.5 - y) / 5) * 0.32);
    const moss = Math.max(
      lowland * (surface === "topSlope" ? 0.9 : 0.82),
      patch * (surface === "topSlope" ? 0.5 : cliffMoss)
    );
    if (moss > 0) {
      MOSS_TONE.copy(MOSS_GREEN).lerp(MOSS_DRY, valueNoise(x * 0.11, z * 0.11, 191));
      out.lerp(MOSS_TONE, Math.min(0.82, moss));
    }
  }

  if (turf > 0) out.lerp(TURF_GREEN, Math.min(0.94, turf));

  if (y > SNOW_MIN_Y - 0.6) {
    const snowNoise = valueNoise(x * 0.27, z * 0.27, 251) * 0.55 +
      valueNoise(x * 0.63, z * 0.63, 277) * 0.45;
    const threshold = surface === "wall" ? SNOW_MIN_Y + 0.35 : SNOW_MIN_Y - 0.35;
    const snow = clamp01((y - threshold + (snowNoise - 0.5) * 0.9) / 0.85);
    if (snow > 0) {
      SNOW_TONE.copy(SNOW_SHADE).lerp(SNOW_LIGHT, clamp01(snowNoise * 1.25));
      if (surface === "wall") SNOW_TONE.lerp(MID_ROCK, 0.18);
      out.lerp(SNOW_TONE, snow);
    }
  }
}
