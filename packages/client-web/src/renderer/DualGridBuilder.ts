import { BlockType, isSolidBlock, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkRows,
  parseChunkKey
} from "./ChunkGrid";

const COLORS: Record<number, number> = {
  [BlockType.DriftwoodPlank]: 0x92400e,
  [BlockType.SluiceClosed]: 0xdc2626,
  [BlockType.Doubloon]: 0xfbbf24
};

// A doubloon plate is a low flat tile on the floor of its cell, not a full block.
const DOUBLOON_PLATE_HEIGHT = 0.18;
const DOUBLOON_BEVEL = 0.26;

interface TileBucket {
  geo: THREE.BufferGeometry;
  color: number;
  flat: boolean;
  items: { x: number; y: number; z: number }[];
}

interface DualChunk {
  visuals: THREE.InstancedMesh[];
  pick: THREE.InstancedMesh | null;
}

function createRoundedTileGeometry(
  tl: boolean, tr: boolean, br: boolean, bl: boolean,
  height: number, bevel: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const h = 0.5;
  const r = bevel;

  if (tl) {
    shape.moveTo(-h, h);
  } else {
    shape.moveTo(-h, h - r);
    shape.quadraticCurveTo(-h, h, -h + r, h);
  }
  if (tr) {
    shape.lineTo(h, h);
  } else {
    shape.lineTo(h - r, h);
    shape.quadraticCurveTo(h, h, h, h - r);
  }
  if (br) {
    shape.lineTo(h, -h);
  } else {
    shape.lineTo(h, -h + r);
    shape.quadraticCurveTo(h, -h, h - r, -h);
  }
  if (bl) {
    shape.lineTo(-h, -h);
  } else {
    shape.lineTo(-h + r, -h);
    shape.quadraticCurveTo(-h, -h, -h, -h + r);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 0.08,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.04,
    bevelThickness: 0.04
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height * 0.5 - 0.04, 0);
  return geo;
}

export class DualGridBuilder {
  private readonly geoCache = new Map<number, THREE.BufferGeometry>();
  private readonly materialCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly pickGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly pickMaterial = new THREE.MeshBasicMaterial();
  private doubloonGeometry: THREE.BufferGeometry | null = null;
  private readonly dummy = new THREE.Object3D();

  private targetGroup: THREE.Group | null = null;
  private gridW = 0;
  private gridD = 0;
  private chunkCols = 0;
  private chunkRows = 0;
  private chunks: (DualChunk | null)[] = [];

  private getDoubloonGeometry(): THREE.BufferGeometry {
    if (this.doubloonGeometry === null) {
      const geo = createRoundedTileGeometry(
        false, false, false, false, DOUBLOON_PLATE_HEIGHT, DOUBLOON_BEVEL
      );
      geo.translate(0, -0.5 + DOUBLOON_PLATE_HEIGHT * 0.5, 0);
      this.doubloonGeometry = geo;
    }
    return this.doubloonGeometry;
  }

  private getGeometry(mask: number): THREE.BufferGeometry {
    let geo = this.geoCache.get(mask);
    if (!geo) {
      const n = (mask & 1) !== 0;
      const e = (mask & 2) !== 0;
      const s = (mask & 4) !== 0;
      const w = (mask & 8) !== 0;
      geo = createRoundedTileGeometry(n || w, n || e, s || e, s || w, 1.0, 0.14);
      this.geoCache.set(mask, geo);
    }
    return geo;
  }

  private getMaterial(color: number, flat: boolean): THREE.MeshStandardMaterial {
    const key = `${color}_${flat ? 1 : 0}`;
    let mat = this.materialCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: flat ? 0.94 : 0.78,
        metalness: flat ? 0.01 : 0.05,
        flatShading: flat
      });
      this.materialCache.set(key, mat);
    }
    return mat;
  }

  public rebuildAll(grid: VoxelGrid, targetGroup: THREE.Group): void {
    this.targetGroup = targetGroup;
    this.gridW = grid.width;
    this.gridD = grid.depth;
    this.chunkCols = chunkColumns(grid.width);
    this.chunkRows = chunkRows(grid.depth);
    this.chunks = new Array(this.chunkCols * this.chunkRows).fill(null);
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        this.rebuildChunk(grid, cx, cz);
      }
    }
  }

  public rebuildDirty(grid: VoxelGrid, dirty: Set<string>): void {
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      this.rebuildChunk(grid, cx, cz);
    }
  }

  private clearChunk(cx: number, cz: number): void {
    const index = cz * this.chunkCols + cx;
    const chunk = this.chunks[index];
    if (chunk === undefined || chunk === null || this.targetGroup === null) return;
    for (let i = 0; i < chunk.visuals.length; i++) {
      const mesh = chunk.visuals[i];
      this.targetGroup.remove(mesh);
      mesh.dispose();
    }
    if (chunk.pick !== null) {
      this.targetGroup.remove(chunk.pick);
      chunk.pick.dispose();
    }
    this.chunks[index] = null;
  }

  private rebuildChunk(grid: VoxelGrid, cx: number, cz: number): void {
    if (this.targetGroup === null) return;
    this.clearChunk(cx, cz);
    const x0 = cx * CHUNK_SIZE;
    const x1 = Math.min(grid.width - 1, (cx + 1) * CHUNK_SIZE - 1);
    const z0 = cz * CHUNK_SIZE;
    const z1 = Math.min(grid.depth - 1, (cz + 1) * CHUNK_SIZE - 1);
    const buckets = new Map<string, TileBucket>();
    let pickCount = 0;

    for (let y = 0; y < grid.height; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const idx = grid.getIndex(x, y, z);
          const type = grid.blockType[idx] as BlockType;
          if (type === BlockType.Air || type === BlockType.SluiceOpen) continue;
          pickCount++;
          if (
            type === BlockType.DrySand || type === BlockType.WetSand ||
            type === BlockType.GrassSoil ||
            type === BlockType.SlopeRock || type === BlockType.CliffRock
          ) continue;

          if (type === BlockType.Doubloon) {
            let plate = buckets.get("doubloon");
            if (!plate) {
              plate = {
                geo: this.getDoubloonGeometry(), color: COLORS[type], flat: false, items: []
              };
              buckets.set("doubloon", plate);
            }
            plate.items.push({ x, y, z });
            continue;
          }

          const hasN = this.isSameGroup(grid, x, y, z - 1, type);
          const hasE = this.isSameGroup(grid, x + 1, y, z, type);
          const hasS = this.isSameGroup(grid, x, y, z + 1, type);
          const hasW = this.isSameGroup(grid, x - 1, y, z, type);

          const mask = (hasN ? 1 : 0) | (hasE ? 2 : 0) | (hasS ? 4 : 0) | (hasW ? 8 : 0);
          const bKey = `${type}_${mask}`;

          let bucket = buckets.get(bKey);
          if (!bucket) {
            bucket = {
              geo: this.getGeometry(mask),
              color: COLORS[type] ?? 0xffffff,
              flat: false,
              items: []
            };
            buckets.set(bKey, bucket);
          }
          bucket.items.push({ x, y, z });
        }
      }
    }

    const visuals: THREE.InstancedMesh[] = [];
    for (const bucket of buckets.values()) {
      const inst = new THREE.InstancedMesh(
        bucket.geo,
        this.getMaterial(bucket.color, bucket.flat),
        bucket.items.length
      );
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < bucket.items.length; i++) {
        const it = bucket.items[i];
        this.dummy.position.set(it.x, it.y, it.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        inst.setMatrixAt(i, this.dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.targetGroup.add(inst);
      visuals.push(inst);
    }

    // Invisible exact grid boxes for raycasting: chunked so only a dirty chunk's
    // pick instances are rebuilt and each chunk gets its own raycast bounding sphere.
    let pick: THREE.InstancedMesh | null = null;
    if (pickCount > 0) {
      pick = new THREE.InstancedMesh(this.pickGeometry, this.pickMaterial, pickCount);
      pick.visible = false;
      let p = 0;
      for (let y = 0; y < grid.height; y++) {
        for (let z = z0; z <= z1; z++) {
          for (let x = x0; x <= x1; x++) {
            const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
            if (type === BlockType.Air || type === BlockType.SluiceOpen) continue;
            this.dummy.position.set(x, y, z);
            this.dummy.rotation.set(0, 0, 0);
            this.dummy.scale.set(1, 1, 1);
            this.dummy.updateMatrix();
            pick.setMatrixAt(p++, this.dummy.matrix);
          }
        }
      }
      pick.instanceMatrix.needsUpdate = true;
      pick.computeBoundingSphere();
      this.targetGroup.add(pick);
    }
    this.chunks[cz * this.chunkCols + cx] = { visuals, pick };
  }

  /** All per-chunk invisible exact pick meshes, in stable chunk order. */
  public getPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null || chunk.pick === null) continue;
      targets.push(chunk.pick);
    }
    return targets;
  }

  private isSameGroup(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType): boolean {
    if (!grid.isInBounds(x, y, z)) return false;
    const neighbor = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
    return isSolidBlock(neighbor) && neighbor === type;
  }

  public dispose(): void {
    if (this.targetGroup !== null) {
      for (let cz = 0; cz < this.chunkRows; cz++) {
        for (let cx = 0; cx < this.chunkCols; cx++) {
          this.clearChunk(cx, cz);
        }
      }
    }
    for (const geo of this.geoCache.values()) geo.dispose();
    this.geoCache.clear();
    if (this.doubloonGeometry !== null) {
      this.doubloonGeometry.dispose();
      this.doubloonGeometry = null;
    }
    for (const mat of this.materialCache.values()) mat.dispose();
    this.materialCache.clear();
    this.pickGeometry.dispose();
    this.pickMaterial.dispose();
  }
}
