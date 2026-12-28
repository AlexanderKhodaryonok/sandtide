import { PropType, VoxelGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkRows,
  parseChunkKey
} from "./ChunkGrid";
import type { SurfaceProbe, SurfaceSampler } from "./SurfaceProbe";

// Deterministic variation per cell: offsets in cells, full turns, and the requested 0.85..1.25 scale.
const OFFSET_RANGE = 0.22;
const SCALE_MIN = 0.85;
const SCALE_SPAN = 0.4;
const FULL_TURN = Math.PI * 2;
const LEAF_COUNT = 8;
const STEEP_NORMAL_Y = 0.8;
// Roots sit a hair below the sampled surface so no trunk or rock base floats.
const ROOT_SINK = 0.04;
const STEEP_STONE_SINK = 0.1;

interface PropCell {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface PreparedProp {
  readonly cell: PropCell;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

function cellHash(x: number, z: number, salt: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 0.42, 0.03),
    new THREE.Vector3(0.22, 0.86, 0.05),
    new THREE.Vector3(0.34, 1.24, 0.02)
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.072, 6, false);
}

function createLeafGeometry(length: number, width: number, droop: number): THREE.BufferGeometry {
  const stations = 5;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const x = t * length;
    const y = -droop * t * t;
    const halfWidth = width * Math.sin(Math.PI * (0.15 + 0.85 * t));
    positions.push(x, y, -halfWidth, x, y, halfWidth);
    if (i < stations) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createPalmCrownGeometry(): THREE.BufferGeometry {
  const leaf = createLeafGeometry(0.95, 0.16, 0.3);
  const crown = new THREE.Vector3(0.34, 1.24, 0.02);
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < LEAF_COUNT; i++) {
    const frond = leaf.clone();
    frond.rotateZ(i % 2 === 0 ? -0.18 : -0.34);
    frond.rotateY((i * FULL_TURN) / LEAF_COUNT + (i % 2) * 0.18);
    frond.translate(crown.x, crown.y, crown.z);
    leaves.push(frond);
  }
  leaf.dispose();
  const merged = mergeGeometries(leaves, false);
  for (let i = 0; i < leaves.length; i++) leaves[i].dispose();
  if (merged === null) throw new Error("Could not build palm crown geometry");
  return merged;
}

function createForestTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.04, 0.5, 0.02),
    new THREE.Vector3(0.09, 1.05, 0.0)
  ]);
  return new THREE.TubeGeometry(curve, 6, 0.09, 6, false);
}

function createForestCanopyGeometry(): THREE.BufferGeometry {
  const blob = new THREE.IcosahedronGeometry(0.42, 1);
  const specs = [
    { x: 0, y: 1.5, z: 0, sx: 1.45, sy: 1.0, sz: 1.35 },
    { x: 0.38, y: 1.32, z: 0.08, sx: 0.95, sy: 0.8, sz: 0.9 },
    { x: -0.36, y: 1.36, z: 0.14, sx: 1.0, sy: 0.85, sz: 0.95 },
    { x: 0.04, y: 1.34, z: -0.38, sx: 0.95, sy: 0.8, sz: 0.9 },
    { x: -0.06, y: 1.66, z: 0.06, sx: 0.95, sy: 0.85, sz: 0.95 }
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const part = blob.clone();
    part.scale(s.sx, s.sy, s.sz);
    part.translate(s.x, s.y, s.z);
    parts.push(part);
  }
  blob.dispose();
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (merged === null) throw new Error("Could not build forest canopy geometry");
  return merged;
}

function createBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.55, 0);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.round(pos.getX(i) * 50);
    const y = Math.round(pos.getY(i) * 50);
    const z = Math.round(pos.getZ(i) * 50);
    const chisel = 0.82 + cellHash(x ^ y, y ^ z, 53) * 0.36;
    pos.setXYZ(i, pos.getX(i) * chisel, pos.getY(i) * chisel, pos.getZ(i) * chisel);
  }
  geo.scale(1.05, 0.78, 0.95);
  geo.translate(0, 0.36, 0);
  geo.computeVertexNormals();
  return geo;
}

function createStoneDepositGeometry(): THREE.BufferGeometry {
  const blob = new THREE.IcosahedronGeometry(0.34, 0);
  const specs = [
    { x: 0, y: 0.18, z: 0, sx: 1.2, sy: 0.62, sz: 1.0, ry: 0.25 },
    { x: 0.27, y: 0.12, z: 0.15, sx: 0.72, sy: 0.45, sz: 0.68, ry: 1.1 },
    { x: -0.2, y: 0.11, z: -0.18, sx: 0.6, sy: 0.4, sz: 0.72, ry: 2.2 }
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const part = blob.clone();
    part.scale(s.sx, s.sy, s.sz);
    part.rotateY(s.ry);
    part.translate(s.x, s.y, s.z);
    parts.push(part);
  }
  blob.dispose();
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (merged === null) throw new Error("Could not build stone deposit geometry");
  merged.computeVertexNormals();
  return merged;
}

interface PropChunk {
  visuals: THREE.InstancedMesh[];
  pick: THREE.InstancedMesh | null;
}

/** Draws palm trees, forest trees, boulders and stone deposits from the prop layer. */
export class PropRenderer {
  public readonly group = new THREE.Group();
  private readonly trunkGeometry = createPalmTrunkGeometry();
  private readonly crownGeometry = createPalmCrownGeometry();
  private readonly forestTrunkGeometry = createForestTrunkGeometry();
  private readonly forestCanopyGeometry = createForestCanopyGeometry();
  private readonly boulderGeometry = createBoulderGeometry();
  private readonly stoneDepositGeometry = createStoneDepositGeometry();
  private readonly trunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x8a5a2b, roughness: 0.9, metalness: 0.0
  });
  private readonly crownMaterial = new THREE.MeshStandardMaterial({
    color: 0x2f7d32, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide
  });
  private readonly forestTrunkMaterial = new THREE.MeshStandardMaterial({
    color: 0x6d4c33, roughness: 0.9, metalness: 0.0
  });
  private readonly forestCanopyMaterial = new THREE.MeshStandardMaterial({
    color: 0x3f8f3a, roughness: 0.86, metalness: 0.0, flatShading: true
  });
  private readonly boulderMaterial = new THREE.MeshStandardMaterial({
    color: 0x6b7280, roughness: 0.95, metalness: 0.02, flatShading: true
  });
  private readonly stoneDepositMaterial = new THREE.MeshStandardMaterial({
    color: 0xaba69c, roughness: 0.96, metalness: 0.02, flatShading: true
  });
  private readonly pickGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly pickMaterial = new THREE.MeshBasicMaterial();
  private readonly dummy = new THREE.Object3D();
  private chunks: (PropChunk | null)[] = [];
  private chunkCols = 0;
  private chunkRows = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.scene.add(this.group);
  }

  public rebuildAll(
    grid: VoxelGrid, sample: SurfaceSampler, rockGreenCeiling: number
  ): void {
    this.clearAllChunks();
    this.chunkCols = chunkColumns(grid.width);
    this.chunkRows = chunkRows(grid.depth);
    this.chunks = new Array(this.chunkCols * this.chunkRows).fill(null);
    for (let cz = 0; cz < this.chunkRows; cz++) {
      for (let cx = 0; cx < this.chunkCols; cx++) {
        this.rebuildChunk(grid, cx, cz, sample, rockGreenCeiling);
      }
    }
  }

  public rebuildDirty(
    grid: VoxelGrid,
    dirty: Set<string>,
    sample: SurfaceSampler,
    rockGreenCeiling: number
  ): void {
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      this.rebuildChunk(grid, cx, cz, sample, rockGreenCeiling);
    }
  }

  /** All per-chunk invisible exact prop picking boxes. */
  public getPickTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null || chunk.pick === null) continue;
      targets.push(chunk.pick);
    }
    return targets;
  }

  private rebuildChunk(
    grid: VoxelGrid,
    cx: number,
    cz: number,
    sample: SurfaceSampler,
    rockGreenCeiling: number
  ): void {
    this.clearChunk(cx, cz);
    const x0 = cx * CHUNK_SIZE;
    const x1 = Math.min(grid.width - 1, (cx + 1) * CHUNK_SIZE - 1);
    const z0 = cz * CHUNK_SIZE;
    const z1 = Math.min(grid.depth - 1, (cz + 1) * CHUNK_SIZE - 1);
    const palms: PreparedProp[] = [];
    const forests: PreparedProp[] = [];
    const boulders: PreparedProp[] = [];
    const stones: PreparedProp[] = [];
    const probe: SurfaceProbe = { height: 0, normalY: 1, rock: false };

    const prepare = (
      x: number, y: number, z: number, tall: boolean
    ): PreparedProp | null => {
      const offsetX = (cellHash(x, z, 101) - 0.5) * OFFSET_RANGE;
      const offsetZ = (cellHash(x, z, 211) - 0.5) * OFFSET_RANGE;
      const wx = x + offsetX;
      const wz = z + offsetZ;
      let surfaceY = y - 0.5;
      let normalY = 1;
      let onRock = false;
      if (sample(wx, wz, probe)) {
        surfaceY = probe.height;
        normalY = probe.normalY;
        onRock = probe.rock;
      }
      if (tall && normalY < STEEP_NORMAL_Y) return null;
      // Rock above the grassy belt is bare granite or snow: no lifted forest there.
      if (tall && onRock && surfaceY > rockGreenCeiling) return null;
      const sink = tall
        ? ROOT_SINK
        : normalY < STEEP_NORMAL_Y ? STEEP_STONE_SINK : ROOT_SINK;
      return {
        cell: { x, y, z },
        x: wx,
        y: surfaceY - sink,
        z: wz,
        yaw: cellHash(x, z, 307) * FULL_TURN,
        scale: SCALE_MIN + cellHash(x, z, 401) * SCALE_SPAN
      };
    };

    for (let y = 1; y < grid.height; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const type = grid.propType[grid.getIndex(x, y, z)] as PropType;
          if (type === PropType.PalmTree) {
            const prop = prepare(x, y, z, true);
            if (prop !== null) palms.push(prop);
          } else if (type === PropType.ForestTree) {
            const prop = prepare(x, y, z, true);
            if (prop !== null) forests.push(prop);
          } else if (type === PropType.Boulder) {
            const prop = prepare(x, y, z, true);
            if (prop !== null) boulders.push(prop);
          } else if (type === PropType.StoneDeposit) {
            const prop = prepare(x, y, z, false);
            if (prop !== null) stones.push(prop);
          }
        }
      }
    }

    const visuals: THREE.InstancedMesh[] = [];
    if (palms.length > 0) {
      const trunks = new THREE.InstancedMesh(this.trunkGeometry, this.trunkMaterial, palms.length);
      const crowns = new THREE.InstancedMesh(this.crownGeometry, this.crownMaterial, palms.length);
      for (let i = 0; i < palms.length; i++) {
        this.writeInstanceMatrix(palms[i], i, trunks, crowns);
      }
      this.finishMesh(trunks, visuals);
      this.finishMesh(crowns, visuals);
    }

    if (forests.length > 0) {
      const trunks = new THREE.InstancedMesh(
        this.forestTrunkGeometry, this.forestTrunkMaterial, forests.length
      );
      const canopies = new THREE.InstancedMesh(
        this.forestCanopyGeometry, this.forestCanopyMaterial, forests.length
      );
      for (let i = 0; i < forests.length; i++) {
        this.writeInstanceMatrix(forests[i], i, trunks, canopies);
      }
      this.finishMesh(trunks, visuals);
      this.finishMesh(canopies, visuals);
    }

    if (boulders.length > 0) {
      const rocks = new THREE.InstancedMesh(
        this.boulderGeometry, this.boulderMaterial, boulders.length
      );
      for (let i = 0; i < boulders.length; i++) {
        this.writeInstanceMatrix(boulders[i], i, rocks, null);
      }
      this.finishMesh(rocks, visuals);
    }

    if (stones.length > 0) {
      const outcrops = new THREE.InstancedMesh(
        this.stoneDepositGeometry, this.stoneDepositMaterial, stones.length
      );
      const tint = new THREE.Color();
      for (let i = 0; i < stones.length; i++) {
        this.writeInstanceMatrix(stones[i], i, outcrops, null);
        const cell = stones[i].cell;
        const shade = 0.78 + cellHash(cell.x, cell.z, 911) * 0.34;
        tint.setRGB(shade, shade * 0.97, shade * 0.92);
        outcrops.setColorAt(i, tint);
      }
      if (outcrops.instanceColor !== null) outcrops.instanceColor.needsUpdate = true;
      this.finishMesh(outcrops, visuals);
    }

    // Stone deposits are non-blocking markers: they stay out of the prop pick boxes.
    const total = palms.length + forests.length + boulders.length;
    let pick: THREE.InstancedMesh | null = null;
    if (total > 0) {
      pick = new THREE.InstancedMesh(this.pickGeometry, this.pickMaterial, total);
      pick.visible = false;
      let p = 0;
      for (let i = 0; i < palms.length; i++) this.writePickMatrix(pick, palms[i].cell, p++);
      for (let i = 0; i < forests.length; i++) this.writePickMatrix(pick, forests[i].cell, p++);
      for (let i = 0; i < boulders.length; i++) this.writePickMatrix(pick, boulders[i].cell, p++);
      pick.instanceMatrix.needsUpdate = true;
      pick.computeBoundingSphere();
      this.group.add(pick);
    }
    this.chunks[cz * this.chunkCols + cx] = { visuals, pick };
  }

  private writeInstanceMatrix(
    prop: PreparedProp,
    index: number,
    first: THREE.InstancedMesh,
    second: THREE.InstancedMesh | null
  ): void {
    this.dummy.position.set(prop.x, prop.y, prop.z);
    this.dummy.rotation.set(0, prop.yaw, 0);
    this.dummy.scale.setScalar(prop.scale);
    this.dummy.updateMatrix();
    first.setMatrixAt(index, this.dummy.matrix);
    if (second !== null) second.setMatrixAt(index, this.dummy.matrix);
  }

  private writePickMatrix(
    pick: THREE.InstancedMesh, cell: PropCell, index: number
  ): void {
    this.dummy.position.set(cell.x, cell.y, cell.z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.updateMatrix();
    pick.setMatrixAt(index, this.dummy.matrix);
  }

  private finishMesh(mesh: THREE.InstancedMesh, visuals: THREE.InstancedMesh[]): void {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    visuals.push(mesh);
  }

  private clearChunk(cx: number, cz: number): void {
    const index = cz * this.chunkCols + cx;
    const chunk = this.chunks[index];
    if (chunk === undefined || chunk === null) return;
    for (let i = 0; i < chunk.visuals.length; i++) {
      this.group.remove(chunk.visuals[i]);
      chunk.visuals[i].dispose();
    }
    if (chunk.pick !== null) {
      this.group.remove(chunk.pick);
      chunk.pick.dispose();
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
    this.trunkGeometry.dispose();
    this.crownGeometry.dispose();
    this.forestTrunkGeometry.dispose();
    this.forestCanopyGeometry.dispose();
    this.boulderGeometry.dispose();
    this.stoneDepositGeometry.dispose();
    this.trunkMaterial.dispose();
    this.crownMaterial.dispose();
    this.forestTrunkMaterial.dispose();
    this.forestCanopyMaterial.dispose();
    this.boulderMaterial.dispose();
    this.stoneDepositMaterial.dispose();
    this.pickGeometry.dispose();
    this.pickMaterial.dispose();
  }
}
