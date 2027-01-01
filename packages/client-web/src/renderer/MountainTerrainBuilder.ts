import { BlockType, integerHash2, isSolidBlock, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import { CHUNK_SIZE, chunkColumns, chunkRows } from "./ChunkGrid";
import { MountainRockMaterial, mountainVertexColor } from "./MountainRockMaterial";
import type { SurfaceProbe } from "./SurfaceProbe";

const TOP_UV_SCALE = 0.34;
const WALL_UV_SCALE = 0.32;
const CLIFF_RECESS = 0.1;
const SLOPE_RECESS = 0.07;
const SKIRT_DEPTH = 4.0;
const WALL_BASE_TUCK = 0.24;
const CLIFF_SUBDIV = 2;
const NODE_SPACING = 0.5;

const enum RockCellKind {
  None = 0,
  Slope = 1,
  Cliff = 2
}

const enum Side {
  East = 0,
  West = 1,
  South = 2,
  North = 3
}

const SIDE_DX = [1, -1, 0, 0];
const SIDE_DZ = [0, 0, 1, -1];
const SIDE_OUT_X = [1, -1, 0, 0];
const SIDE_OUT_Z = [0, 0, 1, -1];

interface MeshBuffers {
  readonly positions: number[];
  readonly normals: number[];
  readonly colors: number[];
  readonly uvs: number[];
  readonly indices: number[];
}

function makeBuffers(): MeshBuffers {
  return { positions: [], normals: [], colors: [], uvs: [], indices: [] };
}

function smoothNoise(x: number, z: number, seed: number): number {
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

/** Sharp-crested fractal noise; lifts cliff tops into crags instead of smooth domes. */
function ridgedNoise(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.58;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    const v = 1 - Math.abs(2 * smoothNoise(x * freq, z * freq, seed + i * 37) - 1);
    sum += v * v * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}

/**
 * Renders the static rock layer (SlopeRock and CliffRock). Slope terrace tops stay
 * exactly at their logical height; non-walkable cliff caps are sculpted from a
 * blurred base plus ridged noise, then dropped to the terraces with recessed walls.
 * Built once from the authoritative grid; it never rewrites terrain.
 */
export class MountainTerrainBuilder {
  public readonly group = new THREE.Group();
  private readonly rockMaterial = new MountainRockMaterial();
  private readonly tmpColor = new THREE.Color();
  private activeGrid: VoxelGrid | null = null;
  private gridW = 0;
  private gridD = 0;
  private kind = new Uint8Array(0);
  private top = new Int16Array(0);
  /** Blurred macro height of each CliffRock cell, used as the cliff cap base. */
  private cliffBase = new Float32Array(0);
  /** 0..0.85 grass tint that softens the rock foot into the surrounding grove. */
  private greenFade = new Float32Array(0);
  /** Distance in cells from the massif edge (1 on the outer rock ring). */
  private cliffDepth = new Float32Array(0);
  private chunkMeshes: THREE.Mesh[] = [];

  public rebuildAll(grid: VoxelGrid): void {
    this.activeGrid = grid;
    this.gridW = grid.width;
    this.gridD = grid.depth;
    this.readColumns(grid);
    this.prepareGreenFade();
    this.prepareCliffField();
    this.clearMeshes();
    const cols = chunkColumns(grid.width);
    const rows = chunkRows(grid.depth);
    for (let cz = 0; cz < rows; cz++) {
      for (let cx = 0; cx < cols; cx++) {
        const geo = this.buildChunk(cx, cz);
        if (geo === null) continue;
        const mesh = new THREE.Mesh(geo, this.rockMaterial.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.group.add(mesh);
        this.chunkMeshes.push(mesh);
      }
    }
  }

  private clearMeshes(): void {
    for (let i = 0; i < this.chunkMeshes.length; i++) {
      const mesh = this.chunkMeshes[i];
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunkMeshes = [];
  }

  private readColumns(grid: VoxelGrid): void {
    const W = grid.width;
    const D = grid.depth;
    const size = W * D;
    this.kind = new Uint8Array(size);
    this.top = new Int16Array(size).fill(-1);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        for (let y = grid.height - 1; y >= 0; y--) {
          const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
          if (!isSolidBlock(type)) continue;
          if (type === BlockType.SlopeRock) {
            this.kind[z * W + x] = RockCellKind.Slope;
            this.top[z * W + x] = y;
          } else if (type === BlockType.CliffRock) {
            this.kind[z * W + x] = RockCellKind.Cliff;
            this.top[z * W + x] = y;
          }
          break;
        }
      }
    }
  }

  private prepareGreenFade(): void {
    const W = this.gridW;
    const D = this.gridD;
    this.greenFade = new Float32Array(W * D);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Slope) continue;
        let nearest = 4;
        for (let dz = -3; dz <= 3; dz++) {
          const nz = z + dz;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            const d = Math.max(Math.abs(dx), Math.abs(dz));
            if (d >= nearest || d === 0) continue;
            const outside = nx < 0 || nz < 0 || nx >= W || nz >= D;
            if (!outside && this.kind[nz * W + nx] !== RockCellKind.None) continue;
            nearest = d;
          }
        }
        this.greenFade[i] = nearest === 1 ? 0.94 : nearest === 2 ? 0.58 : nearest === 3 ? 0.22 : 0;
      }
    }
  }

  private prepareCliffField(): void {
    const W = this.gridW;
    const D = this.gridD;
    const size = W * D;
    let current = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      if (this.kind[i] === RockCellKind.Cliff) current[i] = this.top[i] + 0.5;
    }
    const weights = [1, 2, 1];
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float32Array(size);
      for (let z = 0; z < D; z++) {
        for (let x = 0; x < W; x++) {
          const i = z * W + x;
          if (this.kind[i] !== RockCellKind.Cliff) continue;
          let sum = 0;
          let total = 0;
          for (let dz = -1; dz <= 1; dz++) {
            const zz = z + dz;
            if (zz < 0 || zz >= D) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= W) continue;
              const j = zz * W + xx;
              if (this.kind[j] !== RockCellKind.Cliff) continue;
              const w = weights[dx + 1] * weights[dz + 1];
              sum += current[j] * w;
              total += w;
            }
          }
          next[i] = total > 0 ? sum / total : current[i];
        }
      }
      current = next;
    }
    this.cliffBase = current;
    this.cliffDepth = new Float32Array(size);
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Cliff) continue;
        let border = false;
        for (let dir = 0; dir < 4; dir++) {
          const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
          const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
          if (nx < 0 || nz < 0 || nx >= W || nz >= D ||
            this.kind[nz * W + nx] !== RockCellKind.Cliff) {
            border = true;
            break;
          }
        }
        if (!border) continue;
        this.cliffDepth[i] = 1;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % W;
      const z = (i / W) | 0;
      const next = this.cliffDepth[i] + 1;
      for (let dir = 0; dir < 4; dir++) {
        const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
        const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
        if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const ni = nz * W + nx;
        if (this.kind[ni] !== RockCellKind.Cliff || this.cliffDepth[ni] !== 0) continue;
        this.cliffDepth[ni] = next;
        queue[tail++] = ni;
      }
    }
    for (let i = 0; i < size; i++) {
      if (this.kind[i] === RockCellKind.Cliff && this.cliffDepth[i] === 0) {
        this.cliffDepth[i] = 1;
      }
    }
  }

  /**
   * Continuous visual height of the rock core. The rock mass grows out of the
   * ground: its outer ring sits just above the apron and the full cliff height is
   * reached several cells inward, so the crags flow into steep faces instead of
   * dropping off a single rim wall.
   */
  private cliffHeightAt(wx: number, wz: number): number {
    const W = this.gridW;
    const D = this.gridD;
    const x0 = Math.floor(wx);
    const z0 = Math.floor(wz);
    const tx = wx - x0;
    const tz = wz - z0;
    let sumBase = 0;
    let sumDepth = 0;
    let sumWeight = 0;
    for (let dz = 0; dz <= 1; dz++) {
      const z = z0 + dz;
      if (z < 0 || z >= D) continue;
      const wz1 = dz === 0 ? 1 - tz : tz;
      for (let dx = 0; dx <= 1; dx++) {
        const x = x0 + dx;
        if (x < 0 || x >= W) continue;
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Cliff) continue;
        const weight = (dx === 0 ? 1 - tx : tx) * wz1;
        sumBase += this.cliffBase[i] * weight;
        sumDepth += this.cliffDepth[i] * weight;
        sumWeight += weight;
      }
    }
    const ground = 1.5;
    if (sumWeight <= 1e-6) return ground;
    const depth = sumDepth / sumWeight;
    if (depth <= 1.01) return ground;

    // Vary how far the cliff climbs: some faces rise almost immediately, others
    // leave a broader rocky buttress or talus shoulder before the wall.
    const spanNoise = smoothNoise(wx * 0.12 + 4.7, wz * 0.12 - 3.1, 827);
    const riseSpan = 2.0 + spanNoise * 1.5;
    const t = Math.max(0, Math.min(1, (depth - 1.05) / riseSpan));
    const profile = t * t * (3 - 2 * t);
    const base = sumBase / sumWeight;
    const macro = ground + (base - ground) * profile;

    const bigRidge = ridgedNoise(wx * 0.085, wz * 0.085, 601) - 0.48;
    const crag = ridgedNoise(wx * 0.205 + 31.7, wz * 0.205 - 17.3, 643) - 0.48;
    const amp = 1.45 + Math.max(0, base - 8.5) * 0.25;
    const relief = (bigRidge * 1.55 + crag * 0.85) * amp * profile;
    return Math.max(ground + 0.02 * profile, macro + relief);
  }

  private topKindAt(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.gridW || z >= this.gridD) return RockCellKind.None;
    return this.kind[z * this.gridW + x];
  }

  private topSurfaceAt(x: number, z: number): number {
    return this.top[z * this.gridW + x] + 0.5;
  }

  private cornerTopAt(x: number, z: number, kind: number, cornerIX: number, cornerIZ: number): number {
    if (kind === RockCellKind.Cliff) return this.cliffHeightAt(cornerIX - 0.5, cornerIZ - 0.5);
    return this.topSurfaceAt(x, z);
  }

  /** Logical top of any non-rock column (grove, beach) used to foot the walls. */
  private groundSurfaceAt(grid: VoxelGrid, x: number, z: number): number {
    if (x < 0 || z < 0 || x >= grid.width || z >= grid.depth) return 0.5;
    for (let y = grid.height - 1; y >= 0; y--) {
      const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
      if (isSolidBlock(type)) return y + 0.5;
    }
    return 0.5;
  }

  private buildChunk(cx: number, cz: number): THREE.BufferGeometry | null {
    const W = this.gridW;
    const x0 = cx * CHUNK_SIZE;
    const x1 = Math.min(W - 1, x0 + CHUNK_SIZE - 1);
    const z0 = cz * CHUNK_SIZE;
    const z1 = Math.min(this.gridD - 1, z0 + CHUNK_SIZE - 1);
    const b = makeBuffers();
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const kind = this.topKindAt(x, z);
        if (kind === RockCellKind.None) continue;
        if (kind === RockCellKind.Cliff) this.addCliffTop(b, x, z);
        else this.addSlopeTop(b, x, z);
        for (let side = 0; side < 4; side++) this.addWall(b, x, z, kind, side);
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

  /** Flat, exact-height top of a walkable rock terrace cell. */
  private addSlopeTop(b: MeshBuffers, x: number, z: number): void {
    const base = b.positions.length / 3;
    const wx = x - 0.5;
    const wz = z - 0.5;
    const h = this.topSurfaceAt(x, z);
    const corners: readonly [number, number][] = [
      [wx, wz], [wx + 1, wz], [wx + 1, wz + 1], [wx, wz + 1]
    ];
    for (let c = 0; c < 4; c++) {
      const px = corners[c][0];
      const pz = corners[c][1];
      b.positions.push(px, h, pz);
      b.normals.push(0, 1, 0);
      b.uvs.push(px * TOP_UV_SCALE, pz * TOP_UV_SCALE);
      mountainVertexColor(
        this.tmpColor, px, h, pz, "topSlope", this.greenFade[z * this.gridW + x]
      );
      b.colors.push(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
    }
    // A=0 (north-west), B=1 (north-east), C=2 (south-east), D=3 (south-west).
    b.indices.push(base, base + 3, base + 1, base + 1, base + 3, base + 2);
  }

  /** Sculpted, triangulated cliff cap: 2 x 2 sub-quads per grid cell. */
  private addCliffTop(b: MeshBuffers, x: number, z: number): void {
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
        heights[iz * nodes + ix] = this.cliffHeightAt(wxs[ix], wzs[iz]);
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
        mountainVertexColor(this.tmpColor, px, h, pz, "topCliff");
        b.colors.push(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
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

  private neighborSurface(
    grid: VoxelGrid, nx: number, nz: number, cornerIX: number, cornerIZ: number
  ): number {
    const nKind = this.topKindAt(nx, nz);
    if (nKind === RockCellKind.None) return this.groundSurfaceAt(grid, nx, nz);
    if (nKind === RockCellKind.Cliff) return this.cliffHeightAt(cornerIX - 0.5, cornerIZ - 0.5);
    return this.topSurfaceAt(nx, nz);
  }

  private addWall(
    b: MeshBuffers, x: number, z: number, kind: number, side: Side
  ): void {
    const grid = this.activeGrid;
    if (grid === null) return;
    const nx = x + SIDE_DX[side];
    const nz = z + SIDE_DZ[side];
    const nKind = this.topKindAt(nx, nz);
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
    const top0 = this.cornerTopAt(x, z, kind, c0x, c0z);
    const top1 = this.cornerTopAt(x, z, kind, c1x, c1z);
    const n0 = this.neighborSurface(grid, nx, nz, c0x, c0z);
    const n1 = this.neighborSurface(grid, nx, nz, c1x, c1z);
    if (nKind !== RockCellKind.None && top0 <= n0 + 0.01 && top1 <= n1 + 0.01) return;

    const outX = SIDE_OUT_X[side];
    const outZ = SIDE_OUT_Z[side];
    let base0 = Math.min(n0, top0) - WALL_BASE_TUCK;
    let base1 = Math.min(n1, top1) - WALL_BASE_TUCK;
    let skirt = false;
    if (nKind === RockCellKind.None && top0 <= n0 + 0.02 && top1 <= n1 + 0.02) {
      // Same-level outer rim: a short rock/soil skirt hides any seam with the smoothed sand.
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
    // Row-major vertex order (v outer, u inner) matches v * cols + u everywhere.
    for (let v = 0; v < rows; v++) {
      const s = v / segY;
      for (let u = 0; u < cols; u++) {
        const t = u / segX;
        const px = startWX + edgeDX * t;
        const pz = startWZ + edgeDZ * t;
        // The cliff top is subdivided into two segments per cell; sample the same
        // height at the edge midpoint so wall and cap share every vertex height.
        const top = kind === RockCellKind.Cliff && !skirt
          ? this.cliffHeightAt(px, pz)
          : top0 + (top1 - top0) * t;
        const base = base0 + (base1 - base0) * t;
        const y = base + (top - base) * s;
        let recess = 0;
        if (recessMax > 0) {
          const wobble = smoothNoise(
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
        mountainVertexColor(this.tmpColor, localX, y, localZ, "wall");
        if (skirt) this.tmpColor.multiplyScalar(0.82);
        b.colors.push(this.tmpColor.r, this.tmpColor.g, this.tmpColor.b);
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

  /** Topmost rendered rock surface at a world point; false outside rock columns. */
  public sampleSurface(wx: number, wz: number, out: SurfaceProbe): boolean {
    if (this.gridW === 0) return false;
    const x = Math.floor(wx + 0.5);
    const z = Math.floor(wz + 0.5);
    if (x < 0 || z < 0 || x >= this.gridW || z >= this.gridD) return false;
    const kind = this.kind[z * this.gridW + x];
    if (kind === RockCellKind.None) return false;
    if (kind === RockCellKind.Slope) {
      out.height = this.topSurfaceAt(x, z);
      out.normalY = 1;
      out.rock = true;
      return true;
    }
    const eps = 0.35;
    const h = this.cliffHeightAt(wx, wz);
    const gx = (this.cliffHeightAt(wx + eps, wz) - this.cliffHeightAt(wx - eps, wz)) / (2 * eps);
    const gz = (this.cliffHeightAt(wx, wz + eps) - this.cliffHeightAt(wx, wz - eps)) / (2 * eps);
    out.height = h;
    out.normalY = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
    out.rock = true;
    return true;
  }

  public dispose(): void {
    this.clearMeshes();
    this.rockMaterial.dispose();
  }
}
