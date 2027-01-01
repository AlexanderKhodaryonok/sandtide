import {
  Building, CaneFarm, ForesterHut, PropType, Quarry, VoxelGrid, WheatFarm, WoodcutterHut,
  getPropMaxHp
} from "@sandtide/core-sim";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CaneFarmRenderer } from "./CaneFarmRenderer";
import {
  createWheatCropGeometry, WHEAT_CLUMPS_PER_CELL, WHEAT_CROP_HEIGHT_SPAN,
  WHEAT_CROP_MIN_HEIGHT
} from "./cropGeometry";
import { ForesterHutRenderer } from "./ForesterHutRenderer";
import { QuarryRenderer } from "./QuarryRenderer";
import { WheatFarmRenderer } from "./WheatFarmRenderer";
import { RemovedTreeEvent, WoodcutterHutRenderer } from "./WoodcutterHutRenderer";
import {
  CHUNK_SIZE,
  chunkColumns,
  chunkRows,
  parseChunkKey
} from "./ChunkGrid";
import { cellHash, PROP_OFFSET_RANGE, PlantedTreeEvent } from "./propPlacement";
import type { SurfaceProbe, SurfaceSampler } from "./SurfaceProbe";

// Deterministic variation per cell: full turns and the requested 0.85..1.25 scale.
const SCALE_MIN = 0.85;
const SCALE_SPAN = 0.4;
const FULL_TURN = Math.PI * 2;
const LEAF_COUNT = 8;
const STEEP_NORMAL_Y = 0.8;
// Roots sit a hair below the sampled surface so no trunk or rock base floats.
const ROOT_SINK = 0.04;
const STEEP_STONE_SINK = 0.1;
const SAPLING_MIN_SCALE = 0.3;
const GROWTH_SCALE_SPAN = 0.7;
const CROP_MIN_HEIGHT = 0.28;
const CROP_HEIGHT_SPAN = 0.72;
const GRANITE_MAX_HP = getPropMaxHp(PropType.GraniteDeposit);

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
  readonly heightScale: number;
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

function createCaneCropGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * FULL_TURN;
    const height = 0.82 + (i % 2) * 0.14;
    const stalk = new THREE.CylinderGeometry(0.024, 0.04, height, 5);
    stalk.translate(0, height * 0.5, 0);
    stalk.rotateZ(Math.cos(angle) * 0.14);
    stalk.rotateX(Math.sin(angle) * 0.14);
    stalk.translate(Math.cos(angle) * 0.07, 0, Math.sin(angle) * 0.07);
    parts.push(stalk);
    const leaf = new THREE.ConeGeometry(0.065, 0.3, 4);
    leaf.translate(0, 0.15, 0);
    leaf.rotateZ(Math.cos(angle) * 0.55);
    leaf.rotateX(Math.sin(angle) * 0.55);
    leaf.translate(Math.cos(angle) * 0.09, height * 0.86, Math.sin(angle) * 0.09);
    parts.push(leaf);
  }
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (merged === null) throw new Error("Could not build cane crop geometry");
  return merged;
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
  palms: PreparedProp[];
  forests: PreparedProp[];
  boulders: PreparedProp[];
  stones: PreparedProp[];
  crops: PreparedProp[];
  wheatCrops: PreparedProp[];
  pick: THREE.InstancedMesh | null;
}

interface PropBatch {
  mesh: THREE.InstancedMesh;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  capacity: number;
}

/** Draws world props, sugar cane beds and the living activity of cane farms. */
export class PropRenderer {
  public readonly group = new THREE.Group();
  private readonly trunkGeometry = createPalmTrunkGeometry();
  private readonly crownGeometry = createPalmCrownGeometry();
  private readonly forestTrunkGeometry = createForestTrunkGeometry();
  private readonly forestCanopyGeometry = createForestCanopyGeometry();
  private readonly boulderGeometry = createBoulderGeometry();
  private readonly stoneDepositGeometry = createStoneDepositGeometry();
  private readonly caneCropGeometry = createCaneCropGeometry();
  private readonly wheatCropGeometry = createWheatCropGeometry();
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
  private readonly caneCropMaterial = new THREE.MeshStandardMaterial({
    color: 0x65a30d, roughness: 0.84, metalness: 0.0, flatShading: true
  });
  private readonly wheatCropMaterial = new THREE.MeshStandardMaterial({
    color: 0xe3b84c, roughness: 0.86, metalness: 0.0, flatShading: true
  });
  private readonly pickGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly pickMaterial = new THREE.MeshBasicMaterial();
  private readonly dummy = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private readonly palmTrunkBatch: PropBatch;
  private readonly palmCrownBatch: PropBatch;
  private readonly forestTrunkBatch: PropBatch;
  private readonly forestCanopyBatch: PropBatch;
  private readonly boulderBatch: PropBatch;
  private readonly stoneDepositBatch: PropBatch;
  private readonly caneCropBatch: PropBatch;
  private readonly wheatCropBatch: PropBatch;
  private readonly farmRenderer: CaneFarmRenderer;
  private readonly wheatFarmRenderer: WheatFarmRenderer;
  private readonly foresterRenderer: ForesterHutRenderer;
  private readonly woodcutterRenderer: WoodcutterHutRenderer;
  private readonly quarryRenderer: QuarryRenderer;
  private chunks: (PropChunk | null)[] = [];
  private chunkCols = 0;
  private chunkRows = 0;

  constructor(private readonly scene: THREE.Scene) {
    this.palmTrunkBatch = this.createBatch(this.trunkGeometry, this.trunkMaterial);
    this.palmCrownBatch = this.createBatch(this.crownGeometry, this.crownMaterial);
    this.forestTrunkBatch = this.createBatch(this.forestTrunkGeometry, this.forestTrunkMaterial);
    this.forestCanopyBatch = this.createBatch(this.forestCanopyGeometry, this.forestCanopyMaterial);
    this.boulderBatch = this.createBatch(this.boulderGeometry, this.boulderMaterial);
    this.stoneDepositBatch = this.createBatch(this.stoneDepositGeometry, this.stoneDepositMaterial);
    this.caneCropBatch = this.createBatch(this.caneCropGeometry, this.caneCropMaterial);
    this.wheatCropBatch = this.createBatch(this.wheatCropGeometry, this.wheatCropMaterial);
    this.scene.add(this.group);
    this.farmRenderer = new CaneFarmRenderer(scene);
    this.wheatFarmRenderer = new WheatFarmRenderer(scene);
    this.foresterRenderer = new ForesterHutRenderer(scene);
    this.woodcutterRenderer = new WoodcutterHutRenderer(scene);
    this.quarryRenderer = new QuarryRenderer(scene);
  }

  /** Registers freshly planted tree cells so the forester can walk to them before they are drawn. */
  public queueForesterTrees(
    events: readonly PlantedTreeEvent[], buildings: readonly Building[]
  ): void {
    const foresters: ForesterHut[] = [];
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building instanceof ForesterHut) foresters.push(building);
    }
    this.foresterRenderer.queuePlantedTrees(events, foresters);
  }

  /** Registers felled tree cells so the nearest woodcutter can walk to them and chop. */
  public queueWoodcutterTrees(
    events: readonly RemovedTreeEvent[], buildings: readonly Building[]
  ): void {
    const woodcutters: WoodcutterHut[] = [];
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building instanceof WoodcutterHut) woodcutters.push(building);
    }
    this.woodcutterRenderer.queueRemovedTrees(events, woodcutters);
  }

  /** Updates planters, harvest crates, foresters, woodcutters and quarrymen. Returns tree cells to refresh. */
  public syncWorkers(
    buildings: readonly Building[],
    grid: VoxelGrid,
    timeTicks: number, tickProgress: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void
  ): PlantedTreeEvent[] {
    const farms: CaneFarm[] = [];
    const wheatFarms: WheatFarm[] = [];
    const foresters: ForesterHut[] = [];
    const woodcutters: WoodcutterHut[] = [];
    const quarries: Quarry[] = [];
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building instanceof CaneFarm) farms.push(building);
      else if (building instanceof WheatFarm) wheatFarms.push(building);
      else if (building instanceof ForesterHut) foresters.push(building);
      else if (building instanceof WoodcutterHut) woodcutters.push(building);
      else if (building instanceof Quarry) quarries.push(building);
    }
    this.farmRenderer.sync(farms, timeTicks, tickProgress, heightAt);
    this.wheatFarmRenderer.sync(
      wheatFarms, grid, timeTicks, tickProgress, heightAt, setDoorOpen
    );
    const revealed = this.foresterRenderer.sync(foresters, timeTicks, heightAt, setDoorOpen);
    const chopped = this.woodcutterRenderer.sync(woodcutters, timeTicks, heightAt, setDoorOpen);
    this.quarryRenderer.sync(quarries, grid, timeTicks, heightAt);
    for (let i = 0; i < chopped.length; i++) {
      const cell = chopped[i];
      revealed.push({ x: cell.x, y: cell.y, z: cell.z, type: cell.type });
    }
    return revealed;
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
    this.syncVisuals();
  }

  public rebuildDirty(
    grid: VoxelGrid,
    dirty: Set<string>,
    sample: SurfaceSampler,
    rockGreenCeiling: number
  ): void {
    let changed = false;
    for (const key of dirty) {
      const [cx, cz] = parseChunkKey(key);
      if (cx < 0 || cz < 0 || cx >= this.chunkCols || cz >= this.chunkRows) continue;
      this.rebuildChunk(grid, cx, cz, sample, rockGreenCeiling);
      changed = true;
    }
    if (changed) this.syncVisuals();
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
    const crops: PreparedProp[] = [];
    const wheatCrops: PreparedProp[] = [];
    const probe: SurfaceProbe = { height: 0, normalY: 1, rock: false };

    const prepare = (
      x: number, y: number, z: number, tall: boolean,
      scaleMultiplier = 1, heightScale = 1
    ): PreparedProp | null => {
      const offsetX = (cellHash(x, z, 101) - 0.5) * PROP_OFFSET_RANGE;
      const offsetZ = (cellHash(x, z, 211) - 0.5) * PROP_OFFSET_RANGE;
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
        scale: (SCALE_MIN + cellHash(x, z, 401) * SCALE_SPAN) * scaleMultiplier,
        heightScale
      };
    };

    for (let y = 1; y < grid.height; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const idx = grid.getIndex(x, y, z);
          const type = grid.propType[idx] as PropType;
          if (
            (type === PropType.PalmTree || type === PropType.ForestTree) &&
            this.foresterRenderer.isTreeHidden(x, y, z)
          ) continue;
          if (type === PropType.PalmTree) {
            const growthScale = SAPLING_MIN_SCALE +
              GROWTH_SCALE_SPAN * (grid.propGrowth[idx] / 100);
            const prop = prepare(x, y, z, true, growthScale);
            if (prop !== null) palms.push(prop);
          } else if (type === PropType.ForestTree) {
            const growthScale = SAPLING_MIN_SCALE +
              GROWTH_SCALE_SPAN * (grid.propGrowth[idx] / 100);
            const prop = prepare(x, y, z, true, growthScale);
            if (prop !== null) forests.push(prop);
          } else if (type === PropType.Boulder) {
            const prop = prepare(x, y, z, true);
            if (prop !== null) boulders.push(prop);
          } else if (type === PropType.SugarCaneCrop) {
            const growth = Math.max(0, Math.min(100, grid.propGrowth[idx])) / 100;
            const heightScale = CROP_MIN_HEIGHT + CROP_HEIGHT_SPAN * growth;
            const prop = prepare(x, y, z, false, 1, heightScale);
            if (prop !== null) crops.push(prop);
          } else if (type === PropType.WheatCrop) {
            const growth = Math.max(0, Math.min(100, grid.propGrowth[idx])) / 100;
            const heightScale = WHEAT_CROP_MIN_HEIGHT + WHEAT_CROP_HEIGHT_SPAN * growth;
            const base = prepare(x, y, z, false, 1, heightScale);
            if (base === null) continue;
            for (let c = 0; c < WHEAT_CLUMPS_PER_CELL.length; c++) {
              const clump = WHEAT_CLUMPS_PER_CELL[c];
              wheatCrops.push({
                cell: base.cell,
                x: base.x + clump.dx,
                y: base.y,
                z: base.z + clump.dz,
                yaw: base.yaw + clump.yaw,
                scale: base.scale * clump.scale,
                heightScale: heightScale * clump.height
              });
            }
          } else if (type === PropType.GraniteDeposit) {
            const hp = grid.propHp[idx];
            if (hp <= 0 || GRANITE_MAX_HP <= 0) continue;
            const prop = prepare(x, y, z, false, hp / GRANITE_MAX_HP);
            if (prop !== null) stones.push(prop);
          }
        }
      }
    }

    // Trees already felled by the simulation stay visible until the woodcutter's final blow.
    this.woodcutterRenderer.forEachHeldTree((tree) => {
      if (tree.x < x0 || tree.x > x1 || tree.z < z0 || tree.z > z1) return;
      const idx = grid.getIndex(tree.x, tree.y, tree.z);
      if (grid.propType[idx] !== PropType.None) return;
      const growth = Math.max(0, Math.min(100, tree.growth));
      const growthScale = SAPLING_MIN_SCALE + GROWTH_SCALE_SPAN * (growth / 100);
      const prop = prepare(tree.x, tree.y, tree.z, true, growthScale);
      if (prop === null) return;
      if (tree.type === PropType.PalmTree) palms.push(prop);
      else if (tree.type === PropType.ForestTree) forests.push(prop);
    });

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
    this.chunks[cz * this.chunkCols + cx] = {
      palms, forests, boulders, stones, crops, wheatCrops, pick
    };
  }

  private createBatch(geometry: THREE.BufferGeometry, material: THREE.Material): PropBatch {
    const mesh = new THREE.InstancedMesh(geometry, material, 0);
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return { mesh, geometry, material, capacity: 0 };
  }

  private ensureCapacity(batch: PropBatch, needed: number): void {
    if (needed <= batch.capacity) return;
    const previous = batch.mesh;
    const mesh = new THREE.InstancedMesh(batch.geometry, batch.material, needed);
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.remove(previous);
    previous.dispose();
    this.group.add(mesh);
    batch.mesh = mesh;
    batch.capacity = needed;
  }

  /** Rebuilds all global instance buffers from per-chunk prop lists. */
  private syncVisuals(): void {
    let palmTotal = 0;
    let forestTotal = 0;
    let boulderTotal = 0;
    let stoneTotal = 0;
    let cropTotal = 0;
    let wheatCropTotal = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null) continue;
      palmTotal += chunk.palms.length;
      forestTotal += chunk.forests.length;
      boulderTotal += chunk.boulders.length;
      stoneTotal += chunk.stones.length;
      cropTotal += chunk.crops.length;
      wheatCropTotal += chunk.wheatCrops.length;
    }
    this.ensureCapacity(this.palmTrunkBatch, palmTotal);
    this.ensureCapacity(this.palmCrownBatch, palmTotal);
    this.ensureCapacity(this.forestTrunkBatch, forestTotal);
    this.ensureCapacity(this.forestCanopyBatch, forestTotal);
    this.ensureCapacity(this.boulderBatch, boulderTotal);
    this.ensureCapacity(this.stoneDepositBatch, stoneTotal);
    this.ensureCapacity(this.caneCropBatch, cropTotal);
    this.ensureCapacity(this.wheatCropBatch, wheatCropTotal);

    let palm = 0;
    let forest = 0;
    let boulder = 0;
    let stone = 0;
    let crop = 0;
    let wheatCrop = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (chunk === undefined || chunk === null) continue;
      for (let j = 0; j < chunk.palms.length; j++) {
        this.writeInstanceMatrix(
          chunk.palms[j], palm, this.palmTrunkBatch.mesh, this.palmCrownBatch.mesh
        );
        palm++;
      }
      for (let j = 0; j < chunk.forests.length; j++) {
        this.writeInstanceMatrix(
          chunk.forests[j], forest, this.forestTrunkBatch.mesh, this.forestCanopyBatch.mesh
        );
        forest++;
      }
      for (let j = 0; j < chunk.boulders.length; j++) {
        this.writeInstanceMatrix(chunk.boulders[j], boulder, this.boulderBatch.mesh, null);
        boulder++;
      }
      for (let j = 0; j < chunk.stones.length; j++) {
        const prop = chunk.stones[j];
        this.writeInstanceMatrix(prop, stone, this.stoneDepositBatch.mesh, null);
        const shade = 0.78 + cellHash(prop.cell.x, prop.cell.z, 911) * 0.34;
        this.tint.setRGB(shade, shade * 0.97, shade * 0.92);
        this.stoneDepositBatch.mesh.setColorAt(stone, this.tint);
        stone++;
      }
      for (let j = 0; j < chunk.crops.length; j++) {
        this.writeInstanceMatrix(chunk.crops[j], crop, this.caneCropBatch.mesh, null);
        crop++;
      }
      for (let j = 0; j < chunk.wheatCrops.length; j++) {
        this.writeInstanceMatrix(
          chunk.wheatCrops[j], wheatCrop, this.wheatCropBatch.mesh, null
        );
        wheatCrop++;
      }
    }
    this.finishBatch(this.palmTrunkBatch, palm);
    this.finishBatch(this.palmCrownBatch, palm);
    this.finishBatch(this.forestTrunkBatch, forest);
    this.finishBatch(this.forestCanopyBatch, forest);
    this.finishBatch(this.boulderBatch, boulder);
    this.finishBatch(this.stoneDepositBatch, stone, true);
    this.finishBatch(this.caneCropBatch, crop);
    this.finishBatch(this.wheatCropBatch, wheatCrop);
  }

  private finishBatch(batch: PropBatch, count: number, hasColor = false): void {
    const mesh = batch.mesh;
    mesh.count = count;
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (hasColor && mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }

  private writeInstanceMatrix(
    prop: PreparedProp,
    index: number,
    first: THREE.InstancedMesh,
    second: THREE.InstancedMesh | null
  ): void {
    this.dummy.position.set(prop.x, prop.y, prop.z);
    this.dummy.rotation.set(0, prop.yaw, 0);
    this.dummy.scale.set(prop.scale, prop.scale * prop.heightScale, prop.scale);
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

  private clearChunk(cx: number, cz: number): void {
    const index = cz * this.chunkCols + cx;
    const chunk = this.chunks[index];
    if (chunk === undefined || chunk === null) return;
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
    const batches = [
      this.palmTrunkBatch, this.palmCrownBatch, this.forestTrunkBatch,
      this.forestCanopyBatch, this.boulderBatch, this.stoneDepositBatch, this.caneCropBatch
    ];
    for (let i = 0; i < batches.length; i++) {
      this.group.remove(batches[i].mesh);
      batches[i].mesh.dispose();
    }
    this.scene.remove(this.group);
    this.trunkGeometry.dispose();
    this.crownGeometry.dispose();
    this.forestTrunkGeometry.dispose();
    this.forestCanopyGeometry.dispose();
    this.boulderGeometry.dispose();
    this.stoneDepositGeometry.dispose();
    this.caneCropGeometry.dispose();
    this.trunkMaterial.dispose();
    this.crownMaterial.dispose();
    this.forestTrunkMaterial.dispose();
    this.forestCanopyMaterial.dispose();
    this.boulderMaterial.dispose();
    this.stoneDepositMaterial.dispose();
    this.caneCropMaterial.dispose();
    this.farmRenderer.dispose();
    this.foresterRenderer.dispose();
    this.woodcutterRenderer.dispose();
    this.quarryRenderer.dispose();
    this.pickGeometry.dispose();
    this.pickMaterial.dispose();
  }
}
