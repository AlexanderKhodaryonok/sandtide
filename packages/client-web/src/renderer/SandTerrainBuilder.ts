import { BlockType, isSlopeOrCliffBlock, isSolidBlock, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import type { SurfaceProbe } from "./SurfaceProbe";

// Heightfield sand mesher: every column's top is bevelled with a rounded shoulder inside
// its footprint, coastlines erode smoothly into the sea, and height steps become steep
// sand banks instead of cubes. Samples are shared on a fine grid so normals stay smooth.

const MAX_SAMPLES = 6; // samples per cell edge, at most
const TARGET_SPAN = 800; // finest mesh edge in samples; larger islands sample coarser
const SHOULDER_RADIUS = 0.34; // cells
const SHOULDER_POWER = 2.0;
const HEIGHT_MIN = -0.8;
const PAD_CELLS = 2;
const WATER_TOP_Y = 0.36; // matches the visual sea surface in VoxelScene
const UV_SCALE = 0.42;

const DRY_COLOR = new THREE.Color(0xf2e0b3);
const WET_COLOR = new THREE.Color(0xc79a55);
const GRASS_COLOR = new THREE.Color(0x58a13c);
const GRASS_HIGH_COLOR = new THREE.Color(0x4b8f3f);
const ROCK_COLOR = new THREE.Color(0x757e88);

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function makeSandTextures(): { albedo: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const SIZE = 256;
  const height = new Float32Array(SIZE * SIZE);
  const octaves: readonly [number, number, number][] = [
    [8, 0.4, 101],
    [16, 0.26, 211],
    [32, 0.2, 307],
    [64, 0.14, 409]
  ];
  for (const [grid, amp, seed] of octaves) {
    const lattice = new Float32Array(grid * grid);
    for (let z = 0; z < grid; z++) {
      for (let x = 0; x < grid; x++) lattice[z * grid + x] = hash2(x, z, seed);
    }
    for (let y = 0; y < SIZE; y++) {
      const fy = (y / SIZE) * grid;
      let y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      y0 %= grid;
      const y1 = (y0 + 1) % grid;
      for (let x = 0; x < SIZE; x++) {
        const fx = (x / SIZE) * grid;
        let x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        x0 %= grid;
        const x1 = (x0 + 1) % grid;
        const a = lattice[y0 * grid + x0];
        const b = lattice[y0 * grid + x1];
        const c = lattice[y1 * grid + x0];
        const d = lattice[y1 * grid + x1];
        height[y * SIZE + x] += (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * amp;
      }
    }
  }
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < height.length; i++) {
    const x = i % SIZE;
    const y = (i / SIZE) | 0;
    const g = hash2(x, y, 977);
    let h = height[i] + (g - 0.5) * 0.18;
    const sp = hash2(x, y, 1301);
    if (sp > 0.95) h += 0.2;
    else if (sp < 0.05) h -= 0.2;
    const pebble = hash2(x, y, 1777);
    if (pebble < 0.018) h -= 0.55;
    height[i] = h;
    if (h < min) min = h;
    if (h > max) max = h;
  }
  const range = max - min || 1;
  for (let i = 0; i < height.length; i++) height[i] = (height[i] - min) / range;

  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = albedoCanvas.height = SIZE;
  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = normalCanvas.height = SIZE;
  const actx = albedoCanvas.getContext("2d")!;
  const nctx = normalCanvas.getContext("2d")!;
  const aimg = actx.createImageData(SIZE, SIZE);
  const nimg = nctx.createImageData(SIZE, SIZE);
  const strength = 2.8;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const h = height[y * SIZE + x];
      const v = Math.min(1, 0.8 + h * 0.28);
      aimg.data[i] = Math.min(255, v * 255 * 1.02);
      aimg.data[i + 1] = Math.min(255, v * 255);
      aimg.data[i + 2] = Math.min(255, v * 255 * 0.95);
      aimg.data[i + 3] = 255;

      const hl = height[y * SIZE + ((x + SIZE - 1) % SIZE)];
      const hr = height[y * SIZE + ((x + 1) % SIZE)];
      const hu = height[((y + SIZE - 1) % SIZE) * SIZE + x];
      const hd = height[((y + 1) % SIZE) * SIZE + x];
      const nx = -(hr - hl) * strength;
      const ny = -(hd - hu) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nimg.data[i] = (nx * inv * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = (1 * inv * 0.5 + 0.5) * 255;
      nimg.data[i + 3] = 255;
    }
  }
  actx.putImageData(aimg, 0, 0);
  nctx.putImageData(nimg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = 4;
  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 4;
  return { albedo, normal };
}

export class SandTerrainBuilder {
  public readonly group = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly albedo: THREE.CanvasTexture;
  private readonly normal: THREE.CanvasTexture;
  private sandMesh: THREE.Mesh | null = null;
  private heightField: Float32Array | null = null;
  private fieldActive: Uint8Array | null = null;
  private readonly sampleScratch: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private fieldSx = 0;
  private fieldSz = 0;
  private fieldN = MAX_SAMPLES;
  private fieldX0 = 0;
  private fieldZ0 = 0;

  constructor() {
    const textures = makeSandTextures();
    this.albedo = textures.albedo;
    this.normal = textures.normal;
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.albedo,
      normalMap: this.normal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.0
    });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aWetness;\nvarying float vWetness;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWetness = aWetness;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vWetness;")
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.32, clamp(vWetness, 0.0, 1.0) * 0.9);"
        );
    };
    this.material.customProgramCacheKey = () => "sand-terrain-v1";
  }

  public rebuildMesh(grid: VoxelGrid): void {
    const W = grid.width;
    const D = grid.depth;
    const H = grid.height;
    const total = W * D;
    const colTop = new Int16Array(total);
    const colType = new Uint8Array(total);
    const colWet = new Float32Array(total);
    const colR = new Float32Array(total);
    const colG = new Float32Array(total);
    const colB = new Float32Array(total);
    const tmpCellColor = new THREE.Color();

    let minX = W;
    let maxX = -1;
    let minZ = D;
    let maxZ = -1;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        let top = 0;
        let type = 0;
        let solidTop = 0;
        let surfaceType = 0;
        for (let y = H - 1; y >= 0; y--) {
          const bt = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
          if (!isSolidBlock(bt)) continue;
          if (solidTop === 0) {
            solidTop = y + 1;
            surfaceType = bt;
          }
          // Mountain rock is drawn by MountainMesher; the smooth terrain stays flat
          // underneath it instead of climbing into ramps beside the cliffs.
          if (!isSlopeOrCliffBlock(bt) && top === 0) {
            top = y + 1;
            type = bt;
          }
          if (top > 0 && solidTop > 0) break;
        }
        const ci = z * W + x;
        colTop[ci] = top;
        colType[ci] = type;
        if (top > 0) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
          colWet[ci] =
            type === BlockType.WetSand ? 1 :
            type === BlockType.DrySand ? 0 :
            type === BlockType.GrassSoil ? 0.25 : 0.5;
        } else {
          colWet[ci] = grid.seaMask[ci] === 1 ? 1 : 0.35;
        }

        const topY = solidTop > 0 ? solidTop - 1 : -1;
        const surface = surfaceType as BlockType;
        if (surface === BlockType.WetSand) {
          tmpCellColor.copy(WET_COLOR);
        } else if (surface === BlockType.DrySand) {
          tmpCellColor.copy(DRY_COLOR);
        } else if (surface === BlockType.GrassSoil) {
          const high = Math.max(0, Math.min(1, (topY - 1) / 4));
          tmpCellColor.copy(GRASS_COLOR).lerp(GRASS_HIGH_COLOR, high * 0.55);
          tmpCellColor.lerp(ROCK_COLOR, high * 0.22);
        } else if (isSlopeOrCliffBlock(surface)) {
          const lift = Math.max(0, Math.min(1, topY / 5));
          tmpCellColor.copy(ROCK_COLOR).multiplyScalar(0.9 + lift * 0.16);
        } else {
          tmpCellColor.copy(WET_COLOR);
        }
        colR[ci] = tmpCellColor.r;
        colG[ci] = tmpCellColor.g;
        colB[ci] = tmpCellColor.b;
      }
    }
    if (maxX < minX) {
      this.setMeshGeometry(this.sandMesh, null);
      this.clearHeightField();
      return;
    }

    const nearTerrain = new Uint8Array(total);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const ci = z * W + x;
        const type = colType[ci] as BlockType;
        const smoothGround =
          type === BlockType.DrySand || type === BlockType.WetSand || type === BlockType.GrassSoil;
        if (colTop[ci] === 0 || !smoothGround) continue;
        for (let dz = -PAD_CELLS; dz <= PAD_CELLS; dz++) {
          for (let dx = -PAD_CELLS; dx <= PAD_CELLS; dx++) {
            const nx = x + dx;
            const nz = z + dz;
            if (nx >= 0 && nx < W && nz >= 0 && nz < D) nearTerrain[nz * W + nx] = 1;
          }
        }
      }
    }

    const bx0 = Math.max(0, minX - PAD_CELLS);
    const bx1 = Math.min(W - 1, maxX + PAD_CELLS);
    const bz0 = Math.max(0, minZ - PAD_CELLS);
    const bz1 = Math.min(D - 1, maxZ + PAD_CELLS);
    const extent = Math.max(bx1 - bx0 + 1, bz1 - bz0 + 1);
    const N = Math.max(1, Math.min(MAX_SAMPLES, Math.round(TARGET_SPAN / extent)));
    this.fieldN = N;
    const sx = (bx1 - bx0 + 1) * N + 1;
    const sz = (bz1 - bz0 + 1) * N + 1;
    const wx0 = bx0 - 0.5;
    const wz0 = bz0 - 0.5;
    const invN = 1 / N;

    const pw = W + 4;
    const ph = D + 4;
    const topPad = new Int16Array(pw * ph);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) topPad[(x + 2) + (z + 2) * pw] = colTop[z * W + x];
    }

    const F = new Float32Array(sx * sz);
    const r = SHOULDER_RADIUS;
    const p = SHOULDER_POWER;

    for (let j = 0; j < sz; j++) {
      const wz = wz0 + j * invN;
      const cz0 = Math.floor(wz + 0.5);
      for (let i = 0; i < sx; i++) {
        const wx = wx0 + i * invN;
        const cx0 = Math.floor(wx + 0.5);
        const pcx = cx0 + 2;
        const pcz = cz0 + 2;
        const h = topPad[pcx + pcz * pw];
        let f = -99;
        if (h > 0) {
          let dIn = 1;
          for (let dz = -2; dz <= 2; dz++) {
            const row = (pcz + dz) * pw;
            for (let dx = -2; dx <= 2; dx++) {
              const tq = topPad[row + pcx + dx];
              const ddx = Math.max(Math.abs(wx - (cx0 + dx)) - 0.5, 0);
              const ddz = Math.max(Math.abs(wz - (cz0 + dz)) - 0.5, 0);
              const dist = Math.sqrt(ddx * ddx + ddz * ddz);
              if (tq < h) {
                if (dist < dIn) dIn = dist;
              } else if (tq > h) {
                const s = 1 + dist / r;
                const drop = s <= 1 ? Math.pow(s, p) : 1 + p * (s - 1);
                const cand = tq - 0.5 - drop;
                if (cand > f) f = cand;
              }
            }
          }
          if (dIn >= r) f = h - 0.5;
          else {
            const own = h - 0.5 - Math.pow(1 - dIn / r, p);
            if (own > f) f = own;
          }
        } else {
          for (let dz = -2; dz <= 2; dz++) {
            const row = (pcz + dz) * pw;
            for (let dx = -2; dx <= 2; dx++) {
              const tq = topPad[row + pcx + dx];
              if (tq <= 0) continue;
              const ddx = Math.max(Math.abs(wx - (cx0 + dx)) - 0.5, 0);
              const ddz = Math.max(Math.abs(wz - (cz0 + dz)) - 0.5, 0);
              const s = 1 + Math.sqrt(ddx * ddx + ddz * ddz) / r;
              const drop = s <= 1 ? Math.pow(s, p) : 1 + p * (s - 1);
              const cand = tq - 0.5 - drop;
              if (cand > f) f = cand;
            }
          }
        }
        F[j * sx + i] = f;
      }
    }

    // Soften residual grid zig-zag into flowing coast contours, but keep built terraces crisp.
    const Forig = new Float32Array(F);
    const clampF = (v: number): number => (v < -5 ? -1.2 : v);
    const tmpRow = new Float32Array(Math.max(sx, sz));
    for (let pass = 0; pass < 2; pass++) {
      const R = 4;
      const K = R * 2 + 1;
      const invK = 1 / K;
      for (let j = 0; j < sz; j++) {
        const row = j * sx;
        for (let i = 0; i < sx; i++) tmpRow[i] = clampF(F[row + i]);
        for (let i = 0; i < sx; i++) {
          let sum = 0;
          for (let k = -R; k <= R; k++) {
            const ii = i + k < 0 ? 0 : i + k >= sx ? sx - 1 : i + k;
            sum += tmpRow[ii];
          }
          F[row + i] = sum * invK;
        }
      }
      for (let i = 0; i < sx; i++) {
        for (let j = 0; j < sz; j++) tmpRow[j] = F[j * sx + i];
        for (let j = 0; j < sz; j++) {
          let sum = 0;
          for (let k = -R; k <= R; k++) {
            const jj = j + k < 0 ? 0 : j + k >= sz ? sz - 1 : j + k;
            sum += tmpRow[jj];
          }
          F[j * sx + i] = sum * invK;
        }
      }
    }
    for (let k = 0; k < F.length; k++) {
      const o = Forig[k];
      if (o < -5) continue;
      let t = (o - 0.55) / 0.55;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const w = 1 - 0.92 * (t * t * (3 - 2 * t));
      F[k] = o * (1 - w) + F[k] * w;
    }
    // Gentle wind-blown unevenness on the top sand surfaces.
    for (let j = 0; j < sz; j++) {
      const wz = wz0 + j * invN;
      for (let i = 0; i < sx; i++) {
        const k = j * sx + i;
        if (F[k] < 0.44) continue;
        const wx = wx0 + i * invN;
        F[k] +=
          (valueNoise(wx * 0.17, wz * 0.17, 31) - 0.5) * 0.045 +
          (valueNoise(wx * 0.43, wz * 0.43, 47) - 0.5) * 0.02;
      }
    }

    const qw = sx - 1;
    const qh = sz - 1;
    const quadFlags = new Uint8Array(qw * qh);
    const used = new Uint8Array(sx * sz);
    for (let j = 0; j < qh; j++) {
      const cz = Math.floor(wz0 + (j + 0.5) * invN + 0.5);
      if (cz < 0 || cz >= D) continue;
      for (let i = 0; i < qw; i++) {
        const cx = Math.floor(wx0 + (i + 0.5) * invN + 0.5);
        if (cx < 0 || cx >= W) continue;
        const ci = cz * W + cx;
        const top = colTop[ci];
        let active = false;
        if (top > 0) {
          const type = colType[ci] as BlockType;
          active =
            type === BlockType.DrySand || type === BlockType.WetSand ||
            type === BlockType.GrassSoil;
        } else if (nearTerrain[ci] === 1) {
          const f00 = F[j * sx + i];
          const f10 = F[j * sx + i + 1];
          const f01 = F[(j + 1) * sx + i];
          const f11 = F[(j + 1) * sx + i + 1];
          active = Math.max(f00, f10, f01, f11) > HEIGHT_MIN;
        }
        if (!active) continue;
        quadFlags[j * qw + i] = 1;
        const a = j * sx + i;
        used[a] = 1;
        used[a + 1] = 1;
        used[a + sx] = 1;
        used[a + sx + 1] = 1;
      }
    }

    const vmap = new Int32Array(sx * sz).fill(-1);
    let vcount = 0;
    for (let k = 0; k < used.length; k++) if (used[k] === 1) vmap[k] = vcount++;
    if (vcount === 0) {
      this.setMeshGeometry(this.sandMesh, null);
      this.clearHeightField();
      return;
    }

    const positions = new Float32Array(vcount * 3);
    const normals = new Float32Array(vcount * 3);
    const uvs = new Float32Array(vcount * 2);
    const colors = new Float32Array(vcount * 3);
    const wetness = new Float32Array(vcount);
    const tmpColor = new THREE.Color();

    const getF = (i: number, j: number, fb: number): number => {
      const v = F[j * sx + i];
      return v < -50 ? fb : v;
    };
    const sampleField = (data: Float32Array, wx: number, wz: number): number => {
      const x0 = Math.max(0, Math.min(W - 1, Math.floor(wx)));
      const z0 = Math.max(0, Math.min(D - 1, Math.floor(wz)));
      const x1 = Math.min(W - 1, x0 + 1);
      const z1 = Math.min(D - 1, z0 + 1);
      const tx = Math.max(0, Math.min(1, wx - x0));
      const tz = Math.max(0, Math.min(1, wz - z0));
      const a = data[z0 * W + x0];
      const b = data[z0 * W + x1];
      const c = data[z1 * W + x0];
      const d = data[z1 * W + x1];
      return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
    };
    const wetAt = (wx: number, wz: number): number => sampleField(colWet, wx, wz);

    for (let j = 0; j < sz; j++) {
      const wz = wz0 + j * invN;
      for (let i = 0; i < sx; i++) {
        const vi = vmap[j * sx + i];
        if (vi < 0) continue;
        const wx = wx0 + i * invN;
        const h = F[j * sx + i];
        const hL = getF(i > 0 ? i - 1 : i, j, h);
        const hR = getF(i < sx - 1 ? i + 1 : i, j, h);
        const hU = getF(i, j > 0 ? j - 1 : j, h);
        const hD = getF(i, j < sz - 1 ? j + 1 : j, h);
        const dfdx = (hR - hL) * N * 0.5;
        const dfdz = (hD - hU) * N * 0.5;
        const inv = 1 / Math.sqrt(dfdx * dfdx + 1 + dfdz * dfdz);
        const nx = -dfdx * inv;
        const ny = inv;
        const nz = -dfdz * inv;

        positions[vi * 3] = wx;
        positions[vi * 3 + 1] = h;
        positions[vi * 3 + 2] = wz;
        normals[vi * 3] = nx;
        normals[vi * 3 + 1] = ny;
        normals[vi * 3 + 2] = nz;
        uvs[vi * 2] = wx * UV_SCALE;
        uvs[vi * 2 + 1] = wz * UV_SCALE;

        let w = Math.max(0, Math.min(1, wetAt(wx, wz)));
        if (h < WATER_TOP_Y + 0.03) {
          const sub = Math.max(0, Math.min(1, (WATER_TOP_Y + 0.03 - h) / 0.1));
          w = Math.max(w, sub);
        }
        wetness[vi] = w;

        const avg = (hL + hR + hU + hD) * 0.25;
        const conc = Math.max(0, avg - h);
        const ao = 1 - Math.min(0.3, conc * 0.45);
        const slope = 0.92 + 0.08 * ny;
        const n =
          0.62 * valueNoise(wx * 0.19, wz * 0.19, 11) +
          0.38 * valueNoise(wx * 0.45, wz * 0.45, 23);
        const variation = 0.93 + n * 0.13;
        const damp = Math.max(0, Math.min(1, (WATER_TOP_Y + 0.12 - h) / 0.24));
        const factor = ao * slope * variation * (1 - damp * 0.14);
        tmpColor.setRGB(
          sampleField(colR, wx, wz),
          sampleField(colG, wx, wz),
          sampleField(colB, wx, wz)
        );
        const steep = Math.max(0, Math.min(1, (0.9 - ny) / 0.35));
        if (steep > 0) tmpColor.lerp(ROCK_COLOR, steep * 0.35);
        colors[vi * 3] = tmpColor.r * factor;
        colors[vi * 3 + 1] = tmpColor.g * factor;
        colors[vi * 3 + 2] = tmpColor.b * factor;
      }
    }

    let quadCount = 0;
    for (let k = 0; k < quadFlags.length; k++) if (quadFlags[k] === 1) quadCount++;
    const indices = new Uint32Array(quadCount * 6);
    let ii = 0;
    for (let j = 0; j < qh; j++) {
      for (let i = 0; i < qw; i++) {
        if (quadFlags[j * qw + i] !== 1) continue;
        const a = vmap[j * sx + i];
        const b = vmap[j * sx + i + 1];
        const c = vmap[(j + 1) * sx + i + 1];
        const d = vmap[(j + 1) * sx + i];
        indices[ii++] = a;
        indices[ii++] = c;
        indices[ii++] = b;
        indices[ii++] = a;
        indices[ii++] = d;
        indices[ii++] = c;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aWetness", new THREE.BufferAttribute(wetness, 1));
    geo.setIndex(new THREE.BufferAttribute(indices, 1));
    geo.computeBoundingSphere();
    this.setMeshGeometry(this.sandMesh, geo);
    this.heightField = F;
    this.fieldActive = quadFlags;
    this.fieldSx = sx;
    this.fieldSz = sz;
    this.fieldX0 = wx0;
    this.fieldZ0 = wz0;
  }

  /**
   * Height and slope of the rendered sand/sod triangle at a world position.
   * Uses the same diagonal split as the mesh indices.
   */
  public sampleSurface(wx: number, wz: number, out: SurfaceProbe): boolean {
    const field = this.heightField;
    const active = this.fieldActive;
    if (field === null || active === null) return false;
    const fx = (wx - this.fieldX0) * this.fieldN;
    const fz = (wz - this.fieldZ0) * this.fieldN;
    if (fx < 0 || fz < 0 || fx > this.fieldSx - 1 || fz > this.fieldSz - 1) {
      return false;
    }
    let i0 = Math.floor(fx);
    let j0 = Math.floor(fz);
    if (i0 >= this.fieldSx - 1) i0 = this.fieldSx - 2;
    if (j0 >= this.fieldSz - 1) j0 = this.fieldSz - 2;
    if (active[j0 * (this.fieldSx - 1) + i0] !== 1) return false;
    const tx = Math.max(0, Math.min(1, fx - i0));
    const tz = Math.max(0, Math.min(1, fz - j0));
    const row0 = j0 * this.fieldSx;
    const row1 = row0 + this.fieldSx;
    const y00 = field[row0 + i0];
    const y10 = field[row0 + i0 + 1];
    const y01 = field[row1 + i0];
    const y11 = field[row1 + i0 + 1];
    if (y00 < -50 || y10 < -50 || y01 < -50 || y11 < -50) return false;
    let height: number;
    let dhdx: number;
    let dhdz: number;
    if (tz <= tx) {
      height = y00 + (y10 - y00) * tx + (y11 - y10) * tz;
      dhdx = (y10 - y00) * this.fieldN;
      dhdz = (y11 - y10) * this.fieldN;
    } else {
      height = y00 + (y01 - y00) * tz + (y11 - y01) * tx;
      dhdx = (y11 - y01) * this.fieldN;
      dhdz = (y01 - y00) * this.fieldN;
    }
    out.height = height;
    out.normalY = 1 / Math.sqrt(1 + dhdx * dhdx + dhdz * dhdz);
    out.rock = false;
    return true;
  }

  /**
   * Height of the rendered sand surface at a world position, or NaN when no sand
   * mesh covers it. Uses the same smoothed heightfield the terrain mesh was built from.
   */
  public sampleHeight(wx: number, wz: number): number {
    return this.sampleSurface(wx, wz, this.sampleScratch)
      ? this.sampleScratch.height
      : NaN;
  }

  private clearHeightField(): void {
    this.heightField = null;
    this.fieldActive = null;
    this.fieldSx = 0;
    this.fieldSz = 0;
    this.fieldN = MAX_SAMPLES;
  }

  private setMeshGeometry(mesh: THREE.Mesh | null, geo: THREE.BufferGeometry | null): void {
    if (geo === null) {
      if (mesh !== null) {
        mesh.geometry.dispose();
        mesh.geometry = new THREE.BufferGeometry();
        mesh.visible = false;
      }
      return;
    }
    if (mesh === null) {
      const created = new THREE.Mesh(geo, this.material);
      created.castShadow = true;
      created.receiveShadow = true;
      this.sandMesh = created;
      this.group.add(created);
    } else {
      mesh.geometry.dispose();
      mesh.geometry = geo;
      mesh.visible = true;
    }
  }

  public dispose(): void {
    if (this.sandMesh !== null) this.sandMesh.geometry.dispose();
    this.material.dispose();
    this.albedo.dispose();
    this.normal.dispose();
  }
}
