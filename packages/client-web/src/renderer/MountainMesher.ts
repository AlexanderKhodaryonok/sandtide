import { BlockType, VoxelGrid, isSolidBlock } from "@sandtide/core-sim";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkRows
} from "./ChunkGrid";
import {
  MOUNTAIN_SAMPLES_PER_CELL,
  MOUNTAIN_STEP,
  MountainHeightField,
  MountainSample
} from "./MountainHeightField";
import { MountainMaterial, mountainGreeneryCeiling } from "./MountainMaterial";
import { buildMountainSkirtGeometry } from "./MountainSkirt";
import type { SurfaceProbe } from "./SurfaceProbe";

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function computeCavity(field: MountainHeightField): Float32Array {
  const cols = field.cols;
  const rows = field.rows;
  const heights = field.heights;
  const cavity = new Float32Array(heights.length);
  const span = 4;
  for (let iz = 0; iz < rows; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const idx = iz * cols + ix;
      if (field.used[idx] !== 1) continue;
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
      if (farCount > 0) {
        cavity[idx] = clamp01((farSum / farCount - heights[idx]) / 0.8);
      }
    }
  }
  return cavity;
}

interface MountainChunk {
  readonly cx: number;
  readonly cz: number;
  mesh: THREE.Mesh | null;
}

interface BuiltField {
  readonly field: MountainHeightField | null;
  readonly cavity: Float32Array;
}

export class MountainMesher {
  public readonly group = new THREE.Group();
  private readonly mountainMaterial = new MountainMaterial();
  private readonly sampleScratch: MountainSample = { height: 0, normalY: 1 };
  private readonly chunks: (MountainChunk | null)[] = [];
  private chunkCols = 0;
  private chunkRows = 0;
  private gridW = 0;
  private gridD = 0;
  private topType: Uint8Array = new Uint8Array(0);
  private topY: Int16Array = new Int16Array(0);
  private groundTopY: Int16Array = new Int16Array(0);
  private groundSandCells: Float32Array = new Float32Array(0);
  private field: MountainHeightField | null = null;
  private cavity: Float32Array = new Float32Array(0);

  public rebuildAll(grid: VoxelGrid): void {
    this.clearChunkMeshes();
    this.gridW = grid.width;
    this.gridD = grid.depth;
    this.chunkCols = chunkColumns(grid.width);
    this.chunkRows = chunkRows(grid.depth);
    this.chunks.length = this.chunkCols * this.chunkRows;
    this.chunks.fill(null);
    const total = grid.width * grid.depth;
    this.topType = new Uint8Array(total);
    this.topY = new Int16Array(total).fill(-1);
    this.groundTopY = new Int16Array(total).fill(-1);
    this.groundSandCells = new Float32Array(total);
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        this.scanColumn(grid, x, z);
      }
    }
    const built = this.buildFieldFromArrays(grid);
    this.applyField(built);
    this.rebuildAllActiveChunks();
  }

  public rebuildDirty(
    grid: VoxelGrid,
    changedCells: readonly { x: number; z: number }[]
  ): void {
    const field = this.field;
    if (field === null || changedCells.length === 0) return;

    // The mountain field only samples the grid inside its coarse footprint (+1 cell).
    const coarseX0 = field.minCellX - 1;
    const coarseX1 = field.minCellX + field.cellsX;
    const coarseZ0 = field.minCellZ - 1;
    const coarseZ1 = field.minCellZ + field.cellsZ;
    const W = grid.width;
    const seenColumns = new Set<number>();
    const changedColumns: { x: number; z: number }[] = [];
    let insideCoarse = false;
    let topologyChanged = false;
    for (let i = 0; i < changedCells.length; i++) {
      const c = changedCells[i];
      if (c.x < 0 || c.z < 0 || c.x >= W || c.z >= grid.depth) continue;
      const flat = c.z * W + c.x;
      if (seenColumns.has(flat)) continue;
      seenColumns.add(flat);
      const oldTop = this.topType[flat];
      this.scanColumn(grid, c.x, c.z);
      if (this.topType[flat] !== oldTop) topologyChanged = true;
      changedColumns.push(c);
      if (c.x >= coarseX0 && c.x <= coarseX1 && c.z >= coarseZ0 && c.z <= coarseZ1) {
        insideCoarse = true;
      }
    }
    if (!insideCoarse && !topologyChanged) return;

    if (topologyChanged) {
      const built = this.buildFieldFromArrays(grid);
      this.applyField(built);
      if (built.field === null) {
        this.clearChunkMeshes();
        return;
      }
      this.rebuildAllActiveChunks();
      return;
    }

    const rect = field.updateGround(
      grid, changedColumns, this.topType, this.topY, this.groundTopY, this.groundSandCells
    );
    if (rect === null) return;
    this.mountainMaterial.setSnowLine(field.maxHeight);
    const cx0 = Math.max(0, Math.floor(rect.minCellX / CHUNK_SIZE));
    const cx1 = Math.min(this.chunkCols - 1, Math.floor(rect.maxCellX / CHUNK_SIZE));
    const cz0 = Math.max(0, Math.floor(rect.minCellZ / CHUNK_SIZE));
    const cz1 = Math.min(this.chunkRows - 1, Math.floor(rect.maxCellZ / CHUNK_SIZE));
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        this.rebuildChunk(cx, cz);
      }
    }
  }

  private scanColumn(grid: VoxelGrid, x: number, z: number): void {
    const W = grid.width;
    const H = grid.height;
    const flat = z * W + x;
    let topType = 0;
    let topY = -1;
    let groundTopY = -1;
    let groundSand = 0;
    for (let y = H - 1; y >= 0; y--) {
      const bt = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
      if (!isSolidBlock(bt)) continue;
      topY = y;
      if (bt === BlockType.SlopeRock) topType = 1;
      else if (bt === BlockType.CliffRock) topType = 2;
      else {
        groundTopY = y;
        groundSand = bt === BlockType.DrySand || bt === BlockType.WetSand ? 1 : 0;
      }
      break;
    }
    this.topType[flat] = topType;
    this.topY[flat] = topY;
    this.groundTopY[flat] = groundTopY;
    this.groundSandCells[flat] = groundSand;
  }

  private buildFieldFromArrays(grid: VoxelGrid): BuiltField {
    const field = MountainHeightField.build(
      grid, this.topType, this.topY, this.groundTopY, this.groundSandCells
    );
    return {
      field,
      cavity: field === null ? new Float32Array(0) : computeCavity(field)
    };
  }

  private applyField(built: BuiltField): void {
    this.field = built.field;
    this.cavity = built.cavity;
    if (built.field !== null) this.mountainMaterial.setSnowLine(built.field.maxHeight);
  }

  private rebuildAllActiveChunks(): void {
    const field = this.field;
    if (field === null) return;
    const maxX = field.minCellX + field.cellsX - 1;
    const maxZ = field.minCellZ + field.cellsZ - 1;
    const cx0 = Math.max(0, Math.floor(field.minCellX / CHUNK_SIZE));
    const cx1 = Math.min(this.chunkCols - 1, Math.floor(maxX / CHUNK_SIZE));
    const cz0 = Math.max(0, Math.floor(field.minCellZ / CHUNK_SIZE));
    const cz1 = Math.min(this.chunkRows - 1, Math.floor(maxZ / CHUNK_SIZE));
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        if (cx >= cx0 && cx <= cx1 && cz >= cz0 && cz <= cz1) {
          this.rebuildChunk(cx, cz);
        } else {
          this.setChunkGeometry(cx, cz, null);
        }
      }
    }
  }

  private rebuildChunk(cx: number, cz: number): void {
    const geo = this.buildChunkGeometry(cx, cz);
    this.setChunkGeometry(cx, cz, geo);
  }

  private buildChunkGeometry(cx: number, cz: number): THREE.BufferGeometry | null {
    const field = this.field;
    if (field === null) return null;
    const fieldMinX = field.minCellX;
    const fieldMinZ = field.minCellZ;
    const fieldMaxX = fieldMinX + field.cellsX - 1;
    const fieldMaxZ = fieldMinZ + field.cellsZ - 1;
    const x0 = Math.max(cx * CHUNK_SIZE, fieldMinX);
    const x1 = Math.min((cx + 1) * CHUNK_SIZE - 1, fieldMaxX);
    const z0 = Math.max(cz * CHUNK_SIZE, fieldMinZ);
    const z1 = Math.min((cz + 1) * CHUNK_SIZE - 1, fieldMaxZ);
    if (x0 > x1 || z0 > z1) return null;

    const S = MOUNTAIN_SAMPLES_PER_CELL;
    const cols = field.cols;
    const cellsX = field.cellsX;
    const lcx0 = x0 - fieldMinX;
    const lcx1 = x1 - fieldMinX;
    const lcz0 = z0 - fieldMinZ;
    const lcz1 = z1 - fieldMinZ;

    let activeCells = 0;
    for (let lcz = lcz0; lcz <= lcz1; lcz++) {
      const row = lcz * cellsX;
      for (let lcx = lcx0; lcx <= lcx1; lcx++) {
        if (field.cellActive[row + lcx] !== 0) activeCells++;
      }
    }
    if (activeCells === 0) return null;

    const baseIx = lcx0 * S;
    const baseIz = lcz0 * S;
    const nw = (x1 - x0 + 1) * S + 1;
    const nh = (z1 - z0 + 1) * S + 1;
    const nodeCount = nw * nh;
    const positions = new Float32Array(nodeCount * 3);
    const normals = new Float32Array(nodeCount * 3);
    const ground = new Float32Array(nodeCount);
    const rock = new Float32Array(nodeCount);
    const ore = new Float32Array(nodeCount);
    const cavity = new Float32Array(nodeCount);

    for (let iz = 0; iz < nh; iz++) {
      const fieldIz = baseIz + iz;
      const wz = field.originZ + fieldIz * MOUNTAIN_STEP;
      for (let ix = 0; ix < nw; ix++) {
        const fieldIx = baseIx + ix;
        const fieldIdx = fieldIz * cols + fieldIx;
        const localIdx = iz * nw + ix;
        positions[localIdx * 3] = field.originX + fieldIx * MOUNTAIN_STEP;
        positions[localIdx * 3 + 1] = field.heights[fieldIdx];
        positions[localIdx * 3 + 2] = wz;
        ground[localIdx] = field.groundSand[fieldIdx];
        rock[localIdx] = field.rockBase[fieldIdx];
        ore[localIdx] = field.oreRatio[fieldIdx];
        cavity[localIdx] = this.cavity[fieldIdx];
      }
    }

    // Accumulate smooth normals from every incident active triangle, including
    // one logical cell of halo quads around the chunk so seams shade identically.
    const addTriangleNormal = (
      aIx: number, aIz: number,
      bIx: number, bIz: number,
      cIx: number, cIz: number
    ): void => {
      const ax = field.originX + aIx * MOUNTAIN_STEP;
      const ay = field.heights[(aIz * cols + aIx)];
      const az = field.originZ + aIz * MOUNTAIN_STEP;
      const bx = field.originX + bIx * MOUNTAIN_STEP;
      const by = field.heights[(bIz * cols + bIx)];
      const bz = field.originZ + bIz * MOUNTAIN_STEP;
      const cx = field.originX + cIx * MOUNTAIN_STEP;
      const cy = field.heights[(cIz * cols + cIx)];
      const cz = field.originZ + cIz * MOUNTAIN_STEP;
      const cbx = cx - bx;
      const cby = cy - by;
      const cbz = cz - bz;
      const abx = ax - bx;
      const aby = ay - by;
      const abz = az - bz;
      const nx = cby * abz - cbz * aby;
      const ny = cbz * abx - cbx * abz;
      const nz = cbx * aby - cby * abx;
      const add = (ix: number, iz: number): void => {
        const lx = ix - baseIx;
        const lz = iz - baseIz;
        if (lx < 0 || lz < 0 || lx >= nw || lz >= nh) return;
        const li = (lz * nw + lx) * 3;
        normals[li] += nx;
        normals[li + 1] += ny;
        normals[li + 2] += nz;
      };
      add(aIx, aIz);
      add(bIx, bIz);
      add(cIx, cIz);
    };

    const haloCx0 = Math.max(0, lcx0 - 1);
    const haloCx1 = Math.min(cellsX - 1, lcx1 + 1);
    const haloCz0 = Math.max(0, lcz0 - 1);
    const haloCz1 = Math.min(field.cellsZ - 1, lcz1 + 1);
    for (let lcz = haloCz0; lcz <= haloCz1; lcz++) {
      for (let lcx = haloCx0; lcx <= haloCx1; lcx++) {
        if (field.cellActive[lcz * cellsX + lcx] === 0) continue;
        const bx = lcx * S;
        const bz = lcz * S;
        for (let qz = 0; qz < S; qz++) {
          for (let qx = 0; qx < S; qx++) {
            const ax = bx + qx;
            const az = bz + qz;
            const dx = ax + 1;
            const dz = az + 1;
            // Same diagonal (a-c) as the mesh indices and sampleSurface.
            addTriangleNormal(ax, az, dx, dz, dx, az);
            addTriangleNormal(ax, az, ax, dz, dx, dz);
          }
        }
      }
    }
    for (let i = 0; i < nodeCount; i++) {
      const li = i * 3;
      const len = Math.hypot(normals[li], normals[li + 1], normals[li + 2]);
      if (len > 1e-12) {
        normals[li] /= len;
        normals[li + 1] /= len;
        normals[li + 2] /= len;
      } else {
        normals[li] = 0;
        normals[li + 1] = 1;
        normals[li + 2] = 0;
      }
    }

    const indices = new Uint32Array(activeCells * S * S * 6);
    let ptr = 0;
    for (let lcz = lcz0; lcz <= lcz1; lcz++) {
      for (let lcx = lcx0; lcx <= lcx1; lcx++) {
        if (field.cellActive[lcz * cellsX + lcx] === 0) continue;
        const localCx = lcx - lcx0;
        const localCz = lcz - lcz0;
        const vx0 = localCx * S;
        const vz0 = localCz * S;
        for (let qz = 0; qz < S; qz++) {
          for (let qx = 0; qx < S; qx++) {
            const a = (vz0 + qz) * nw + (vx0 + qx);
            const b = a + 1;
            const d = a + nw;
            const c = d + 1;
            indices[ptr++] = a;
            indices[ptr++] = c;
            indices[ptr++] = b;
            indices[ptr++] = a;
            indices[ptr++] = d;
            indices[ptr++] = c;
          }
        }
      }
    }

    const surface = new THREE.BufferGeometry();
    surface.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    surface.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    surface.setAttribute("aGround", new THREE.BufferAttribute(ground, 1));
    surface.setAttribute("aRock", new THREE.BufferAttribute(rock, 1));
    surface.setAttribute("aOre", new THREE.BufferAttribute(ore, 1));
    surface.setAttribute("aCavity", new THREE.BufferAttribute(cavity, 1));
    surface.setIndex(new THREE.BufferAttribute(indices, 1));

    const skirt = buildMountainSkirtGeometry(field, x0, x1, z0, z1);
    if (skirt === null) {
      surface.computeBoundingSphere();
      return surface;
    }
    const merged = mergeGeometries([surface, skirt], false);
    surface.dispose();
    skirt.dispose();
    if (merged === null) return null;
    merged.computeBoundingSphere();
    return merged;
  }

  private setChunkGeometry(
    cx: number, cz: number, geo: THREE.BufferGeometry | null
  ): void {
    const idx = cz * this.chunkCols + cx;
    let chunk = this.chunks[idx];
    if (geo === null) {
      if (chunk !== undefined && chunk !== null && chunk.mesh !== null) {
        this.group.remove(chunk.mesh);
        chunk.mesh.geometry.dispose();
        chunk.mesh = null;
      }
      return;
    }
    if (chunk === undefined || chunk === null) {
      chunk = { cx, cz, mesh: null };
      this.chunks[idx] = chunk;
    }
    if (chunk.mesh === null) {
      const mesh = new THREE.Mesh(geo, this.mountainMaterial.material);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunk.mesh = mesh;
      this.group.add(mesh);
    } else {
      chunk.mesh.geometry.dispose();
      chunk.mesh.geometry = geo;
    }
  }

  private clearChunkMeshes(): void {
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null || chunk.mesh === null) continue;
      this.group.remove(chunk.mesh);
      chunk.mesh.geometry.dispose();
      chunk.mesh = null;
    }
  }

  /** Highest rock height that still receives the grassy lowland colouring. */
  public get vegetationCeiling(): number {
    return this.field === null ? 0 : mountainGreeneryCeiling(this.field.maxHeight);
  }

  /** Rendered mountain surface on logical SlopeRock cells, or NaN elsewhere. */
  public sampleHeight(wx: number, wz: number): number {
    const x = Math.floor(wx + 0.5);
    const z = Math.floor(wz + 0.5);
    if (x < 0 || z < 0 || x >= this.gridW || z >= this.gridD) return NaN;
    const flat = z * this.gridW + x;
    if (this.topType[flat] !== 1 || this.field === null) return NaN;
    if (!this.field.sampleSurface(wx, wz, this.sampleScratch)) return NaN;
    return this.sampleScratch.height;
  }

  /** Exact visual mountain surface (including the wide skirt over low ground). */
  public sampleSurface(wx: number, wz: number, out: SurfaceProbe): boolean {
    if (this.field === null) return false;
    if (!this.field.sampleSurface(wx, wz, this.sampleScratch)) return false;
    out.height = this.sampleScratch.height;
    out.normalY = this.sampleScratch.normalY;
    out.rock = true;
    return true;
  }

  public dispose(): void {
    this.clearChunkMeshes();
    while (this.group.children.length > 0) this.group.remove(this.group.children[0]);
    this.mountainMaterial.dispose();
  }
}
