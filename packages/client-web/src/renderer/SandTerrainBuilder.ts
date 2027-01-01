import {
  BlockType,
  integerHash2,
  isSlopeOrCliffBlock,
  isSolidBlock,
  VoxelGrid
} from "@sandtide/core-sim";
import * as THREE from "three";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkKey,
  chunkRows,
  parseChunkKey
} from "./ChunkGrid";
import type { SurfaceProbe } from "./SurfaceProbe";

// Heightfield sand mesher, split into independent 32 x 32 cell chunks.
// Every chunk samples the shared smoothed heightfield around its own border
// (halo) so duplicated seam vertices receive identical heights and normals.

const MAX_SAMPLES = 6; // samples per cell edge, at most
const TARGET_SPAN = 800; // finest mesh edge in samples; larger islands sample coarser
const SHOULDER_RADIUS = 0.34; // cells
const SHOULDER_POWER = 2.0;
const HEIGHT_MIN = -0.8;
const PAD_CELLS = 2;
// Shared by the sea plane, camera floor and shoreline wetness so they stay aligned.
export const WATER_SURFACE_Y = 0.36;
// Height of a flat beach cell with one Y=0 block, and target depth of the underwater bed.
const SHORE_TOP_Y = 0.5;
const SHORE_BED_Y = WATER_SURFACE_Y - 0.56;
// Compresses the blur-flattened coastal band around the waterline into a clear bank.
const SHORE_STEEPEN = 8;
const UV_SCALE = 0.42;

const BLUR_RADIUS = 4;
const BLUR_PASSES = 2;
const BLUR_REACH = BLUR_RADIUS * BLUR_PASSES; // samples each side

const DRY_COLOR = new THREE.Color(0xf2e0b3);
const WET_COLOR = new THREE.Color(0xc79a55);
const GRASS_COLOR = new THREE.Color(0x58a13c);
const GRASS_HIGH_COLOR = new THREE.Color(0x4b8f3f);
const ROCK_COLOR = new THREE.Color(0x757e88);

function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = integerHash2(ix, iz, seed);
  const b = integerHash2(ix + 1, iz, seed);
  const c = integerHash2(ix, iz + 1, seed);
  const d = integerHash2(ix + 1, iz + 1, seed);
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
      for (let x = 0; x < grid; x++) lattice[z * grid + x] = integerHash2(x, z, seed);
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
    const g = integerHash2(x, y, 977);
    let h = height[i] + (g - 0.5) * 0.18;
    const sp = integerHash2(x, y, 1301);
    if (sp > 0.95) h += 0.2;
    else if (sp < 0.05) h -= 0.2;
    const pebble = integerHash2(x, y, 1777);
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

interface SandChunk {
  readonly cx: number;
  readonly cz: number;
  mesh: THREE.Mesh | null;
  /** Final heightfield on the output sample window (core vertices + 1 sample halo). */
  field: Float32Array | null;
  fieldOriginI: number;
  fieldOriginJ: number;
  fieldWidth: number;
  fieldHeight: number;
  /** Global sample index of the chunk's first core vertex. */
  coreI0: number;
  coreJ0: number;
  /** Active quad flags, chunkCellsX * N by chunkCellsZ * N. */
  active: Uint8Array | null;
  activeWidth: number;
  activeHeight: number;
}

export class SandTerrainBuilder {
  public readonly group = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly albedo: THREE.CanvasTexture;
  private readonly normal: THREE.CanvasTexture;
  private readonly sampleScratch: SurfaceProbe = { height: 0, normalY: 1, rock: false };
  private readonly tmpColor = new THREE.Color();
  private readonly tmpVertexColor = new THREE.Color();

  private readonly colTop: Int16Array;
  private readonly colType: Uint8Array;
  private readonly colWet: Float32Array;
  private readonly colR: Float32Array;
  private readonly colG: Float32Array;
  private readonly colB: Float32Array;
  private readonly nearTerrain: Uint8Array;
  private topPad = new Int16Array(0);
  private padW = 0;

  private gridW = 0;
  private gridD = 0;
  private gridH = 0;
  private fieldN = MAX_SAMPLES;
  private chunks: (SandChunk | null)[] = [];
  private chunkCols = 0;
  private chunkRows = 0;

  constructor(grid: VoxelGrid) {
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

    const total = grid.width * grid.depth;
    this.colTop = new Int16Array(total);
    this.colType = new Uint8Array(total);
    this.colWet = new Float32Array(total);
    this.colR = new Float32Array(total);
    this.colG = new Float32Array(total);
    this.colB = new Float32Array(total);
    this.nearTerrain = new Uint8Array(total);
  }

  /** Neighbouring chunks this close to a cell change can influence its mesh through the halo. */
  public get haloMargin(): number {
    return Math.ceil(3 + BLUR_REACH / this.fieldN);
  }

  public rebuildAll(grid: VoxelGrid): void {
    this.gridW = grid.width;
    this.gridD = grid.depth;
    this.gridH = grid.height;
    this.padW = grid.width + 4;
    this.topPad = new Int16Array((grid.width + 4) * (grid.depth + 4));
    this.chunkCols = chunkColumns(grid.width);
    this.chunkRows = chunkRows(grid.depth);
    this.refreshColumnsRect(grid, 0, grid.width - 1, 0, grid.depth - 1);
    this.computeGlobalSampleDensity();
    this.refreshNearTerrainRect(0, grid.width - 1, 0, grid.depth - 1);
    this.chunks = new Array(this.chunkCols * this.chunkRows).fill(null);
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        const chunk: SandChunk = {
          cx, cz,
          mesh: null,
          field: null,
          fieldOriginI: 0,
          fieldOriginJ: 0,
          fieldWidth: 0,
          fieldHeight: 0,
          coreI0: 0,
          coreJ0: 0,
          active: null,
          activeWidth: 0,
          activeHeight: 0
        };
        this.chunks[cz * this.chunkCols + cx] = chunk;
        this.rebuildChunk(grid, chunk);
      }
    }
  }

  public rebuildDirty(grid: VoxelGrid, dirty: Set<string>): void {
    if (dirty.size === 0) return;
    // First refresh every dirty chunk's columns, then update the nearTerrain halo.
    const rects: { x0: number; x1: number; z0: number; z1: number }[] = [];
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      const x0 = cx * CHUNK_SIZE;
      const x1 = Math.min(grid.width - 1, (cx + 1) * CHUNK_SIZE - 1);
      const z0 = cz * CHUNK_SIZE;
      const z1 = Math.min(grid.depth - 1, (cz + 1) * CHUNK_SIZE - 1);
      this.refreshColumnsRect(grid, x0, x1, z0, z1);
      rects.push({ x0, x1, z0, z1 });
    }
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      this.refreshNearTerrainRect(r.x0, r.x1, r.z0, r.z1);
    }
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      const chunk = this.chunks[cz * this.chunkCols + cx];
      if (chunk !== null) this.rebuildChunk(grid, chunk);
    }
  }

  private refreshColumnsRect(
    grid: VoxelGrid, x0: number, x1: number, z0: number, z1: number
  ): void {
    const W = grid.width;
    const H = grid.height;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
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
          // Low slope rock belongs to the flat foothill and shares the grove height:
          // feeding it into the heightfield keeps adjacent grass from sagging into
          // the sea plane along the rock foot. Tall cliff columns stay excluded.
          const heightfieldGround = !isSlopeOrCliffBlock(bt) || bt === BlockType.SlopeRock;
          if (heightfieldGround && top === 0) {
            top = y + 1;
            type = bt;
          }
          if (top > 0 && solidTop > 0) break;
        }
        const ci = z * W + x;
        this.colTop[ci] = top;
        this.topPad[(x + 2) + (z + 2) * this.padW] = top;
        this.colType[ci] = type;
        if (top > 0) {
          this.colWet[ci] =
            type === BlockType.WetSand ? 1 :
            type === BlockType.DrySand ? 0 :
            type === BlockType.GrassSoil ? 0.25 : 0.5;
        } else {
          this.colWet[ci] = grid.seaMask[ci] === 1 ? 1 : 0.35;
        }

        const topY = solidTop > 0 ? solidTop - 1 : -1;
        const surface = surfaceType as BlockType;
        if (surface === BlockType.WetSand) {
          this.tmpColor.copy(WET_COLOR);
        } else if (surface === BlockType.DrySand) {
          this.tmpColor.copy(DRY_COLOR);
        } else if (surface === BlockType.GrassSoil) {
          const high = Math.max(0, Math.min(1, (topY - 1) / 4));
          this.tmpColor.copy(GRASS_COLOR).lerp(GRASS_HIGH_COLOR, high * 0.55);
          this.tmpColor.lerp(ROCK_COLOR, high * 0.22);
        } else if (isSlopeOrCliffBlock(surface)) {
          const lift = Math.max(0, Math.min(1, topY / 5));
          this.tmpColor.copy(ROCK_COLOR).multiplyScalar(0.9 + lift * 0.16);
        } else {
          this.tmpColor.copy(WET_COLOR);
        }
        this.colR[ci] = this.tmpColor.r;
        this.colG[ci] = this.tmpColor.g;
        this.colB[ci] = this.tmpColor.b;
      }
    }
  }

  private computeGlobalSampleDensity(): void {
    const W = this.gridW;
    const D = this.gridD;
    let minX = W;
    let maxX = -1;
    let minZ = D;
    let maxZ = -1;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        if (this.colTop[z * W + x] <= 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
    if (maxX < minX) {
      this.fieldN = MAX_SAMPLES;
      return;
    }
    const bx0 = Math.max(0, minX - PAD_CELLS);
    const bx1 = Math.min(W - 1, maxX + PAD_CELLS);
    const bz0 = Math.max(0, minZ - PAD_CELLS);
    const bz1 = Math.min(D - 1, maxZ + PAD_CELLS);
    const extent = Math.max(bx1 - bx0 + 1, bz1 - bz0 + 1);
    this.fieldN = Math.max(1, Math.min(MAX_SAMPLES, Math.round(TARGET_SPAN / extent)));
  }

  private refreshNearTerrainRect(x0: number, x1: number, z0: number, z1: number): void {
    const W = this.gridW;
    const D = this.gridD;
    const ax0 = Math.max(0, x0 - PAD_CELLS);
    const ax1 = Math.min(W - 1, x1 + PAD_CELLS);
    const az0 = Math.max(0, z0 - PAD_CELLS);
    const az1 = Math.min(D - 1, z1 + PAD_CELLS);
    for (let z = az0; z <= az1; z++) {
      for (let x = ax0; x <= ax1; x++) {
        let near = 0;
        for (let dz = -PAD_CELLS; dz <= PAD_CELLS && near === 0; dz++) {
          const nz = z + dz;
          if (nz < 0 || nz >= D) continue;
          for (let dx = -PAD_CELLS; dx <= PAD_CELLS; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= W) continue;
            const ni = nz * W + nx;
            if (this.colTop[ni] <= 0) continue;
            const type = this.colType[ni] as BlockType;
            if (type === BlockType.DrySand || type === BlockType.WetSand ||
              type === BlockType.GrassSoil) {
              near = 1;
              break;
            }
          }
        }
        this.nearTerrain[z * W + x] = near;
      }
    }
  }

  private rebuildChunk(grid: VoxelGrid, chunk: SandChunk): void {
    const W = this.gridW;
    const D = this.gridD;
    const N = this.fieldN;
    const x0 = chunk.cx * CHUNK_SIZE;
    const x1 = Math.min(W - 1, x0 + CHUNK_SIZE - 1);
    const z0 = chunk.cz * CHUNK_SIZE;
    const z1 = Math.min(D - 1, z0 + CHUNK_SIZE - 1);
    const cellsX = x1 - x0 + 1;
    const cellsZ = z1 - z0 + 1;
    let potentiallyActive = false;
    for (let z = z0; z <= z1 && !potentiallyActive; z++) {
      for (let x = x0; x <= x1; x++) {
        const ci = z * W + x;
        if (this.nearTerrain[ci] === 1) {
          potentiallyActive = true;
          break;
        }
        if (this.colTop[ci] > 0) {
          const type = this.colType[ci] as BlockType;
          if (type === BlockType.DrySand || type === BlockType.WetSand ||
            type === BlockType.GrassSoil) {
            potentiallyActive = true;
            break;
          }
        }
      }
    }
    if (!potentiallyActive) {
      this.setChunkGeometry(chunk, null);
      chunk.field = null;
      chunk.active = null;
      chunk.activeWidth = 0;
      chunk.activeHeight = 0;
      return;
    }
    const qw = cellsX * N;
    const qh = cellsZ * N;
    const coreI0 = x0 * N;
    const coreI1 = (x1 + 1) * N;
    const coreJ0 = z0 * N;
    const coreJ1 = (z1 + 1) * N;

    const maxSampleI = W * N;
    const maxSampleJ = D * N;
    const outI0 = Math.max(0, coreI0 - 1);
    const outI1 = Math.min(maxSampleI, coreI1 + 1);
    const outJ0 = Math.max(0, coreJ0 - 1);
    const outJ1 = Math.min(maxSampleJ, coreJ1 + 1);
    const outW = outI1 - outI0 + 1;
    const outH = outJ1 - outJ0 + 1;

    const rawI0 = Math.max(0, outI0 - BLUR_REACH);
    const rawI1 = Math.min(maxSampleI, outI1 + BLUR_REACH);
    const rawJ0 = Math.max(0, outJ0 - BLUR_REACH);
    const rawJ1 = Math.min(maxSampleJ, outJ1 + BLUR_REACH);
    const rw = rawI1 - rawI0 + 1;
    const rh = rawJ1 - rawJ0 + 1;

    const invN = 1 / N;
    const r = SHOULDER_RADIUS;
    const p = SHOULDER_POWER;
    const rawF = new Float32Array(rw * rh);
    const topPad = this.topPad;
    const padW = this.padW;

    // Per-sample distances to the five neighbouring cell centres in each axis only
    // depend on the sample coordinate, so evaluate them once per column/row.
    const colCell = new Int32Array(rw);
    const dxDist = new Float32Array(rw * 5);
    for (let i = 0; i < rw; i++) {
      const sampleI = rawI0 + i;
      const wx = -0.5 + sampleI * invN;
      const cx0 = Math.floor(sampleI / N);
      colCell[i] = cx0;
      const base = i * 5;
      for (let k = 0; k < 5; k++) {
        const dx = k - 2;
        dxDist[base + k] = Math.max(Math.abs(wx - (cx0 + dx)) - 0.5, 0);
      }
    }
    const rowCell = new Int32Array(rh);
    const dzDist = new Float32Array(rh * 5);
    for (let j = 0; j < rh; j++) {
      const sampleJ = rawJ0 + j;
      const wz = -0.5 + sampleJ * invN;
      const cz0 = Math.floor(sampleJ / N);
      rowCell[j] = cz0;
      const base = j * 5;
      for (let k = 0; k < 5; k++) {
        const dz = k - 2;
        dzDist[base + k] = Math.max(Math.abs(wz - (cz0 + dz)) - 0.5, 0);
      }
    }

    for (let j = 0; j < rh; j++) {
      const pcz = rowCell[j] + 2;
      const dzBase = j * 5;
      for (let i = 0; i < rw; i++) {
        const pcx = colCell[i] + 2;
        const dxBase = i * 5;
        const h = topPad[pcx + pcz * padW];
        let f = -99;
        if (h > 0) {
          let dIn = 1;
          for (let kz = 0; kz < 5; kz++) {
            const row = (pcz + kz - 2) * padW + pcx;
            const ddz = dzDist[dzBase + kz];
            for (let kx = 0; kx < 5; kx++) {
              const tq = topPad[row + kx - 2];
              const ddx = dxDist[dxBase + kx];
              const dist = Math.sqrt(ddx * ddx + ddz * ddz);
              if (tq < h) {
                if (dist < dIn) dIn = dist;
              } else if (tq > h) {
                const s = 1 + dist / r;
                const drop = s <= 1 ? s * s : 1 + p * (s - 1);
                const cand = tq - 0.5 - drop;
                if (cand > f) f = cand;
              }
            }
          }
          if (dIn >= r) f = h - 0.5;
          else {
            const t = 1 - dIn / r;
            const own = h - 0.5 - t * t;
            if (own > f) f = own;
          }
        } else {
          for (let kz = 0; kz < 5; kz++) {
            const row = (pcz + kz - 2) * padW + pcx;
            const ddz = dzDist[dzBase + kz];
            for (let kx = 0; kx < 5; kx++) {
              const tq = topPad[row + kx - 2];
              if (tq <= 0) continue;
              const ddx = dxDist[dxBase + kx];
              const s = 1 + Math.sqrt(ddx * ddx + ddz * ddz) / r;
              const drop = s <= 1 ? s * s : 1 + p * (s - 1);
              const cand = tq - 0.5 - drop;
              if (cand > f) f = cand;
            }
          }
        }
        rawF[j * rw + i] = f;
      }
    }

    // Same two box-blur passes as the original full-island field, evaluated over
    // the chunk's local halo.
    const Forig = new Float32Array(rawF);
    const F = rawF;
    const clampF = (v: number): number => (v < -5 ? -1.2 : v);
    const tmpRow = new Float32Array(Math.max(rw, rh));
    for (let pass = 0; pass < BLUR_PASSES; pass++) {
      const R = BLUR_RADIUS;
      const K = R * 2 + 1;
      const invK = 1 / K;
      for (let j = 0; j < rh; j++) {
        const row = j * rw;
        for (let i = 0; i < rw; i++) tmpRow[i] = clampF(F[row + i]);
        for (let i = 0; i < rw; i++) {
          let sum = 0;
          for (let k = -R; k <= R; k++) {
            const ii = i + k < 0 ? 0 : i + k >= rw ? rw - 1 : i + k;
            sum += tmpRow[ii];
          }
          F[row + i] = sum * invK;
        }
      }
      for (let i = 0; i < rw; i++) {
        for (let j = 0; j < rh; j++) tmpRow[j] = F[j * rw + i];
        for (let j = 0; j < rh; j++) {
          let sum = 0;
          for (let k = -R; k <= R; k++) {
            const jj = j + k < 0 ? 0 : j + k >= rh ? rh - 1 : j + k;
            sum += tmpRow[jj];
          }
          F[j * rw + i] = sum * invK;
        }
      }
    }

    const field = new Float32Array(outW * outH);
    const steepenShore = (h: number): number => {
      if (h <= SHORE_BED_Y || h >= SHORE_TOP_Y) return h;
      if (h < WATER_SURFACE_Y) {
        const range = WATER_SURFACE_Y - SHORE_BED_Y;
        const v = (WATER_SURFACE_Y - h) / range;
        const warped = (v * SHORE_STEEPEN) / (1 + (SHORE_STEEPEN - 1) * v);
        return WATER_SURFACE_Y - warped * range;
      }
      const range = SHORE_TOP_Y - WATER_SURFACE_Y;
      const v = (h - WATER_SURFACE_Y) / range;
      const warped = (v * SHORE_STEEPEN) / (1 + (SHORE_STEEPEN - 1) * v);
      return WATER_SURFACE_Y + warped * range;
    };
    for (let j = 0; j < outH; j++) {
      const rawRow = (outJ0 + j - rawJ0) * rw;
      const sampleJ = outJ0 + j;
      const cz = Math.min(D - 1, Math.floor(sampleJ / N));
      for (let i = 0; i < outW; i++) {
        const rawIdx = rawRow + (outI0 + i - rawI0);
        const o = Forig[rawIdx];
        let h: number;
        if (o < -5) {
          h = F[rawIdx];
        } else {
          let t = (o - 0.55) / 0.55;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const w = 1 - 0.92 * (t * t * (3 - 2 * t));
          h = o * (1 - w) + F[rawIdx] * w;
        }
        h = steepenShore(h);
        const sampleI = outI0 + i;
        const cx = Math.min(W - 1, Math.floor(sampleI / N));
        if (topPad[(cx + 2) + (cz + 2) * padW] <= 0 && h > SHORE_BED_Y) {
          h = SHORE_BED_Y;
        }
        field[j * outW + i] = h;
      }
    }
    for (let j = 0; j < outH; j++) {
      const wz = -0.5 + (outJ0 + j) * invN;
      for (let i = 0; i < outW; i++) {
        const k = j * outW + i;
        if (field[k] < 0.44) continue;
        const wx = -0.5 + (outI0 + i) * invN;
        field[k] +=
          (valueNoise(wx * 0.17, wz * 0.17, 31) - 0.5) * 0.045 +
          (valueNoise(wx * 0.43, wz * 0.43, 47) - 0.5) * 0.02;
      }
    }

    const active = new Uint8Array(qw * qh);
    let activeQuads = 0;
    const fieldOffI = coreI0 - outI0;
    const fieldOffJ = coreJ0 - outJ0;
    for (let qz = 0; qz < qh; qz++) {
      const cz = z0 + Math.floor(qz / N);
      for (let qx = 0; qx < qw; qx++) {
        const cx = x0 + Math.floor(qx / N);
        const ci = cz * W + cx;
        const top = this.colTop[ci];
        let isActive = false;
        if (top > 0) {
          const type = this.colType[ci] as BlockType;
          isActive =
            type === BlockType.DrySand || type === BlockType.WetSand ||
            type === BlockType.GrassSoil;
        } else if (this.nearTerrain[ci] === 1) {
          const fi = fieldOffI + qx;
          const fj = fieldOffJ + qz;
          const f00 = field[fj * outW + fi];
          const f10 = field[fj * outW + fi + 1];
          const f01 = field[(fj + 1) * outW + fi];
          const f11 = field[(fj + 1) * outW + fi + 1];
          isActive = Math.max(f00, f10, f01, f11) > HEIGHT_MIN;
        }
        if (!isActive) continue;
        active[qz * qw + qx] = 1;
        activeQuads++;
      }
    }

    if (activeQuads === 0) {
      this.setChunkGeometry(chunk, null);
      chunk.field = null;
      chunk.active = null;
      chunk.activeWidth = 0;
      chunk.activeHeight = 0;
      return;
    }

    const vw = qw + 1;
    const vh = qh + 1;
    const used = new Uint8Array(vw * vh);
    for (let qz = 0; qz < qh; qz++) {
      for (let qx = 0; qx < qw; qx++) {
        if (active[qz * qw + qx] !== 1) continue;
        const a = qz * vw + qx;
        used[a] = 1;
        used[a + 1] = 1;
        used[a + vw] = 1;
        used[a + vw + 1] = 1;
      }
    }
    const vmap = new Int32Array(vw * vh).fill(-1);
    let vcount = 0;
    for (let k = 0; k < used.length; k++) if (used[k] === 1) vmap[k] = vcount++;

    const positions = new Float32Array(vcount * 3);
    const normals = new Float32Array(vcount * 3);
    const uvs = new Float32Array(vcount * 2);
    const colors = new Float32Array(vcount * 3);
    const wetness = new Float32Array(vcount);
    const tmpColor = this.tmpVertexColor;

    const sampleField = (data: Float32Array, wx: number, wz: number): number => {
      const x0c = Math.max(0, Math.min(W - 1, Math.floor(wx)));
      const z0c = Math.max(0, Math.min(D - 1, Math.floor(wz)));
      const x1c = Math.min(W - 1, x0c + 1);
      const z1c = Math.min(D - 1, z0c + 1);
      const tx = Math.max(0, Math.min(1, wx - x0c));
      const tz = Math.max(0, Math.min(1, wz - z0c));
      const a = data[z0c * W + x0c];
      const b = data[z0c * W + x1c];
      const c = data[z1c * W + x0c];
      const d = data[z1c * W + x1c];
      return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
    };
    const wetAt = (wx: number, wz: number): number => sampleField(this.colWet, wx, wz);

    const getF = (globalI: number, globalJ: number, fallback: number): number => {
      if (globalI < outI0 || globalI > outI1 || globalJ < outJ0 || globalJ > outJ1) return fallback;
      const v = field[(globalJ - outJ0) * outW + (globalI - outI0)];
      return v < -50 ? fallback : v;
    };

    for (let jv = 0; jv < vh; jv++) {
      const sampleJ = coreJ0 + jv;
      const wz = -0.5 + sampleJ * invN;
      for (let iv = 0; iv < vw; iv++) {
        const vi = vmap[jv * vw + iv];
        if (vi < 0) continue;
        const sampleI = coreI0 + iv;
        const wx = -0.5 + sampleI * invN;
        const h = field[(sampleJ - outJ0) * outW + (sampleI - outI0)];
        const hL = getF(sampleI - 1, sampleJ, h);
        const hR = getF(sampleI + 1, sampleJ, h);
        const hU = getF(sampleI, sampleJ - 1, h);
        const hD = getF(sampleI, sampleJ + 1, h);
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
        if (h < WATER_SURFACE_Y + 0.03) {
          const sub = Math.max(0, Math.min(1, (WATER_SURFACE_Y + 0.03 - h) / 0.1));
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
        const damp = Math.max(0, Math.min(1, (WATER_SURFACE_Y + 0.12 - h) / 0.24));
        const factor = ao * slope * variation * (1 - damp * 0.14);
        tmpColor.setRGB(
          sampleField(this.colR, wx, wz),
          sampleField(this.colG, wx, wz),
          sampleField(this.colB, wx, wz)
        );
        const steep = Math.max(0, Math.min(1, (0.9 - ny) / 0.35));
        if (steep > 0) tmpColor.lerp(ROCK_COLOR, steep * 0.35);
        colors[vi * 3] = tmpColor.r * factor;
        colors[vi * 3 + 1] = tmpColor.g * factor;
        colors[vi * 3 + 2] = tmpColor.b * factor;
      }
    }

    const indices = new Uint32Array(activeQuads * 6);
    let ii = 0;
    for (let qz = 0; qz < qh; qz++) {
      for (let qx = 0; qx < qw; qx++) {
        if (active[qz * qw + qx] !== 1) continue;
        const a = vmap[qz * vw + qx];
        const b = vmap[qz * vw + qx + 1];
        const c = vmap[(qz + 1) * vw + qx + 1];
        const d = vmap[(qz + 1) * vw + qx];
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
    this.setChunkGeometry(chunk, geo);

    chunk.field = field;
    chunk.fieldOriginI = outI0;
    chunk.fieldOriginJ = outJ0;
    chunk.fieldWidth = outW;
    chunk.fieldHeight = outH;
    chunk.coreI0 = coreI0;
    chunk.coreJ0 = coreJ0;
    chunk.active = active;
    chunk.activeWidth = qw;
    chunk.activeHeight = qh;
  }

  private setChunkGeometry(chunk: SandChunk, geo: THREE.BufferGeometry | null): void {
    if (chunk.mesh === null) {
      const empty = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geo ?? empty, this.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.visible = geo !== null;
      chunk.mesh = mesh;
      this.group.add(mesh);
      return;
    }
    const mesh = chunk.mesh;
    if (geo === null) {
      mesh.geometry.dispose();
      mesh.geometry = new THREE.BufferGeometry();
      mesh.visible = false;
      return;
    }
    mesh.geometry.dispose();
    mesh.geometry = geo;
    mesh.visible = true;
  }

  private findChunkForCell(cellX: number, cellZ: number): SandChunk | null {
    if (cellX < 0 || cellZ < 0 || cellX >= this.gridW || cellZ >= this.gridD) return null;
    const cx = Math.floor(cellX / CHUNK_SIZE);
    const cz = Math.floor(cellZ / CHUNK_SIZE);
    if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) return null;
    return this.chunks[cz * this.chunkCols + cx];
  }

  /**
   * Height and slope of the rendered sand/sod triangle at a world position.
   * Uses the same diagonal split as the mesh indices.
   */
  public sampleSurface(wx: number, wz: number, out: SurfaceProbe): boolean {
    const cellX = Math.floor(wx + 0.5);
    const cellZ = Math.floor(wz + 0.5);
    const chunk = this.findChunkForCell(cellX, cellZ);
    if (chunk === null || chunk.field === null || chunk.active === null) return false;
    const N = this.fieldN;
    const gx = (wx + 0.5) * N;
    const gz = (wz + 0.5) * N;
    const qx = Math.floor(gx) - chunk.coreI0;
    const qz = Math.floor(gz) - chunk.coreJ0;
    if (qx < 0 || qz < 0 || qx >= chunk.activeWidth || qz >= chunk.activeHeight) return false;
    if (chunk.active[qz * chunk.activeWidth + qx] !== 1) return false;
    const tx = Math.max(0, Math.min(1, gx - Math.floor(gx)));
    const tz = Math.max(0, Math.min(1, gz - Math.floor(gz)));
    const fi = chunk.coreI0 + qx - chunk.fieldOriginI;
    const fj = chunk.coreJ0 + qz - chunk.fieldOriginJ;
    const fw = chunk.fieldWidth;
    const field = chunk.field;
    const y00 = field[fj * fw + fi];
    const y10 = field[fj * fw + fi + 1];
    const y01 = field[(fj + 1) * fw + fi];
    const y11 = field[(fj + 1) * fw + fi + 1];
    if (y00 < -50 || y10 < -50 || y01 < -50 || y11 < -50) return false;
    let height: number;
    let dhdx: number;
    let dhdz: number;
    if (tz <= tx) {
      height = y00 + (y10 - y00) * tx + (y11 - y10) * tz;
      dhdx = (y10 - y00) * N;
      dhdz = (y11 - y10) * N;
    } else {
      height = y00 + (y01 - y00) * tz + (y11 - y01) * tx;
      dhdx = (y11 - y01) * N;
      dhdz = (y01 - y00) * N;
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

  public dispose(): void {
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === null || chunk.mesh === null) continue;
      chunk.mesh.geometry.dispose();
      this.group.remove(chunk.mesh);
      chunk.mesh = null;
    }
    this.chunks.length = 0;
    this.material.dispose();
    this.albedo.dispose();
    this.normal.dispose();
  }
}
