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
  MountainSample,
  writeFieldNormal
} from "./MountainHeightField";
import { MountainLodHeights } from "./MountainLodHeights";
import { MountainMaterial } from "./MountainMaterial";
import { mountainGreeneryCeiling } from "./MountainPalette";
import { buildMountainSkirtGeometry } from "./MountainSkirt";
import {
  CAVITY_SPAN,
  MountainSurfacing,
  computeCavity,
  updateCavityRect
} from "./MountainSurfacing";
import type { SurfaceProbe } from "./SurfaceProbe";

const MOUNTAIN_LOD_LEVELS = [4, 2, 1] as const;
type MountainLodSamples = (typeof MOUNTAIN_LOD_LEVELS)[number];

// Camera distance to a chunk centre at which render LODs switch, with hysteresis bands.
const LOD_NEAR_ENTER = 100;
const LOD_NEAR_EXIT = 130;
const LOD_MID_ENTER = 240;
const LOD_MID_EXIT = 300;
// LOD is re-evaluated at most this often, and only after noticeable camera movement.
const LOD_UPDATE_INTERVAL_MS = 200;
const LOD_CAMERA_MOVE_EPSILON_SQ = 3 * 3;
// Dither crossfade between LOD geometries, with a bounded number of simultaneous fades.
const LOD_FADE_DURATION_MS = 560;
const MAX_ACTIVE_LOD_FADES = 24;
// Border-band heights relax over this duration when a neighbour changes LOD, so a
// seam vertex does not jump between the stitched and full-field height in one frame.
const BOUNDARY_TWEEN_MS = 440;
// Fine-side boundary vertices blend onto a coarser neighbour's chord over this many
// full-resolution samples (2 logical cells), avoiding both cracks and hard ridges.
const BOUNDARY_BLEND_SAMPLES = 8;

function mountainLodIndex(samples: MountainLodSamples): number {
  return samples === 4 ? 0 : samples === 2 ? 1 : 2;
}

function chooseMountainLod(
  distance: number, current: MountainLodSamples
): MountainLodSamples {
  if (current === 4) {
    if (distance <= LOD_NEAR_EXIT) return 4;
    if (distance <= LOD_MID_EXIT) return 2;
    return 1;
  }
  if (current === 2) {
    if (distance < LOD_NEAR_ENTER) return 4;
    if (distance > LOD_MID_EXIT) return 1;
    return 2;
  }
  if (distance < LOD_NEAR_ENTER) return 4;
  if (distance < LOD_MID_ENTER) return 2;
  return 1;
}

interface ChunkBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly minY: number;
  readonly maxY: number;
}

interface ChunkCellRange {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly lcx0: number;
  readonly lcx1: number;
  readonly lcz0: number;
  readonly lcz1: number;
}

function distanceToChunkCenter(
  bounds: ChunkBounds, x: number, y: number, z: number
): number {
  const dx = x - (bounds.minX + bounds.maxX) * 0.5;
  const dy = y - (bounds.minY + bounds.maxY) * 0.5;
  const dz = z - (bounds.minZ + bounds.maxZ) * 0.5;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

interface LodFade {
  /** Outgoing old-LOD mesh rendered with the inverted (complementary) dither. */
  readonly mesh: THREE.Mesh;
  readonly outgoingMaterial: THREE.MeshStandardMaterial;
  readonly outgoingKeep: THREE.IUniform;
  readonly incomingMaterial: THREE.MeshStandardMaterial;
  readonly incomingKeep: THREE.IUniform;
  readonly startMs: number;
}

interface StitchTween {
  readonly geometry: THREE.BufferGeometry;
  readonly indices: Uint32Array;
  readonly from: Float32Array;
  readonly to: Float32Array;
  readonly startMs: number;
}

interface MountainChunk {
  readonly cx: number;
  readonly cz: number;
  mesh: THREE.Mesh | null;
  bounds: ChunkBounds | null;
  /** LOD currently attached to mesh.geometry. */
  lod: MountainLodSamples;
  /** Next LOD waiting for a free fade slot. */
  pendingLod: MountainLodSamples | null;
  /** Outgoing LOD mesh fading out over the new geometry. */
  fade: LodFade | null;
  /** Active border-height relaxation after a neighbour LOD swap. */
  stitchTween: StitchTween | null;
  /** Prebuilt geometry per MOUNTAIN_LOD_LEVELS entry; swapped without rebuilding. */
  geometries: (THREE.BufferGeometry | null)[];
}

interface BuiltField {
  readonly field: MountainHeightField | null;
  readonly cavity: Float32Array;
}

export class MountainMesher {
  public readonly group = new THREE.Group();
  private readonly mountainMaterial = new MountainMaterial();
  private readonly surfacing = new MountainSurfacing();
  private readonly lodHeights = new MountainLodHeights();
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
  private readonly lodCamera = new THREE.Vector3();
  private hasLodCamera = false;
  private lastLodUpdateMs = -Infinity;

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

    const previousMaxHeight = field.maxHeight;
    const rect = field.updateGround(
      grid, changedColumns, this.topType, this.topY, this.groundTopY, this.groundSandCells
    );
    if (rect === null) return;
    this.lodHeights.updateRect(
      field, rect.nodeMinIx, rect.nodeMaxIx, rect.nodeMinIz, rect.nodeMaxIz
    );
    // Heights changed inside the returned rect; cavity (and therefore baked
    // colour/masks) can change up to CAVITY_SPAN samples away from it.
    const ex0 = Math.max(0, rect.nodeMinIx - CAVITY_SPAN);
    const ex1 = Math.min(field.cols - 1, rect.nodeMaxIx + CAVITY_SPAN);
    const ez0 = Math.max(0, rect.nodeMinIz - CAVITY_SPAN);
    const ez1 = Math.min(field.rows - 1, rect.nodeMaxIz + CAVITY_SPAN);
    updateCavityRect(field, this.cavity, ex0, ex1, ez0, ez1);
    if (Math.abs(field.maxHeight - previousMaxHeight) > 1e-6) {
      // Snow line and lowland ceiling depend on maxHeight across the whole field.
      this.surfacing.rebuildAll(field, this.cavity);
      this.mountainMaterial.setFieldData(field, this.surfacing);
    } else {
      this.surfacing.updateRect(field, this.cavity, ex0, ex1, ez0, ez1);
      this.mountainMaterial.updateFieldData();
    }
    const cx0 = Math.max(0, Math.floor(rect.minCellX / CHUNK_SIZE));
    const cx1 = Math.min(this.chunkCols - 1, Math.floor(rect.maxCellX / CHUNK_SIZE));
    const cz0 = Math.max(0, Math.floor(rect.minCellZ / CHUNK_SIZE));
    const cz1 = Math.min(this.chunkRows - 1, Math.floor(rect.maxCellZ / CHUNK_SIZE));
    const boundaryRefresh = new Set<number>();
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        this.rebuildChunk(cx, cz);
        this.addBoundaryNeighborhood(boundaryRefresh, cx, cz);
      }
    }
    this.refreshBoundarySet(boundaryRefresh);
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
    if (built.field !== null) {
      this.lodHeights.rebuild(built.field);
      this.surfacing.rebuildAll(built.field, built.cavity);
      this.mountainMaterial.setFieldData(built.field, this.surfacing);
    }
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
          this.setChunkGeometries(cx, cz, null, null);
        }
      }
    }
    this.refreshAllBoundaryStitches();
  }

  /**
   * Advances LOD fades/tweens and (throttled) LOD selection. Returns true only when
   * the cached shadow map must be refreshed: LOD swaps keep the outgoing mesh as
   * shadow caster during the fade, so shadows change when the fade finishes.
   */
  public updateLod(cameraPosition: THREE.Vector3, nowMs: number, force = false): boolean {
    if (this.field === null) return false;
    const shadowChanged = this.advanceLodFades(nowMs);
    this.advanceStitchTweens(nowMs);
    const evaluate =
      force || !this.hasLodCamera ||
      (nowMs - this.lastLodUpdateMs >= LOD_UPDATE_INTERVAL_MS &&
        this.cameraMovedEnough(cameraPosition));
    if (evaluate) {
      this.lodCamera.copy(cameraPosition);
      this.hasLodCamera = true;
      this.lastLodUpdateMs = nowMs;
      for (let i = 0; i < this.chunks.length; i++) {
        const chunk = this.chunks[i];
        if (
          chunk === undefined || chunk === null ||
          chunk.mesh === null || chunk.bounds === null
        ) continue;
        const distance = distanceToChunkCenter(
          chunk.bounds, cameraPosition.x, cameraPosition.y, cameraPosition.z
        );
        const nextLod = chooseMountainLod(distance, chunk.lod);
        chunk.pendingLod = nextLod === chunk.lod ? null : nextLod;
      }
      if (force) {
        let changed = false;
        const boundaryRefresh = new Set<number>();
        for (let i = 0; i < this.chunks.length; i++) {
          const chunk = this.chunks[i];
          if (chunk === undefined || chunk === null) continue;
          if (this.applyPendingLodImmediately(chunk)) {
            changed = true;
            this.addBoundaryNeighborhood(boundaryRefresh, chunk.cx, chunk.cz);
          }
        }
        if (boundaryRefresh.size > 0) {
          this.refreshBoundarySet(boundaryRefresh, false, nowMs);
        }
        return changed || shadowChanged;
      }
    }
    this.startPendingLodFades(nowMs, cameraPosition);
    return shadowChanged;
  }

  private cameraMovedEnough(cameraPosition: THREE.Vector3): boolean {
    const dx = cameraPosition.x - this.lodCamera.x;
    const dy = cameraPosition.y - this.lodCamera.y;
    const dz = cameraPosition.z - this.lodCamera.z;
    return dx * dx + dy * dy + dz * dz >= LOD_CAMERA_MOVE_EPSILON_SQ;
  }

  private advanceLodFades(nowMs: number): boolean {
    let completed = false;
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null || chunk.fade === null) continue;
      const fade = chunk.fade;
      const progress = (nowMs - fade.startMs) / LOD_FADE_DURATION_MS;
      if (progress >= 1) {
        this.removeChunkFade(chunk);
        completed = true;
      } else {
        const clamped = Math.max(0, progress);
        const eased = clamped * clamped * (3 - 2 * clamped);
        fade.outgoingKeep.value = 1 - eased;
        fade.incomingKeep.value = eased;
      }
    }
    return completed;
  }

  private removeChunkFade(chunk: MountainChunk): void {
    const fade = chunk.fade;
    if (fade === null) return;
    chunk.fade = null;
    this.group.remove(fade.mesh);
    fade.outgoingMaterial.dispose();
    fade.incomingMaterial.dispose();
    if (chunk.mesh !== null) {
      chunk.mesh.castShadow = true;
      chunk.mesh.material = this.mountainMaterial.material;
    }
  }

  private clearStitchTween(chunk: MountainChunk): void {
    chunk.stitchTween = null;
  }

  private advanceStitchTweens(nowMs: number): void {
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null || chunk.stitchTween === null) continue;
      const tween = chunk.stitchTween;
      const mesh = chunk.mesh;
      if (mesh === null || mesh.geometry !== tween.geometry) {
        chunk.stitchTween = null;
        continue;
      }
      const positionAttr = tween.geometry.getAttribute("position");
      if (!(positionAttr instanceof THREE.BufferAttribute)) {
        chunk.stitchTween = null;
        continue;
      }
      const progress = Math.min(
        1,
        Math.max(0, (nowMs - tween.startMs) / BOUNDARY_TWEEN_MS)
      );
      const eased = progress * progress * (3 - 2 * progress);
      for (let k = 0; k < tween.indices.length; k++) {
        const from = tween.from[k];
        positionAttr.setY(
          tween.indices[k],
          from + (tween.to[k] - from) * eased
        );
      }
      positionAttr.needsUpdate = true;
      if (progress >= 1) chunk.stitchTween = null;
    }
  }

  private startPendingLodFades(nowMs: number, cameraPosition: THREE.Vector3): void {
    let active = 0;
    const pending: { chunk: MountainChunk; distance: number }[] = [];
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null) continue;
      if (chunk.fade !== null) active++;
      if (chunk.fade !== null || chunk.pendingLod === null) continue;
      if (chunk.mesh === null || chunk.bounds === null) {
        chunk.pendingLod = null;
        continue;
      }
      pending.push({
        chunk,
        distance: distanceToChunkCenter(
          chunk.bounds, cameraPosition.x, cameraPosition.y, cameraPosition.z
        )
      });
    }
    if (active >= MAX_ACTIVE_LOD_FADES || pending.length === 0) return;
    pending.sort((a, b) => a.distance - b.distance);
    const switched = new Set<number>();
    const boundaryNeighborhood = new Set<number>();
    for (let i = 0; i < pending.length; i++) {
      if (active >= MAX_ACTIVE_LOD_FADES) break;
      const chunk = pending[i].chunk;
      const targetLod = chunk.pendingLod;
      chunk.pendingLod = null;
      if (targetLod === null || targetLod === chunk.lod || chunk.mesh === null) continue;
      const nextGeometry = chunk.geometries[mountainLodIndex(targetLod)];
      if (nextGeometry === null) continue;
      this.clearStitchTween(chunk);
      const outFade = this.mountainMaterial.createLodFadeMaterial(true);
      const inFade = this.mountainMaterial.createLodFadeMaterial(false);
      outFade.keepUniform.value = 1;
      inFade.keepUniform.value = 0;
      const outgoing = new THREE.Mesh(chunk.mesh.geometry, outFade.material);
      // The outgoing geometry keeps casting the old (cached) shadow while the
      // incoming one is still mostly discarded, so shadows do not pop at swap.
      outgoing.castShadow = true;
      outgoing.receiveShadow = false;
      outgoing.matrixAutoUpdate = false;
      outgoing.updateMatrix();
      outgoing.renderOrder = 1;
      this.group.add(outgoing);
      chunk.mesh.geometry = nextGeometry;
      chunk.mesh.material = inFade.material;
      chunk.mesh.castShadow = false;
      chunk.lod = targetLod;
      chunk.fade = {
        mesh: outgoing,
        outgoingMaterial: outFade.material,
        outgoingKeep: outFade.keepUniform,
        incomingMaterial: inFade.material,
        incomingKeep: inFade.keepUniform,
        startMs: nowMs
      };
      switched.add(chunk.cz * this.chunkCols + chunk.cx);
      this.addBoundaryNeighborhood(boundaryNeighborhood, chunk.cx, chunk.cz);
      active++;
    }
    // Incoming geometries need their final stitch immediately (they are hidden by
    // the fade); existing neighbours relax their border heights over time.
    for (const index of switched) {
      const cx = index % this.chunkCols;
      const cz = Math.floor(index / this.chunkCols);
      this.refreshChunkBoundaryStitch(cx, cz, false, nowMs);
    }
    for (const index of boundaryNeighborhood) {
      if (switched.has(index)) continue;
      const cx = index % this.chunkCols;
      const cz = Math.floor(index / this.chunkCols);
      this.refreshChunkBoundaryStitch(cx, cz, true, nowMs);
    }
  }

  private applyPendingLodImmediately(chunk: MountainChunk): boolean {
    const targetLod = chunk.pendingLod;
    chunk.pendingLod = null;
    if (targetLod === null || targetLod === chunk.lod || chunk.mesh === null) return false;
    const nextGeometry = chunk.geometries[mountainLodIndex(targetLod)];
    if (nextGeometry === null) return false;
    this.cancelChunkFade(chunk);
    this.clearStitchTween(chunk);
    chunk.mesh.geometry = nextGeometry;
    chunk.mesh.castShadow = true;
    chunk.lod = targetLod;
    return true;
  }

  /** Removes any pending switch/fading outgoing mesh before geometry is rebuilt or removed. */
  private cancelChunkFade(chunk: MountainChunk): void {
    chunk.pendingLod = null;
    this.removeChunkFade(chunk);
  }

  private coarserNeighborStride(cx: number, cz: number, ownStride: number): number {
    if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) return 0;
    const neighbor = this.chunks[cz * this.chunkCols + cx];
    if (
      neighbor === undefined || neighbor === null ||
      neighbor.mesh === null || neighbor.bounds === null
    ) return 0;
    const stride = MOUNTAIN_SAMPLES_PER_CELL / neighbor.lod;
    return stride > ownStride ? stride : 0;
  }

  private addBoundaryNeighborhood(out: Set<number>, cx: number, cz: number): void {
    const add = (x: number, z: number): void => {
      if (x < 0 || z < 0 || x >= this.chunkCols || z >= this.chunkRows) return;
      out.add(z * this.chunkCols + x);
    };
    add(cx, cz);
    add(cx - 1, cz);
    add(cx + 1, cz);
    add(cx, cz - 1);
    add(cx, cz + 1);
  }

  private refreshBoundarySet(
    indices: Set<number>, tween = false, nowMs = 0
  ): void {
    for (const index of indices) {
      const cx = index % this.chunkCols;
      const cz = Math.floor(index / this.chunkCols);
      this.refreshChunkBoundaryStitch(cx, cz, tween, nowMs);
    }
  }

  private refreshAllBoundaryStitches(): void {
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        this.refreshChunkBoundaryStitch(cx, cz);
      }
    }
  }

  /**
   * Keeps shared chunk borders watertight across LODs without vertical aprons.
   * Border-band vertices sample the shared rendered heights; where a neighbour is
   * coarser, the finer side blends its border band onto the coarser neighbour's
   * chord (distance-weighted over BOUNDARY_BLEND_SAMPLES so no hard crease forms).
   */
  private refreshChunkBoundaryStitch(
    cx: number, cz: number, tween = false, nowMs = 0
  ): void {
    const field = this.field;
    if (field === null) return;
    if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) return;
    const chunk = this.chunks[cz * this.chunkCols + cx];
    if (chunk === undefined || chunk === null) return;
    if (chunk.mesh === null) {
      chunk.stitchTween = null;
      return;
    }
    const range = this.chunkCellRange(cx, cz);
    if (range === null) return;
    const positionAttr = chunk.mesh.geometry.getAttribute("position");
    if (!(positionAttr instanceof THREE.BufferAttribute)) return;
    const position = positionAttr;
    const S = MOUNTAIN_SAMPLES_PER_CELL;
    const samples = chunk.lod;
    const stride = S / samples;
    const cols = field.cols;
    const rows = field.rows;
    const cellsX = field.cellsX;
    const cellsZ = field.cellsZ;
    const baseIx = range.lcx0 * S;
    const baseIz = range.lcz0 * S;
    const cellsChunkX = range.lcx1 - range.lcx0 + 1;
    const cellsChunkZ = range.lcz1 - range.lcz0 + 1;
    const nw = cellsChunkX * samples + 1;
    const nh = cellsChunkZ * samples + 1;
    const widthSamples = cellsChunkX * S;
    const heightSamples = cellsChunkZ * S;
    const blend = BOUNDARY_BLEND_SAMPLES;
    const northCoarser = this.coarserNeighborStride(cx, cz - 1, stride);
    const southCoarser = this.coarserNeighborStride(cx, cz + 1, stride);
    const westCoarser = this.coarserNeighborStride(cx - 1, cz, stride);
    const eastCoarser = this.coarserNeighborStride(cx + 1, cz, stride);
    const chordX = (fieldIz: number, t: number, k: number): number => {
      const t0 = Math.floor(t / k) * k;
      const t1 = t0 + k;
      if (t0 < 0 || t1 >= cols) return NaN;
      const frac = (t - t0) / k;
      const y0 = this.lodHeights.getHeight(field, t0, fieldIz);
      const y1 = this.lodHeights.getHeight(field, t1, fieldIz);
      return y0 + (y1 - y0) * frac;
    };
    const chordZ = (fieldIx: number, t: number, k: number): number => {
      const t0 = Math.floor(t / k) * k;
      const t1 = t0 + k;
      if (t0 < 0 || t1 >= rows) return NaN;
      const frac = (t - t0) / k;
      const y0 = this.lodHeights.getHeight(field, fieldIx, t0);
      const y1 = this.lodHeights.getHeight(field, fieldIx, t1);
      return y0 + (y1 - y0) * frac;
    };
    const activeX = (ownLcz: number, neighborLcz: number, fieldIx: number): boolean => {
      if (
        ownLcz < 0 || ownLcz >= cellsZ ||
        neighborLcz < 0 || neighborLcz >= cellsZ
      ) return false;
      const bothActive = (lc: number): boolean =>
        lc >= 0 && lc < cellsX &&
        field.cellActive[ownLcz * cellsX + lc] !== 0 &&
        field.cellActive[neighborLcz * cellsX + lc] !== 0;
      if (fieldIx % S === 0) {
        const lc = fieldIx / S;
        return bothActive(lc - 1) || bothActive(lc);
      }
      return bothActive(Math.floor(fieldIx / S));
    };
    const activeZ = (ownLcx: number, neighborLcx: number, fieldIz: number): boolean => {
      if (
        ownLcx < 0 || ownLcx >= cellsX ||
        neighborLcx < 0 || neighborLcx >= cellsX
      ) return false;
      const bothActive = (lc: number): boolean =>
        lc >= 0 && lc < cellsZ &&
        field.cellActive[lc * cellsX + ownLcx] !== 0 &&
        field.cellActive[lc * cellsX + neighborLcx] !== 0;
      if (fieldIz % S === 0) {
        const lc = fieldIz / S;
        return bothActive(lc - 1) || bothActive(lc);
      }
      return bothActive(Math.floor(fieldIz / S));
    };

    const changedIndices: number[] = [];
    const targetYs: number[] = [];
    const recordY = (vertexIndex: number, y: number): void => {
      if (position.getY(vertexIndex) !== y) {
        changedIndices.push(vertexIndex);
        targetYs.push(y);
      }
    };

    for (let iz = 0; iz < nh; iz++) {
      const dN = iz * stride;
      const dS = heightSamples - dN;
      const nearN = dN < blend;
      const nearS = dS < blend;
      const fieldIz = baseIz + dN;
      const vertexRow = iz * nw;
      for (let ix = 0; ix < nw; ix++) {
        const dW = ix * stride;
        const dE = widthSamples - dW;
        const nearW = dW < blend;
        const nearE = dE < blend;
        if (!nearN && !nearS && !nearW && !nearE) continue;
        const fieldIx = baseIx + dW;
        const baseY = this.lodHeights.getHeight(field, fieldIx, fieldIz);
        const onBoundary = dN === 0 || dS === 0 || dW === 0 || dE === 0;
        let sumW = 0;
        let sumWCorr = 0;
        let maxW = 0;
        const addContribution = (
          coarser: number, dist: number, active: boolean, targetY: number
        ): void => {
          if (coarser === 0 || dist >= blend || !active || Number.isNaN(targetY)) return;
          if (onBoundary && dist !== 0) return;
          const w = 1 - dist / blend;
          if (w <= 0) return;
          const corr = targetY - baseY;
          sumW += w;
          sumWCorr += w * corr;
          if (w > maxW) maxW = w;
        };
        if (nearN && northCoarser > 0) {
          addContribution(
            northCoarser, dN,
            activeX(range.lcz0, range.lcz0 - 1, fieldIx),
            chordX(baseIz, fieldIx, northCoarser)
          );
        }
        if (nearS && southCoarser > 0) {
          addContribution(
            southCoarser, dS,
            activeX(range.lcz1, range.lcz1 + 1, fieldIx),
            chordX(baseIz + heightSamples, fieldIx, southCoarser)
          );
        }
        if (nearW && westCoarser > 0) {
          addContribution(
            westCoarser, dW,
            activeZ(range.lcx0, range.lcx0 - 1, fieldIz),
            chordZ(baseIx, fieldIz, westCoarser)
          );
        }
        if (nearE && eastCoarser > 0) {
          addContribution(
            eastCoarser, dE,
            activeZ(range.lcx1, range.lcx1 + 1, fieldIz),
            chordZ(baseIx + widthSamples, fieldIz, eastCoarser)
          );
        }
        const target = sumW > 0 ? baseY + (sumWCorr / sumW) * maxW : baseY;
        recordY(vertexRow + ix, target);
      }
    }
    if (changedIndices.length === 0) {
      if (tween) chunk.stitchTween = null;
      return;
    }
    if (!tween) {
      chunk.stitchTween = null;
      for (let k = 0; k < changedIndices.length; k++) {
        position.setY(changedIndices[k], targetYs[k]);
      }
      position.needsUpdate = true;
      return;
    }
    const count = changedIndices.length;
    const indices = new Uint32Array(count);
    const from = new Float32Array(count);
    const to = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      indices[k] = changedIndices[k];
      from[k] = position.getY(changedIndices[k]);
      to[k] = targetYs[k];
    }
    chunk.stitchTween = {
      geometry: chunk.mesh.geometry,
      indices,
      from,
      to,
      startMs: nowMs
    };
  }

  private chunkCellRange(cx: number, cz: number): ChunkCellRange | null {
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
    return {
      x0,
      x1,
      z0,
      z1,
      lcx0: x0 - fieldMinX,
      lcx1: x1 - fieldMinX,
      lcz0: z0 - fieldMinZ,
      lcz1: z1 - fieldMinZ
    };
  }

  private computeChunkBounds(range: ChunkCellRange): ChunkBounds | null {
    const field = this.field;
    if (field === null) return null;
    const S = MOUNTAIN_SAMPLES_PER_CELL;
    const cols = field.cols;
    const heights = field.heights;
    const ix0 = range.lcx0 * S;
    const ix1 = (range.lcx1 + 1) * S;
    const iz0 = range.lcz0 * S;
    const iz1 = (range.lcz1 + 1) * S;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let iz = iz0; iz <= iz1; iz++) {
      const row = iz * cols;
      for (let ix = ix0; ix <= ix1; ix++) {
        const h = heights[row + ix];
        if (h < minY) minY = h;
        if (h > maxY) maxY = h;
      }
    }
    if (!Number.isFinite(minY)) {
      minY = 0;
      maxY = 0;
    }
    return {
      minX: range.x0 - 0.5,
      maxX: range.x1 + 0.5,
      minZ: range.z0 - 0.5,
      maxZ: range.z1 + 0.5,
      minY,
      maxY
    };
  }

  private rebuildChunk(cx: number, cz: number): void {
    const field = this.field;
    if (field === null) {
      this.setChunkGeometries(cx, cz, null, null);
      return;
    }
    const range = this.chunkCellRange(cx, cz);
    if (range === null) {
      this.setChunkGeometries(cx, cz, null, null);
      return;
    }
    let active = false;
    for (let lcz = range.lcz0; lcz <= range.lcz1 && !active; lcz++) {
      const row = lcz * field.cellsX;
      for (let lcx = range.lcx0; lcx <= range.lcx1; lcx++) {
        if (field.cellActive[row + lcx] !== 0) {
          active = true;
          break;
        }
      }
    }
    if (!active) {
      this.setChunkGeometries(cx, cz, null, null);
      return;
    }
    const geometries: (THREE.BufferGeometry | null)[] = [];
    for (let i = 0; i < MOUNTAIN_LOD_LEVELS.length; i++) {
      geometries.push(this.buildChunkGeometry(cx, cz, MOUNTAIN_LOD_LEVELS[i]));
    }
    this.setChunkGeometries(cx, cz, geometries, this.computeChunkBounds(range));
  }

  private buildChunkGeometry(
    cx: number, cz: number, samplesPerCell: MountainLodSamples
  ): THREE.BufferGeometry | null {
    const field = this.field;
    if (field === null) return null;
    const range = this.chunkCellRange(cx, cz);
    if (range === null) return null;
    const { x0, x1, z0, z1, lcx0, lcx1, lcz0, lcz1 } = range;
    const S = MOUNTAIN_SAMPLES_PER_CELL;
    const stride = S / samplesPerCell;
    const cellsX = field.cellsX;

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
    const nw = (x1 - x0 + 1) * samplesPerCell + 1;
    const nh = (z1 - z0 + 1) * samplesPerCell + 1;
    const nodeCount = nw * nh;
    const positions = new Float32Array(nodeCount * 3);
    const normals = new Float32Array(nodeCount * 3);
    // Surfaces read LOD-independent albedo from the full-field texture; the
    // vertex colour attributes only carry baked wall colours for the skirt.
    const colors = new Uint8Array(nodeCount * 3).fill(255);
    const grain = new Uint8Array(nodeCount);
    const wall = new Uint8Array(nodeCount);

    for (let iz = 0; iz < nh; iz++) {
      const fieldIz = baseIz + iz * stride;
      const wz = field.originZ + fieldIz * MOUNTAIN_STEP;
      for (let ix = 0; ix < nw; ix++) {
        const fieldIx = baseIx + ix * stride;
        const localIdx = iz * nw + ix;
        positions[localIdx * 3] = field.originX + fieldIx * MOUNTAIN_STEP;
        positions[localIdx * 3 + 1] = this.lodHeights.getHeight(
          field, fieldIx, fieldIz
        );
        positions[localIdx * 3 + 2] = wz;
        writeFieldNormal(field, fieldIx, fieldIz, normals, localIdx * 3);
      }
    }

    const indices = new Uint32Array(
      activeCells * samplesPerCell * samplesPerCell * 6
    );
    let ptr = 0;
    for (let lcz = lcz0; lcz <= lcz1; lcz++) {
      for (let lcx = lcx0; lcx <= lcx1; lcx++) {
        if (field.cellActive[lcz * cellsX + lcx] === 0) continue;
        const localCx = lcx - lcx0;
        const localCz = lcz - lcz0;
        const vx0 = localCx * samplesPerCell;
        const vz0 = localCz * samplesPerCell;
        for (let qz = 0; qz < samplesPerCell; qz++) {
          for (let qx = 0; qx < samplesPerCell; qx++) {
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
    surface.setAttribute("color", new THREE.Uint8BufferAttribute(colors, 3, true));
    surface.setAttribute("aGrain", new THREE.Uint8BufferAttribute(grain, 1, true));
    surface.setAttribute("aWall", new THREE.Uint8BufferAttribute(wall, 1, true));
    surface.setIndex(new THREE.BufferAttribute(indices, 1));

    const parts: THREE.BufferGeometry[] = [surface];
    const skirt = buildMountainSkirtGeometry(
      field, this.surfacing, this.lodHeights, x0, x1, z0, z1, samplesPerCell
    );
    if (skirt !== null) parts.push(skirt);
    if (parts.length === 1) {
      surface.computeBoundingSphere();
      return surface;
    }
    const merged = mergeGeometries(parts, false);
    for (let i = 0; i < parts.length; i++) parts[i].dispose();
    if (merged === null) return null;
    merged.computeBoundingSphere();
    return merged;
  }

  private disposeGeometryList(list: (THREE.BufferGeometry | null)[]): void {
    for (let i = 0; i < list.length; i++) {
      const geo = list[i];
      if (geo !== null) geo.dispose();
      list[i] = null;
    }
  }

  private setChunkGeometries(
    cx: number,
    cz: number,
    geometries: (THREE.BufferGeometry | null)[] | null,
    bounds: ChunkBounds | null
  ): void {
    const idx = cz * this.chunkCols + cx;
    let chunk = this.chunks[idx];
    if (geometries === null || bounds === null) {
      if (chunk === undefined || chunk === null) return;
      this.cancelChunkFade(chunk);
      this.clearStitchTween(chunk);
      if (chunk.mesh !== null) {
        this.group.remove(chunk.mesh);
        chunk.mesh = null;
      }
      this.disposeGeometryList(chunk.geometries);
      chunk.bounds = null;
      return;
    }
    let oldGeometries: (THREE.BufferGeometry | null)[] | null = null;
    if (chunk === undefined || chunk === null) {
      chunk = {
        cx,
        cz,
        mesh: null,
        bounds: null,
        lod: MOUNTAIN_LOD_LEVELS[0],
        pendingLod: null,
        fade: null,
        stitchTween: null,
        geometries: [null, null, null]
      };
      this.chunks[idx] = chunk;
    } else {
      oldGeometries = chunk.geometries;
      this.cancelChunkFade(chunk);
      this.clearStitchTween(chunk);
    }
    chunk.geometries = geometries;
    chunk.bounds = bounds;

    let lod: MountainLodSamples = chunk.lod;
    if (chunk.mesh === null && this.hasLodCamera) {
      const distance = distanceToChunkCenter(
        bounds, this.lodCamera.x, this.lodCamera.y, this.lodCamera.z
      );
      lod = chooseMountainLod(distance, MOUNTAIN_LOD_LEVELS[0]);
    }
    let lodIdx = mountainLodIndex(lod);
    let geo = geometries[lodIdx];
    if (geo === null) {
      lodIdx = geometries.findIndex((candidate) => candidate !== null);
      if (lodIdx < 0) {
        this.clearStitchTween(chunk);
        if (chunk.mesh !== null) {
          this.group.remove(chunk.mesh);
          chunk.mesh = null;
        }
        this.disposeGeometryList(chunk.geometries);
        chunk.bounds = null;
        if (oldGeometries !== null) this.disposeGeometryList(oldGeometries);
        return;
      }
      lod = MOUNTAIN_LOD_LEVELS[lodIdx];
      geo = geometries[lodIdx];
    }
    chunk.lod = lod;
    this.clearStitchTween(chunk);
    if (chunk.mesh === null) {
      const mesh = new THREE.Mesh(geo as THREE.BufferGeometry, this.mountainMaterial.material);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      chunk.mesh = mesh;
      this.group.add(mesh);
    } else {
      chunk.mesh.geometry = geo as THREE.BufferGeometry;
    }
    if (oldGeometries !== null) this.disposeGeometryList(oldGeometries);
  }

  private clearChunkMeshes(): void {
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null) continue;
      this.cancelChunkFade(chunk);
      this.clearStitchTween(chunk);
      if (chunk.mesh !== null) {
        this.group.remove(chunk.mesh);
        chunk.mesh = null;
      }
      this.disposeGeometryList(chunk.geometries);
      chunk.bounds = null;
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
    if (!this.field.sampleSurface(
      wx, wz, this.sampleScratch, this.lodHeights.surfaceHeights
    )) return NaN;
    return this.sampleScratch.height;
  }

  /** Exact visual mountain surface (including the wide skirt over low ground). */
  public sampleSurface(wx: number, wz: number, out: SurfaceProbe): boolean {
    if (this.field === null) return false;
    if (!this.field.sampleSurface(
      wx, wz, this.sampleScratch, this.lodHeights.surfaceHeights
    )) return false;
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
