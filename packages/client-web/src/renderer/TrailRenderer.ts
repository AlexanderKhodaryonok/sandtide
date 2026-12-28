import { VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkRows,
  parseChunkKey
} from "./ChunkGrid";
import { MountainMesher } from "./MountainMesher";
import { SandTerrainBuilder } from "./SandTerrainBuilder";
import { makeTrailTextures } from "./TrailTexture";

// Trails are drawn as an organic ribbon following the trail cell centres on the same
// fine lattice as the sand terrain, so every vertex sits exactly on the smoothed
// heightfield. Capsule coverage around trail centres and their links gives rounded dead
// ends and turns; a soft noisy fringe blends the packed sand into the loose sand.

const TRAIL_RADIUS = 0.38;
const TRAIL_FEATHER = 0.1;
const EDGE_WOBBLE = 0.14;
const MIN_COVERAGE = 0.02;
const LIFT = 0.022;
const UV_SCALE = 0.42;
const TRAIL_HALO_CELLS = 2;

const BASE_COLOR = new THREE.Color(0xd1a061);

const PEBBLE_COLORS: readonly number[] = [0xb8a586, 0x9a8b71, 0xd2c2a2, 0x8f7f68, 0xc2ad88];
const TUFT_COLORS: readonly number[] = [0x9aa36a, 0x8b8f5b, 0xb0a069];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function hashCell(ix: number, iz: number, seed: number): number {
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
  const a = hashCell(ix, iz, seed);
  const b = hashCell(ix + 1, iz, seed);
  const c = hashCell(ix, iz + 1, seed);
  const d = hashCell(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

interface TrailChunk {
  mesh: THREE.Mesh | null;
  decorations: THREE.InstancedMesh[];
}

interface TrailCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Builds and owns all visuals for sand trails: the ribbon mesh plus edge pebbles and dry grass. */
export class TrailRenderer {
  private readonly group = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly albedo: THREE.CanvasTexture;
  private readonly normal: THREE.CanvasTexture;
  private readonly pebbleGeometry = new THREE.IcosahedronGeometry(1, 0);
  private readonly pebbleMaterial: THREE.MeshStandardMaterial;
  private readonly tuftGeometry = new THREE.ConeGeometry(0.5, 1, 4);
  private readonly tuftMaterial: THREE.MeshStandardMaterial;

  private samplesPerCell = 8;
  private gridW = 0;
  private gridD = 0;
  private gridH = 0;
  private chunkCols = 0;
  private chunkRows = 0;
  private chunks: (TrailChunk | null)[] = [];

  constructor(private readonly scene: THREE.Scene) {
    const textures = makeTrailTextures();
    this.albedo = textures.albedo;
    this.normal = textures.normal;
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: this.albedo,
      normalMap: this.normal,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.76,
      metalness: 0.0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aCoverage;\nvarying float vTrailCoverage;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrailCoverage = aCoverage;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vTrailCoverage;")
        .replace(
          "#include <map_fragment>",
          "#include <map_fragment>\ndiffuseColor.a *= smoothstep(0.04, 0.62, vTrailCoverage);"
        );
    };
    this.material.customProgramCacheKey = () => "trail-sand-v1";

    this.pebbleMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
    this.tuftMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });

    this.scene.add(this.group);
  }

  private isValidTrail(grid: VoxelGrid, x: number, y: number, z: number): boolean {
    if (!grid.isInBounds(x, y, z)) return false;
    const idx = grid.getIndex(x, y, z);
    if (grid.trailMask[idx] !== 1 || grid.waterLevel[idx] !== 0) return false;
    return grid.canPlaceTrail(x, y, z);
  }

  private sampleSurface(
    sand: SandTerrainBuilder,
    mountain: MountainMesher,
    wx: number,
    wz: number,
    fallback: number
  ): number {
    const rockH = mountain.sampleHeight(wx, wz);
    if (Number.isFinite(rockH)) return rockH;
    const sandH = sand.sampleHeight(wx, wz);
    return Number.isFinite(sandH) ? sandH : fallback;
  }

  public rebuildAll(
    grid: VoxelGrid, sand: SandTerrainBuilder, mountain: MountainMesher
  ): void {
    this.clearAllChunks();
    this.gridW = grid.width;
    this.gridD = grid.depth;
    this.gridH = grid.height;
    this.chunkCols = chunkColumns(grid.width);
    this.chunkRows = chunkRows(grid.depth);
    const span = Math.max(grid.width, grid.depth);
    this.samplesPerCell = span > 450 ? 3 : span > 128 ? 4 : 8;
    this.chunks = new Array(this.chunkCols * this.chunkRows).fill(null);
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        this.rebuildChunk(grid, cx, cz, sand, mountain);
      }
    }
  }

  public rebuildDirty(
    grid: VoxelGrid,
    dirty: Set<string>,
    sand: SandTerrainBuilder,
    mountain: MountainMesher
  ): void {
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      this.rebuildChunk(grid, cx, cz, sand, mountain);
    }
  }

  private rebuildChunk(
    grid: VoxelGrid,
    cx: number,
    cz: number,
    sand: SandTerrainBuilder,
    mountain: MountainMesher
  ): void {
    this.clearChunk(cx, cz);
    if (grid.trailCount === 0) return;
    const x0 = cx * CHUNK_SIZE;
    const x1 = Math.min(grid.width - 1, (cx + 1) * CHUNK_SIZE - 1);
    const z0 = cz * CHUNK_SIZE;
    const z1 = Math.min(grid.depth - 1, (cz + 1) * CHUNK_SIZE - 1);
    const haloX0 = Math.max(0, x0 - TRAIL_HALO_CELLS);
    const haloX1 = Math.min(grid.width - 1, x1 + TRAIL_HALO_CELLS);
    const haloZ0 = Math.max(0, z0 - TRAIL_HALO_CELLS);
    const haloZ1 = Math.min(grid.depth - 1, z1 + TRAIL_HALO_CELLS);

    const layerCells: { x: number; z: number }[][] = [];
    for (let y = 0; y < this.gridH; y++) layerCells.push([]);
    const ownedCells: TrailCell[] = [];
    let anyCells = false;
    for (let y = 1; y < this.gridH; y++) {
      for (let z = haloZ0; z <= haloZ1; z++) {
        for (let x = haloX0; x <= haloX1; x++) {
          if (!this.isValidTrail(grid, x, y, z)) continue;
          layerCells[y].push({ x, z });
          anyCells = true;
          if (x >= x0 && x <= x1 && z >= z0 && z <= z1) {
            ownedCells.push({ x, y, z });
          }
        }
      }
    }
    if (!anyCells) return;

    const N = this.samplesPerCell;
    const i0 = x0 * N;
    const j0 = z0 * N;
    const sx = (x1 - x0 + 1) * N + 1;
    const sz = (z1 - z0 + 1) * N + 1;

    // Same global noise function as the full-grid trail renderer, evaluated per chunk.
    const noise = new Float32Array(sx * sz);
    for (let j = 0; j < sz; j++) {
      const wz = -0.5 + (j0 + j) / N;
      for (let i = 0; i < sx; i++) {
        const wx = -0.5 + (i0 + i) / N;
        noise[j * sx + i] =
          valueNoise(wx * 0.55 + 17.3, wz * 0.55 - 9.1, 101) * 0.65 +
          valueNoise(wx * 1.7 + 3.7, wz * 1.7 + 6.1, 211) * 0.35;
      }
    }

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];
    const coverageAttr: number[] = [];
    const indices: number[] = [];

    for (let y = 1; y < this.gridH; y++) {
      const cells = layerCells[y];
      if (cells.length === 0) continue;
      const field = new Float32Array(sx * sz);

      const stamp = (ax: number, az: number, bx: number, bz: number): void => {
        const pad = TRAIL_RADIUS + TRAIL_FEATHER + 0.02;
        const minWx = Math.min(ax, bx) - pad;
        const maxWx = Math.max(ax, bx) + pad;
        const minWz = Math.min(az, bz) - pad;
        const maxWz = Math.max(az, bz) + pad;
        const gi0 = Math.max(0, Math.floor((minWx + 0.5) * N));
        const gi1 = Math.min(this.gridW * N, Math.ceil((maxWx + 0.5) * N));
        const gj0 = Math.max(0, Math.floor((minWz + 0.5) * N));
        const gj1 = Math.min(this.gridD * N, Math.ceil((maxWz + 0.5) * N));
        const li0 = Math.max(0, gi0 - i0);
        const li1 = Math.min(sx - 1, gi1 - i0);
        const lj0 = Math.max(0, gj0 - j0);
        const lj1 = Math.min(sz - 1, gj1 - j0);
        if (li0 > li1 || lj0 > lj1) return;
        const dx = bx - ax;
        const dz = bz - az;
        const len2 = dx * dx + dz * dz;
        for (let j = lj0; j <= lj1; j++) {
          const wz = -0.5 + (j0 + j) / N;
          const row = j * sx;
          for (let i = li0; i <= li1; i++) {
            const wx = -0.5 + (i0 + i) / N;
            let dist: number;
            if (len2 === 0) {
              const ex = wx - ax;
              const ez = wz - az;
              dist = Math.sqrt(ex * ex + ez * ez);
            } else {
              let t = ((wx - ax) * dx + (wz - az) * dz) / len2;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const ex = wx - (ax + dx * t);
              const ez = wz - (az + dz * t);
              dist = Math.sqrt(ex * ex + ez * ez);
            }
            const warped = dist + (noise[row + i] - 0.5) * EDGE_WOBBLE;
            let cov = (TRAIL_RADIUS + TRAIL_FEATHER - warped) / (2 * TRAIL_FEATHER);
            if (cov <= 0) continue;
            if (cov > 1) cov = 1;
            cov = cov * cov * (3 - 2 * cov);
            if (cov > field[row + i]) field[row + i] = cov;
          }
        }
      };

      // Skeleton inside one cell: straight through for opposite neighbours, a rounded
      // quadratic corner for a turn, a hub for dead ends and junctions. Connectors
      // meet at edge midpoints, so neighbouring cells join without seams.
      const stampCurve = (
        p0x: number, p0z: number, qx: number, qz: number, p2x: number, p2z: number
      ): void => {
        const STEPS = 5;
        let prevX = p0x;
        let prevZ = p0z;
        for (let k = 1; k <= STEPS; k++) {
          const t = k / STEPS;
          const u = 1 - t;
          const cx = u * u * p0x + 2 * u * t * qx + t * t * p2x;
          const cz = u * u * p0z + 2 * u * t * qz + t * t * p2z;
          stamp(prevX, prevZ, cx, cz);
          prevX = cx;
          prevZ = cz;
        }
      };

      for (let c = 0; c < cells.length; c++) {
        const x = cells[c].x;
        const z = cells[c].z;
        const hasN = this.isValidTrail(grid, x, y, z - 1);
        const hasE = this.isValidTrail(grid, x + 1, y, z);
        const hasS = this.isValidTrail(grid, x, y, z + 1);
        const hasW = this.isValidTrail(grid, x - 1, y, z);
        const count = (hasN ? 1 : 0) + (hasE ? 1 : 0) + (hasS ? 1 : 0) + (hasW ? 1 : 0);

        if (count === 0) {
          stamp(x, z, x, z);
        } else if (count === 1) {
          stamp(x, z, x, z);
          if (hasN) stamp(x, z, x, z - 0.5);
          else if (hasE) stamp(x, z, x + 0.5, z);
          else if (hasS) stamp(x, z, x, z + 0.5);
          else stamp(x, z, x - 0.5, z);
        } else if (count === 2) {
          if ((hasE && hasW) || (hasN && hasS)) {
            if (hasE) stamp(x - 0.5, z, x + 0.5, z);
            else stamp(x, z - 0.5, x, z + 0.5);
          } else {
            const p0x = hasE ? x + 0.5 : hasW ? x - 0.5 : x;
            const p0z = hasE || hasW ? z : hasS ? z + 0.5 : z - 0.5;
            const p2x = hasS || hasN ? x : hasW ? x - 0.5 : x + 0.5;
            const p2z = hasS ? z + 0.5 : hasN ? z - 0.5 : z;
            stampCurve(p0x, p0z, x, z, p2x, p2z);
          }
        } else {
          stamp(x, z, x, z);
          if (hasN) stamp(x, z, x, z - 0.5);
          if (hasE) stamp(x, z, x + 0.5, z);
          if (hasS) stamp(x, z, x, z + 0.5);
          if (hasW) stamp(x, z, x - 0.5, z);
        }
      }

      const vmap = new Int32Array(sx * sz).fill(-1);
      const addVertex = (i: number, j: number, covRaw: number): number => {
        const si = j * sx + i;
        const existing = vmap[si];
        if (existing >= 0) return existing;
        const wx = -0.5 + (i0 + i) / N;
        const wz = -0.5 + (j0 + j) / N;
        const h = this.sampleSurface(sand, mountain, wx, wz, y - 0.5);
        positions.push(wx, h + LIFT, wz);

        const eps = 0.16;
        const hL = this.sampleSurface(sand, mountain, wx - eps, wz, h);
        const hR = this.sampleSurface(sand, mountain, wx + eps, wz, h);
        const hU = this.sampleSurface(sand, mountain, wx, wz - eps, h);
        const hD = this.sampleSurface(sand, mountain, wx, wz + eps, h);
        let nx = 0;
        let ny = 1;
        let nz = 0;
        if (Number.isFinite(hL) && Number.isFinite(hR) && Number.isFinite(hU) && Number.isFinite(hD)) {
          const dfdx = (hR - hL) / (2 * eps);
          const dfdz = (hD - hU) / (2 * eps);
          const inv = 1 / Math.sqrt(dfdx * dfdx + 1 + dfdz * dfdz);
          nx = -dfdx * inv;
          ny = inv;
          nz = -dfdz * inv;
        }
        normals.push(nx, ny, nz);
        uvs.push(wx * UV_SCALE, wz * UV_SCALE);

        const cov = Math.max(0, Math.min(1, covRaw));
        const edgeFactor = 0.8 + 0.25 * smoothstep(0.08, 0.85, cov);
        const variation = 0.9 + 0.18 * valueNoise(wx * 0.75 + 5.3, wz * 0.75 - 2.9, 331);
        const factor = edgeFactor * variation;
        colors.push(BASE_COLOR.r * factor, BASE_COLOR.g * factor, BASE_COLOR.b * factor);
        coverageAttr.push(cov);

        const newIndex = positions.length / 3 - 1;
        vmap[si] = newIndex;
        return newIndex;
      };

      for (let j = 0; j < sz - 1; j++) {
        for (let i = 0; i < sx - 1; i++) {
          const c00 = field[j * sx + i];
          const c10 = field[j * sx + i + 1];
          const c01 = field[(j + 1) * sx + i];
          const c11 = field[(j + 1) * sx + i + 1];
          const maxCov = Math.max(c00, c10, c01, c11);
          if (maxCov <= MIN_COVERAGE) continue;

          const a = addVertex(i, j, c00);
          const bIdx = addVertex(i + 1, j, c10);
          const cIdx = addVertex(i + 1, j + 1, c11);
          const d = addVertex(i, j + 1, c01);
          indices.push(a, cIdx, bIdx, a, d, cIdx);
        }
      }
    }

    const record: TrailChunk = { mesh: null, decorations: [] };
    if (positions.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      geo.setAttribute("aCoverage", new THREE.Float32BufferAttribute(coverageAttr, 1));
      geo.setIndex(indices);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      this.group.add(mesh);
      record.mesh = mesh;
    }
    if (ownedCells.length > 0) {
      this.buildDecorations(grid, sand, mountain, ownedCells, record);
    }
    this.chunks[cz * this.chunkCols + cx] = record;
  }

  private buildDecorations(
    grid: VoxelGrid,
    sand: SandTerrainBuilder,
    mountain: MountainMesher,
    cells: TrailCell[],
    record: TrailChunk
  ): void {
    const dummy = new THREE.Object3D();
    const pebbleMatrices: THREE.Matrix4[] = [];
    const pebbleColors: THREE.Color[] = [];
    const tuftMatrices: THREE.Matrix4[] = [];
    const tuftColors: THREE.Color[] = [];

    for (let c = 0; c < cells.length; c++) {
      const x = cells[c].x;
      const y = cells[c].y;
      const z = cells[c].z;

      for (let attempt = 0; attempt < 2; attempt++) {
        if (hashCell(x * 3 + attempt, z * 5 + attempt * 11, 501) > 0.45) continue;
        const angle = hashCell(x * 7 + attempt, z * 13 - attempt, 601) * Math.PI * 2;
        const radius = TRAIL_RADIUS + 0.02 + hashCell(x + attempt, z - attempt, 701) * 0.17;
        const px = x + Math.cos(angle) * radius;
        const pz = z + Math.sin(angle) * radius;
        const h = this.sampleSurface(sand, mountain, px, pz, y - 0.5);
        if (!Number.isFinite(h)) continue;
        const active = grid.isInBounds(Math.round(px), y, Math.round(pz)) &&
          grid.isStandable(Math.round(px), y, Math.round(pz));
        if (!active) continue;
        const size = 0.04 + hashCell(x - attempt, z + attempt, 801) * 0.045;
        const sx = size * (0.8 + hashCell(x, z + attempt, 811) * 0.55);
        const sy = size * (0.5 + hashCell(x + attempt, z, 821) * 0.35);
        const sz = size * (0.8 + hashCell(x + attempt, z + 3, 831) * 0.55);
        dummy.position.set(px, h + sy * 0.5, pz);
        dummy.rotation.set(0, hashCell(x + attempt, z + attempt, 841) * Math.PI * 2, 0);
        dummy.scale.set(sx, sy, sz);
        dummy.updateMatrix();
        pebbleMatrices.push(dummy.matrix.clone());
        const ci = Math.floor(hashCell(x - attempt, z - attempt, 851) * PEBBLE_COLORS.length);
        pebbleColors.push(new THREE.Color(PEBBLE_COLORS[Math.min(ci, PEBBLE_COLORS.length - 1)]));
      }

      if (hashCell(x * 5, z * 3, 901) < 0.11) {
        const angle = hashCell(x, z, 911) * Math.PI * 2;
        const radius = TRAIL_RADIUS + 0.1 + hashCell(x, z, 921) * 0.16;
        const cx = x + Math.cos(angle) * radius;
        const cz = z + Math.sin(angle) * radius;
        const h = this.sampleSurface(sand, mountain, cx, cz, y - 0.5);
        if (Number.isFinite(h)) {
          for (let b = 0; b < 3; b++) {
            const a = hashCell(x + b, z - b, 931) * Math.PI * 2;
            const ox = (hashCell(x - b, z + b, 941) - 0.5) * 0.09;
            const oz = (hashCell(x + b * 3, z + b, 951) - 0.5) * 0.09;
            const height = 0.16 + hashCell(x + b, z + b * 2, 961) * 0.16;
            const width = 0.065 + hashCell(x - b, z - b * 2, 971) * 0.04;
            dummy.position.set(cx + ox, h + height * 0.5, cz + oz);
            dummy.rotation.set(0, a, (hashCell(x + b, z, 981) - 0.5) * 0.35);
            dummy.scale.set(width, height, width);
            dummy.updateMatrix();
            tuftMatrices.push(dummy.matrix.clone());
            const ci = Math.floor(hashCell(x, z + b, 991) * TUFT_COLORS.length);
            tuftColors.push(new THREE.Color(TUFT_COLORS[Math.min(ci, TUFT_COLORS.length - 1)]));
          }
        }
      }
    }

    if (pebbleMatrices.length > 0) {
      const mesh = new THREE.InstancedMesh(this.pebbleGeometry, this.pebbleMaterial, pebbleMatrices.length);
      for (let i = 0; i < pebbleMatrices.length; i++) {
        mesh.setMatrixAt(i, pebbleMatrices[i]);
        mesh.setColorAt(i, pebbleColors[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      record.decorations.push(mesh);
    }
    if (tuftMatrices.length > 0) {
      const mesh = new THREE.InstancedMesh(this.tuftGeometry, this.tuftMaterial, tuftMatrices.length);
      for (let i = 0; i < tuftMatrices.length; i++) {
        mesh.setMatrixAt(i, tuftMatrices[i]);
        mesh.setColorAt(i, tuftColors[i]);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.group.add(mesh);
      record.decorations.push(mesh);
    }
  }

  private clearChunk(cx: number, cz: number): void {
    const index = cz * this.chunkCols + cx;
    const chunk = this.chunks[index];
    if (chunk === undefined || chunk === null) return;
    if (chunk.mesh !== null) {
      this.group.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
    }
    for (let i = 0; i < chunk.decorations.length; i++) {
      this.group.remove(chunk.decorations[i]);
      chunk.decorations[i].dispose();
    }
    this.chunks[index] = null;
  }

  private clearAllChunks(): void {
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        this.clearChunk(cx, cz);
      }
    }
    this.chunks = [];
    this.chunkCols = 0;
    this.chunkRows = 0;
  }

  public dispose(): void {
    this.clearAllChunks();
    this.scene.remove(this.group);
    this.material.dispose();
    this.albedo.dispose();
    this.normal.dispose();
    this.pebbleGeometry.dispose();
    this.pebbleMaterial.dispose();
    this.tuftGeometry.dispose();
    this.tuftMaterial.dispose();
  }
}
