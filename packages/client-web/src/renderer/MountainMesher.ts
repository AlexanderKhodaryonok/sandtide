import { BlockType, VoxelGrid, isSolidBlock } from "@sandtide/core-sim";
import * as THREE from "three";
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
      // Same diagonal (a-c) as MountainHeightField.sampleSurface.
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

export class MountainMesher {
  public readonly group = new THREE.Group();
  private readonly mountainMaterial = new MountainMaterial();
  private readonly sampleScratch: MountainSample = { height: 0, normalY: 1 };
  private mesh: THREE.Mesh | null = null;
  private skirtMesh: THREE.Mesh | null = null;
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
    const groundSand = new Float32Array(total);
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const flat = z * W + x;
        for (let y = H - 1; y >= 0; y--) {
          const bt = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
          if (!isSolidBlock(bt)) continue;
          topY[flat] = y;
          if (bt === BlockType.SlopeRock) topType[flat] = 1;
          else if (bt === BlockType.CliffRock) topType[flat] = 2;
          else {
            groundTopY[flat] = y;
            groundSand[flat] =
              bt === BlockType.DrySand || bt === BlockType.WetSand ? 1 : 0;
          }
          break;
        }
      }
    }
    this.topType = topType;
    this.topY = topY;

    const field = MountainHeightField.build(grid, topType, topY, groundTopY, groundSand);
    this.field = field;
    if (field === null) {
      this.setGeometries(null, null);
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

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setIndex(new THREE.BufferAttribute(buildTerrainIndices(field), 1));
    geo.computeVertexNormals();

    const ore = new Float32Array(nodeCount);
    for (let i = 0; i < nodeCount; i++) ore[i] = field.oreRatio[i];
    geo.setAttribute("aGround", new THREE.BufferAttribute(field.groundSand, 1));
    geo.setAttribute("aRock", new THREE.BufferAttribute(field.rockBase, 1));
    geo.setAttribute("aOre", new THREE.BufferAttribute(ore, 1));
    geo.setAttribute("aCavity", new THREE.BufferAttribute(computeCavity(field), 1));
    geo.computeBoundingSphere();

    this.mountainMaterial.setSnowLine(field.maxHeight);
    const skirt = buildMountainSkirtGeometry(field);
    this.setGeometries(geo, skirt);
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

  private setGeometries(
    surface: THREE.BufferGeometry | null,
    skirt: THREE.BufferGeometry | null
  ): void {
    if (this.mesh === null) {
      if (surface === null) return;
      this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mountainMaterial.material);
      this.skirtMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mountainMaterial.material);
      this.mesh.castShadow = true;
      this.mesh.receiveShadow = true;
      this.skirtMesh.castShadow = true;
      this.skirtMesh.receiveShadow = true;
      this.group.add(this.mesh, this.skirtMesh);
    }
    const skirtMesh = this.skirtMesh as THREE.Mesh;
    this.mesh.geometry.dispose();
    skirtMesh.geometry.dispose();
    if (surface === null) {
      this.mesh.geometry = new THREE.BufferGeometry();
      skirtMesh.geometry = new THREE.BufferGeometry();
      this.mesh.visible = false;
      skirtMesh.visible = false;
      return;
    }
    this.mesh.geometry = surface;
    this.mesh.visible = true;
    if (skirt !== null) {
      skirtMesh.geometry = skirt;
      skirtMesh.visible = true;
    } else {
      skirtMesh.geometry = new THREE.BufferGeometry();
      skirtMesh.visible = false;
    }
  }

  public dispose(): void {
    if (this.mesh !== null) {
      this.mesh.geometry.dispose();
      this.mesh = null;
    }
    if (this.skirtMesh !== null) {
      this.skirtMesh.geometry.dispose();
      this.skirtMesh = null;
    }
    while (this.group.children.length > 0) this.group.remove(this.group.children[0]);
    this.mountainMaterial.dispose();
  }
}
