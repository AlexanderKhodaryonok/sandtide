import {
  BuildingType, PropType, Quarry, VoxelGrid, findNearestProp, getBuildingDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { clamp01 } from "../utils/math";
import {
  BuiltPath, PathNode, PathSample, groundAt, localToWorldX, localToWorldZ,
  makeWorkerMesh, samplePath, worldToLocalX, worldToLocalZ
} from "../utils/workerMotion";
import { BlobShadowBatch } from "./BlobShadows";
import { RUST, SLATE, SLATE_LIGHT, SMOKE } from "./buildings/BuildingParts";
import {
  QUARRY_DECK_TOP, QUARRY_GATE, QUARRY_HAMMOCK, QUARRY_MODEL_SCALE, QUARRY_OUTPUT,
  QUARRY_PICKUP
} from "./buildings/QuarryModel";
import { propJitterX, propJitterZ } from "./propPlacement";
import {
  QUARRYMAN_LAYOUT, QuarrymanGeometrySet, createQuarrymanGeometrySet
} from "./units/QuarrymanModel";

const QUARRYMAN_SCALE = 0.84;
const WALK_PHASE_PER_TICK = 1.15;
const WALK_CELLS_PER_TICK = 0.30;
const MIN_WALK_TICKS = 6;
const MAX_WALK_TICKS = 44;
const MINE_TICKS = 22;
const MINE_SWINGS = 4;
const DEPOSIT_TICKS = 7;
const CHIP_COUNT = 5;
const DUST_COUNT = 2;
const ROUTE_STEP = 0.6;
const MODEL_SCALE = QUARRY_MODEL_SCALE;
const FOOTPRINT_CLEAR = getBuildingDef(BuildingType.Quarry).size * 0.5 + 0.08;
const FRONT_CLEAR = FOOTPRINT_CLEAR - 0.02;
const DECK_HALF = 0.94 * MODEL_SCALE;
const GATE_LX = QUARRY_GATE.x;
const GATE_LZ = QUARRY_GATE.z;
const GATE_FRONT_ZONE = GATE_LZ - 0.05;
const STAND_BACK = 0.36;
const TAU = Math.PI * 2;

const CHIP_GEO = new THREE.BoxGeometry(0.055, 0.022, 0.038);
const DUST_GEO = new THREE.SphereGeometry(0.055, 6, 4);
const CHIP_MATERIALS: readonly THREE.Material[] = [SLATE_LIGHT, SLATE, RUST];

interface LocalNode {
  readonly x: number;
  readonly z: number;
  readonly deck: boolean;
}

interface LocalPoint {
  readonly lx: number;
  readonly lz: number;
}

const HAMMOCK_OUTBOUND: readonly LocalNode[] = [
  { x: QUARRY_HAMMOCK.x, z: QUARRY_HAMMOCK.z, deck: true },
  { x: -0.56 * MODEL_SCALE, z: 0.39 * MODEL_SCALE, deck: true },
  { x: -0.04 * MODEL_SCALE, z: 0.44 * MODEL_SCALE, deck: true },
  { x: GATE_LX, z: GATE_LZ, deck: true }
];

const PICKUP_OUTBOUND: readonly LocalNode[] = [
  { x: QUARRY_PICKUP.x, z: QUARRY_PICKUP.z, deck: true },
  { x: -0.04 * MODEL_SCALE, z: 0.44 * MODEL_SCALE, deck: true },
  { x: GATE_LX, z: GATE_LZ, deck: true }
];

const PICKUP_TO_HAMMOCK: readonly LocalNode[] = [
  { x: QUARRY_PICKUP.x, z: QUARRY_PICKUP.z, deck: true },
  { x: -0.04 * MODEL_SCALE, z: 0.44 * MODEL_SCALE, deck: true },
  { x: -0.56 * MODEL_SCALE, z: 0.39 * MODEL_SCALE, deck: true },
  { x: QUARRY_HAMMOCK.x, z: QUARRY_HAMMOCK.z, deck: true }
];

enum QuarrymanState {
  Resting,
  WalkingToRock,
  Mining,
  Carrying,
  Depositing,
  Returning
}

interface QuarryJob {
  readonly cellX: number;
  readonly cellY: number;
  readonly cellZ: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly standX: number;
  readonly standZ: number;
  readonly headingToRock: number;
  readonly pickupX: number;
  readonly pickupY: number;
  readonly pickupZ: number;
  readonly pickupHeading: number;
  readonly toRock: BuiltPath;
  readonly toRockTicks: number;
  readonly toPickup: BuiltPath;
  readonly toPickupTicks: number;
}

interface QuarryView {
  readonly root: THREE.Group;
  readonly worker: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Mesh;
  readonly armLeft: THREE.Mesh;
  readonly armRight: THREE.Mesh;
  readonly legLeft: THREE.Mesh;
  readonly legRight: THREE.Mesh;
  readonly pickaxe: THREE.Mesh;
  readonly chunk: THREE.Mesh;
  readonly chips: readonly THREE.Mesh[];
  readonly dust: readonly THREE.Mesh[];
  state: QuarrymanState;
  stateElapsed: number;
  path: BuiltPath;
  pathWalkTicks: number;
  phase: number;
  heading: number;
  snap: boolean;
  job: QuarryJob | null;
  lastX: number;
  lastY: number;
  lastZ: number;
}

const EMPTY_PATH: BuiltPath = { nodes: [], total: 0 };

function pushPoint(nodes: PathNode[], x: number, y: number, z: number): void {
  const previous = nodes.length > 0 ? nodes[nodes.length - 1] : null;
  const dist = previous === null
    ? 0
    : previous.dist + Math.hypot(x - previous.x, z - previous.z);
  nodes.push({ x, y, z, dist });
}

function addLinearSegment(
  nodes: PathNode[], ax: number, ay: number, az: number,
  bx: number, by: number, bz: number
): void {
  const distance = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(distance / ROUTE_STEP));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    pushPoint(nodes, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
  }
}

function addGroundSegment(
  nodes: PathNode[], ax: number, az: number, bx: number, bz: number,
  floorY: number, heightAt: (wx: number, wz: number) => number
): void {
  const distance = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(distance / ROUTE_STEP));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    pushPoint(nodes, x, groundAt(heightAt, floorY, x, z), z);
  }
}

function finishPath(nodes: PathNode[]): BuiltPath {
  const total = nodes.length > 0 ? nodes[nodes.length - 1].dist : 0;
  return { nodes, total };
}

function walkTicksFor(path: BuiltPath): number {
  return Math.min(
    MAX_WALK_TICKS,
    Math.max(MIN_WALK_TICKS, Math.round(path.total / WALK_CELLS_PER_TICK))
  );
}

/** Waypoints from the deck gate around the footprint to an outside target. */
function outboundWaypoints(targetLx: number, targetLz: number): LocalPoint[] {
  const waypoints: LocalPoint[] = [];
  if (targetLz < GATE_FRONT_ZONE) {
    const side = targetLx >= GATE_LX ? 1 : -1;
    waypoints.push({ lx: side * FOOTPRINT_CLEAR, lz: FRONT_CLEAR });
    if (targetLz < -FOOTPRINT_CLEAR) {
      waypoints.push({ lx: side * FOOTPRINT_CLEAR, lz: -FOOTPRINT_CLEAR });
    }
  }
  return waypoints;
}

/** Waypoints from an outside point around the footprint back to the deck gate. */
function returnWaypoints(fromLx: number, fromLz: number): LocalPoint[] {
  const waypoints: LocalPoint[] = [];
  if (fromLz < GATE_FRONT_ZONE) {
    const side = fromLx >= GATE_LX ? 1 : -1;
    if (fromLz < -FOOTPRINT_CLEAR) {
      waypoints.push({ lx: side * FOOTPRINT_CLEAR, lz: -FOOTPRINT_CLEAR });
    }
    waypoints.push({ lx: side * FOOTPRINT_CLEAR, lz: FRONT_CLEAR });
  }
  return waypoints;
}

function chooseStand(
  rockX: number, rockZ: number, gateX: number, gateZ: number,
  centerX: number, centerZ: number, yaw: number
): { x: number; z: number; heading: number } {
  let dirX = gateX - rockX;
  let dirZ = gateZ - rockZ;
  const length = Math.hypot(dirX, dirZ);
  if (length < 0.0001) {
    dirX = 0;
    dirZ = 1;
  } else {
    dirX /= length;
    dirZ /= length;
  }
  const baseAngle = Math.atan2(dirX, dirZ);
  const offsets: readonly number[] = [0, 0.85, -0.85, 1.7, -1.7, Math.PI];
  for (let i = 0; i < offsets.length; i++) {
    const angle = baseAngle + offsets[i];
    const sx = rockX + Math.sin(angle) * STAND_BACK;
    const sz = rockZ + Math.cos(angle) * STAND_BACK;
    const lx = worldToLocalX(sx - centerX, sz - centerZ, yaw);
    const lz = worldToLocalZ(sx - centerX, sz - centerZ, yaw);
    if (Math.abs(lx) < FOOTPRINT_CLEAR || Math.abs(lz) < FOOTPRINT_CLEAR) continue;
    return { x: sx, z: sz, heading: Math.atan2(rockX - sx, rockZ - sz) };
  }
  const angle = baseAngle + Math.PI;
  const sx = rockX + Math.sin(angle) * STAND_BACK;
  const sz = rockZ + Math.cos(angle) * STAND_BACK;
  return { x: sx, z: sz, heading: Math.atan2(rockX - sx, rockZ - sz) };
}

function buildOutboundPath(
  startLocal: readonly LocalNode[], standX: number, standZ: number,
  centerX: number, centerZ: number, yaw: number, floorY: number,
  heightAt: (wx: number, wz: number) => number
): BuiltPath {
  const nodes: PathNode[] = [];
  const deckY = floorY + QUARRY_DECK_TOP;
  for (let i = 0; i < startLocal.length; i++) {
    const node = startLocal[i];
    const wx = localToWorldX(centerX, yaw, node.x, node.z);
    const wz = localToWorldZ(centerX, yaw, node.x, node.z);
    pushPoint(nodes, wx, node.deck ? deckY : groundAt(heightAt, floorY, wx, wz), wz);
  }
  const lastDeck = startLocal[startLocal.length - 1];
  let ax = localToWorldX(centerX, yaw, lastDeck.x, lastDeck.z);
  let az = localToWorldZ(centerX, yaw, lastDeck.x, lastDeck.z);
  const standLx = worldToLocalX(standX - centerX, standZ - centerZ, yaw);
  const standLz = worldToLocalZ(standX - centerX, standZ - centerZ, yaw);
  const waypoints = outboundWaypoints(standLx, standLz);
  for (let i = 0; i < waypoints.length; i++) {
    const wx = localToWorldX(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
    const wz = localToWorldZ(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
    addGroundSegment(nodes, ax, az, wx, wz, floorY, heightAt);
    ax = wx;
    az = wz;
  }
  addGroundSegment(nodes, ax, az, standX, standZ, floorY, heightAt);
  return finishPath(nodes);
}

function buildToPickupPath(
  standX: number, standZ: number,
  centerX: number, centerZ: number, yaw: number, floorY: number,
  heightAt: (wx: number, wz: number) => number
): BuiltPath {
  const nodes: PathNode[] = [];
  const deckY = floorY + QUARRY_DECK_TOP;
  pushPoint(nodes, standX, groundAt(heightAt, floorY, standX, standZ), standZ);
  const standLx = worldToLocalX(standX - centerX, standZ - centerZ, yaw);
  const standLz = worldToLocalZ(standX - centerX, standZ - centerZ, yaw);
  const waypoints = returnWaypoints(standLx, standLz);
  let ax = standX;
  let az = standZ;
  for (let i = 0; i < waypoints.length; i++) {
    const wx = localToWorldX(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
    const wz = localToWorldZ(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
    addGroundSegment(nodes, ax, az, wx, wz, floorY, heightAt);
    ax = wx;
    az = wz;
  }
  const gateX = localToWorldX(centerX, yaw, GATE_LX, GATE_LZ);
  const gateZ = localToWorldZ(centerX, yaw, GATE_LX, GATE_LZ);
  const last = nodes[nodes.length - 1];
  addLinearSegment(nodes, ax, last.y, az, gateX, deckY, gateZ);
  const pickupX = localToWorldX(centerX, yaw, QUARRY_PICKUP.x, QUARRY_PICKUP.z);
  const pickupZ = localToWorldZ(centerX, yaw, QUARRY_PICKUP.x, QUARRY_PICKUP.z);
  addLinearSegment(nodes, gateX, deckY, gateZ, pickupX, deckY, pickupZ);
  return finishPath(nodes);
}

function buildPickupToHammockPath(
  centerX: number, centerZ: number, yaw: number, floorY: number
): BuiltPath {
  const nodes: PathNode[] = [];
  const deckY = floorY + QUARRY_DECK_TOP;
  let ax = 0;
  let az = 0;
  for (let i = 0; i < PICKUP_TO_HAMMOCK.length; i++) {
    const node = PICKUP_TO_HAMMOCK[i];
    const wx = localToWorldX(centerX, yaw, node.x, node.z);
    const wz = localToWorldZ(centerX, yaw, node.x, node.z);
    if (i === 0) pushPoint(nodes, wx, deckY, wz);
    else addLinearSegment(nodes, ax, deckY, az, wx, deckY, wz);
    ax = wx;
    az = wz;
  }
  return finishPath(nodes);
}

function buildReturnFromCurrent(
  curX: number, curY: number, curZ: number,
  centerX: number, centerZ: number, yaw: number, floorY: number,
  heightAt: (wx: number, wz: number) => number
): BuiltPath {
  const nodes: PathNode[] = [];
  const deckY = floorY + QUARRY_DECK_TOP;
  pushPoint(nodes, curX, curY, curZ);
  const lx = worldToLocalX(curX - centerX, curZ - centerZ, yaw);
  const lz = worldToLocalZ(curX - centerX, curZ - centerZ, yaw);
  const gateX = localToWorldX(centerX, yaw, GATE_LX, GATE_LZ);
  const gateZ = localToWorldZ(centerX, yaw, GATE_LX, GATE_LZ);
  const insideDeck = Math.abs(lx) <= DECK_HALF && Math.abs(lz) <= DECK_HALF;
  let ax = curX;
  let az = curZ;
  if (!insideDeck) {
    const waypoints = returnWaypoints(lx, lz);
    for (let i = 0; i < waypoints.length; i++) {
      const wx = localToWorldX(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
      const wz = localToWorldZ(centerX, yaw, waypoints[i].lx, waypoints[i].lz);
      addGroundSegment(nodes, ax, az, wx, wz, floorY, heightAt);
      ax = wx;
      az = wz;
    }
    const last = nodes[nodes.length - 1];
    addLinearSegment(nodes, ax, last.y, az, gateX, deckY, gateZ);
  } else {
    addLinearSegment(nodes, curX, curY, curZ, gateX, deckY, gateZ);
  }
  // gate -> centre -> hammock-side exit -> hammock.
  let px = gateX;
  let pz = gateZ;
  for (let i = 1; i < PICKUP_TO_HAMMOCK.length; i++) {
    const node = PICKUP_TO_HAMMOCK[i];
    const wx = localToWorldX(centerX, yaw, node.x, node.z);
    const wz = localToWorldZ(centerX, yaw, node.x, node.z);
    addLinearSegment(nodes, px, deckY, pz, wx, deckY, wz);
    px = wx;
    pz = wz;
  }
  return finishPath(nodes);
}

function depositAlive(grid: VoxelGrid, job: QuarryJob): boolean {
  const idx = grid.getIndex(job.cellX, job.cellY, job.cellZ);
  return grid.propType[idx] === PropType.GraniteDeposit && grid.propHp[idx] > 0;
}

/**
 * Animates the pirate quarrymen: they rest in the hammock while the quarry is
 * idle, walk to real granite deposits, mine chunks with pickaxe swings, carry
 * the stone to the output pile pickup point and return to rest when work stops.
 */
export class QuarryRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: QuarrymanGeometrySet = createQuarrymanGeometrySet();
  private readonly views = new Map<number, QuarryView>();
  private readonly blobs: BlobShadowBatch;
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, dirX: 0, dirZ: 0 };
  private blobCapacity = 4;
  private lastTimeTicks: number | null = null;

  public constructor(private readonly scene: THREE.Scene) {
    this.group.name = "quarry-workers";
    this.scene.add(this.group);
    this.blobs = new BlobShadowBatch(scene, this.blobCapacity);
  }

  public sync(
    quarries: readonly Quarry[],
    grid: VoxelGrid,
    timeTicks: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    const dt = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    if (quarries.length > this.blobCapacity) {
      this.blobCapacity = Math.max(quarries.length, this.blobCapacity * 2);
      this.blobs.growTo(this.blobCapacity);
    }
    this.blobs.begin();
    const active = new Set<number>();
    for (let i = 0; i < quarries.length; i++) {
      const quarry = quarries[i];
      active.add(quarry.id);
      let view = this.views.get(quarry.id);
      if (view === undefined) {
        view = this.createView();
        this.views.set(quarry.id, view);
        this.group.add(view.root);
      }
      this.updateView(view, quarry, grid, dt, heightAt);
    }
    this.blobs.commit();
    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      this.group.remove(view.root);
      this.views.delete(id);
    }
  }

  private createView(): QuarryView {
    const root = new THREE.Group();
    const worker = new THREE.Group();
    worker.scale.setScalar(QUARRYMAN_SCALE);
    worker.rotation.order = "YXZ";
    worker.visible = false;
    root.add(worker);

    const L = QUARRYMAN_LAYOUT;
    const torso = new THREE.Group();
    torso.position.y = L.hipY;
    worker.add(torso);
    torso.add(makeWorkerMesh(this.geometry.torso, this.geometry.material));

    const head = makeWorkerMesh(this.geometry.head, this.geometry.material);
    head.position.set(0, L.headY, 0.005);
    torso.add(head);

    const armLeft = makeWorkerMesh(this.geometry.arm, this.geometry.material);
    armLeft.position.set(L.armX, L.armY, 0);
    armLeft.rotation.z = 0.12;
    torso.add(armLeft);

    const armRight = makeWorkerMesh(this.geometry.arm, this.geometry.material);
    armRight.position.set(-L.armX, L.armY, 0);
    armRight.rotation.z = -0.12;
    torso.add(armRight);

    const pickaxe = makeWorkerMesh(this.geometry.pickaxe, this.geometry.material);
    pickaxe.position.set(0, L.handY, 0.015);
    armRight.add(pickaxe);

    const chunk = makeWorkerMesh(this.geometry.chunk, this.geometry.material);
    chunk.position.set(0.03, L.chunkY, L.chunkZ);
    chunk.rotation.set(0, 0.3, 0.2);
    chunk.scale.setScalar(0.95);
    chunk.visible = false;
    torso.add(chunk);

    const legLeft = makeWorkerMesh(this.geometry.leg, this.geometry.material);
    legLeft.position.set(L.legX, L.hipY, 0);
    worker.add(legLeft);
    const legRight = makeWorkerMesh(this.geometry.leg, this.geometry.material);
    legRight.position.set(-L.legX, L.hipY, 0);
    worker.add(legRight);

    const chips: THREE.Mesh[] = [];
    for (let i = 0; i < CHIP_COUNT; i++) {
      const chip = makeWorkerMesh(CHIP_GEO, CHIP_MATERIALS[i % CHIP_MATERIALS.length]);
      chip.visible = false;
      root.add(chip);
      chips.push(chip);
    }
    const dust: THREE.Mesh[] = [];
    for (let i = 0; i < DUST_COUNT; i++) {
      const puff = makeWorkerMesh(DUST_GEO, SMOKE);
      puff.visible = false;
      root.add(puff);
      dust.push(puff);
    }

    return {
      root, worker, torso, head, armLeft, armRight, legLeft, legRight, pickaxe, chunk,
      chips, dust,
      state: QuarrymanState.Resting, stateElapsed: 0, path: EMPTY_PATH, pathWalkTicks: 1,
      phase: 0, heading: 0, snap: true, job: null, lastX: 0, lastY: 0, lastZ: 0
    };
  }

  private updateView(
    view: QuarryView, quarry: Quarry, grid: VoxelGrid, dt: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    const offset = (quarry.def.size - 1) * 0.5;
    const centerX = quarry.x + offset;
    const centerZ = quarry.z + offset;
    const yaw = buildingYaw(quarry.rotation);
    const floorY = quarry.y - 0.5;
    const working = quarry.isWorking;

    switch (view.state) {
      case QuarrymanState.Resting: {
        const hx = localToWorldX(centerX, yaw, QUARRY_HAMMOCK.x, QUARRY_HAMMOCK.z);
        const hz = localToWorldZ(centerX, yaw, QUARRY_HAMMOCK.x, QUARRY_HAMMOCK.z);
        const hy = floorY + QUARRY_HAMMOCK.y;
        view.worker.visible = true;
        view.worker.position.set(hx, hy, hz);
        view.worker.rotation.set(-Math.PI / 2, yaw + QUARRY_HAMMOCK.yaw, 0);
        view.lastX = hx;
        view.lastY = hy;
        view.lastZ = hz;
        view.pickaxe.visible = false;
        view.chunk.visible = false;
        this.hideParticles(view);
        this.poseRest(view, dt);
        if (working) {
          this.startJob(view, quarry, grid, centerX, centerZ, yaw, floorY, heightAt, false);
        }
        return;
      }
      case QuarrymanState.WalkingToRock: {
        const job = view.job;
        if (job === null || !working || !depositAlive(grid, job)) {
          this.beginReturn(view, view.lastX, view.lastY, view.lastZ,
            centerX, centerZ, yaw, floorY, heightAt);
          return;
        }
        view.stateElapsed += dt;
        const progress = clamp01(view.stateElapsed / view.pathWalkTicks);
        samplePath(view.path, view.path.total * progress, this.sample, false);
        this.placeOnGround(view, this.sample.x, this.sample.y, this.sample.z);
        const targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
        this.face(view, targetHeading, dt, view.snap);
        view.snap = false;
        view.worker.rotation.set(0, view.heading, 0);
        view.pickaxe.visible = true;
        view.chunk.visible = false;
        this.hideParticles(view);
        this.blobs.add(
          this.sample.x, this.sample.y, this.sample.z,
          QUARRYMAN_LAYOUT.blobRadius * QUARRYMAN_SCALE
        );
        this.poseWalk(view, dt, false);
        if (progress >= 1) {
          view.state = QuarrymanState.Mining;
          view.stateElapsed = 0;
          view.snap = true;
          view.heading = job.headingToRock;
          const standY = groundAt(heightAt, floorY, job.standX, job.standZ);
          view.lastX = job.standX;
          view.lastY = standY;
          view.lastZ = job.standZ;
        }
        return;
      }
      case QuarrymanState.Mining: {
        const job = view.job;
        if (job === null || !working || !depositAlive(grid, job)) {
          this.beginReturn(view, view.lastX, view.lastY, view.lastZ,
            centerX, centerZ, yaw, floorY, heightAt);
          return;
        }
        view.stateElapsed += dt;
        const standY = groundAt(heightAt, floorY, job.standX, job.standZ);
        this.placeOnGround(view, job.standX, standY, job.standZ);
        this.face(view, job.headingToRock, dt, view.snap);
        view.snap = false;
        view.worker.rotation.set(0, view.heading, 0);
        view.pickaxe.visible = true;
        view.chunk.visible = false;
        this.blobs.add(
          job.standX, standY, job.standZ, QUARRYMAN_LAYOUT.blobRadius * QUARRYMAN_SCALE
        );
        this.poseMine(view, clamp01(view.stateElapsed / MINE_TICKS));
        this.animateMiningChips(view, job, view.stateElapsed);
        if (view.stateElapsed >= MINE_TICKS) {
          this.hideParticles(view);
          view.state = QuarrymanState.Carrying;
          view.stateElapsed = 0;
          view.snap = true;
          view.path = job.toPickup;
          view.pathWalkTicks = job.toPickupTicks;
          view.pickaxe.visible = false;
          view.chunk.visible = true;
        }
        return;
      }
      case QuarrymanState.Carrying: {
        const job = view.job;
        if (job === null) {
          this.beginReturn(view, view.lastX, view.lastY, view.lastZ,
            centerX, centerZ, yaw, floorY, heightAt);
          return;
        }
        view.stateElapsed += dt;
        const progress = clamp01(view.stateElapsed / view.pathWalkTicks);
        samplePath(view.path, view.path.total * progress, this.sample, false);
        this.placeOnGround(view, this.sample.x, this.sample.y, this.sample.z);
        const targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
        this.face(view, targetHeading, dt, view.snap);
        view.snap = false;
        view.worker.rotation.set(0, view.heading, 0);
        view.pickaxe.visible = false;
        view.chunk.visible = true;
        this.hideParticles(view);
        this.blobs.add(
          this.sample.x, this.sample.y, this.sample.z,
          QUARRYMAN_LAYOUT.blobRadius * QUARRYMAN_SCALE
        );
        this.poseWalk(view, dt, true);
        if (progress >= 1) {
          view.state = QuarrymanState.Depositing;
          view.stateElapsed = 0;
          view.snap = true;
          view.lastX = job.pickupX;
          view.lastY = job.pickupY;
          view.lastZ = job.pickupZ;
        }
        return;
      }
      case QuarrymanState.Depositing: {
        const job = view.job;
        if (job === null) {
          this.beginReturn(view, view.lastX, view.lastY, view.lastZ,
            centerX, centerZ, yaw, floorY, heightAt);
          return;
        }
        view.stateElapsed += dt;
        const progress = clamp01(view.stateElapsed / DEPOSIT_TICKS);
        this.placeOnGround(view, job.pickupX, job.pickupY, job.pickupZ);
        this.face(view, job.pickupHeading, dt, view.snap);
        view.snap = false;
        view.worker.rotation.set(0, view.heading, 0);
        view.pickaxe.visible = false;
        view.chunk.visible = progress < 0.62;
        this.blobs.add(
          job.pickupX, job.pickupY, job.pickupZ,
          QUARRYMAN_LAYOUT.blobRadius * QUARRYMAN_SCALE
        );
        this.poseDeposit(view, progress);
        this.animateDepositDust(view, job, progress);
        if (view.stateElapsed >= DEPOSIT_TICKS) {
          this.hideParticles(view);
          view.chunk.visible = false;
          if (working && this.startJob(
            view, quarry, grid, centerX, centerZ, yaw, floorY, heightAt, true
          )) return;
          this.beginReturnFromPickup(view, centerX, centerZ, yaw, floorY);
        }
        return;
      }
      case QuarrymanState.Returning: {
        view.stateElapsed += dt;
        const progress = clamp01(view.stateElapsed / view.pathWalkTicks);
        samplePath(view.path, view.path.total * progress, this.sample, false);
        this.placeOnGround(view, this.sample.x, this.sample.y, this.sample.z);
        const targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
        this.face(view, targetHeading, dt, view.snap);
        view.snap = false;
        view.worker.rotation.set(0, view.heading, 0);
        view.pickaxe.visible = true;
        view.chunk.visible = false;
        this.hideParticles(view);
        this.blobs.add(
          this.sample.x, this.sample.y, this.sample.z,
          QUARRYMAN_LAYOUT.blobRadius * QUARRYMAN_SCALE
        );
        this.poseWalk(view, dt, false);
        if (progress >= 1) {
          view.state = QuarrymanState.Resting;
          view.stateElapsed = 0;
          view.snap = true;
          view.job = null;
          this.hideParticles(view);
        }
        return;
      }
    }
  }

  private startJob(
    view: QuarryView, quarry: Quarry, grid: VoxelGrid,
    centerX: number, centerZ: number, yaw: number, floorY: number,
    heightAt: (wx: number, wz: number) => number, fromPickup: boolean
  ): boolean {
    const radius = quarry.def.workRadius;
    if (radius <= 0) return false;
    const match = findNearestProp(
      grid, quarry.x, quarry.z, quarry.def.size, radius,
      (type, hp) => type === PropType.GraniteDeposit && hp > 0
    );
    if (match === null) return false;

    const targetX = match.x + propJitterX(match.x, match.z);
    const targetZ = match.z + propJitterZ(match.x, match.z);
    const targetY = groundAt(heightAt, floorY, targetX, targetZ);
    const gateX = localToWorldX(centerX, yaw, GATE_LX, GATE_LZ);
    const gateZ = localToWorldZ(centerX, yaw, GATE_LX, GATE_LZ);
    const stand = chooseStand(targetX, targetZ, gateX, gateZ, centerX, centerZ, yaw);
    const toRock = buildOutboundPath(
      fromPickup ? PICKUP_OUTBOUND : HAMMOCK_OUTBOUND,
      stand.x, stand.z, centerX, centerZ, yaw, floorY, heightAt
    );
    const toPickup = buildToPickupPath(
      stand.x, stand.z, centerX, centerZ, yaw, floorY, heightAt
    );
    const deckY = floorY + QUARRY_DECK_TOP;
    const pickupX = localToWorldX(centerX, yaw, QUARRY_PICKUP.x, QUARRY_PICKUP.z);
    const pickupZ = localToWorldZ(centerX, yaw, QUARRY_PICKUP.x, QUARRY_PICKUP.z);
    const pileX = localToWorldX(centerX, yaw, QUARRY_OUTPUT.x, QUARRY_OUTPUT.z);
    const pileZ = localToWorldZ(centerX, yaw, QUARRY_OUTPUT.x, QUARRY_OUTPUT.z);
    const job: QuarryJob = {
      cellX: match.x, cellY: match.y, cellZ: match.z,
      targetX, targetY, targetZ,
      standX: stand.x, standZ: stand.z, headingToRock: stand.heading,
      pickupX, pickupY: deckY, pickupZ,
      pickupHeading: Math.atan2(pileX - pickupX, pileZ - pickupZ),
      toRock, toRockTicks: walkTicksFor(toRock),
      toPickup, toPickupTicks: walkTicksFor(toPickup)
    };
    view.job = job;
    view.path = toRock;
    view.pathWalkTicks = job.toRockTicks;
    view.state = QuarrymanState.WalkingToRock;
    view.stateElapsed = 0;
    view.snap = true;
    view.chunk.visible = false;
    this.hideParticles(view);
    return true;
  }

  private beginReturn(
    view: QuarryView, curX: number, curY: number, curZ: number,
    centerX: number, centerZ: number, yaw: number, floorY: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    view.job = null;
    view.path = buildReturnFromCurrent(
      curX, curY, curZ, centerX, centerZ, yaw, floorY, heightAt
    );
    view.pathWalkTicks = walkTicksFor(view.path);
    view.state = QuarrymanState.Returning;
    view.stateElapsed = 0;
    view.snap = true;
    view.chunk.visible = false;
    view.pickaxe.visible = true;
    this.hideParticles(view);
  }

  private beginReturnFromPickup(
    view: QuarryView, centerX: number, centerZ: number, yaw: number, floorY: number
  ): void {
    view.job = null;
    view.path = buildPickupToHammockPath(centerX, centerZ, yaw, floorY);
    view.pathWalkTicks = walkTicksFor(view.path);
    view.state = QuarrymanState.Returning;
    view.stateElapsed = 0;
    view.snap = true;
    view.chunk.visible = false;
    view.pickaxe.visible = true;
    this.hideParticles(view);
  }

  private placeOnGround(view: QuarryView, x: number, y: number, z: number): void {
    view.worker.visible = true;
    view.worker.position.set(x, y + 0.004, z);
    view.lastX = x;
    view.lastY = y;
    view.lastZ = z;
  }

  private face(view: QuarryView, target: number, dt: number, snap: boolean): void {
    if (snap) {
      view.heading = target;
      return;
    }
    const delta = Math.atan2(Math.sin(target - view.heading), Math.cos(target - view.heading));
    const maxTurn = dt * 2.4;
    view.heading += Math.max(-maxTurn, Math.min(maxTurn, delta));
  }

  private resetPose(view: QuarryView): void {
    const L = QUARRYMAN_LAYOUT;
    view.torso.position.set(0, L.hipY, 0);
    view.torso.rotation.set(0, 0, 0);
    view.torso.scale.set(1, 1, 1);
    view.head.rotation.set(0, 0, 0);
    view.armLeft.rotation.set(0, 0, 0.12);
    view.armRight.rotation.set(0, 0, -0.12);
    view.legLeft.rotation.set(0, 0, 0);
    view.legRight.rotation.set(0, 0, 0);
    view.pickaxe.position.set(0, L.handY, 0.015);
    view.pickaxe.rotation.set(0, 0, 0);
    view.chunk.position.set(0.03, L.chunkY, L.chunkZ);
    view.chunk.rotation.set(0, 0.3, 0.2);
  }

  private poseRest(view: QuarryView, dt: number): void {
    const L = QUARRYMAN_LAYOUT;
    view.phase += dt * 0.08;
    const breathe = Math.sin(view.phase);
    this.resetPose(view);
    view.torso.position.y = L.hipY + breathe * 0.004;
    view.torso.scale.set(1 + breathe * 0.012, 1, 1 + breathe * 0.028);
    view.torso.rotation.x = 0.02;
    view.head.rotation.set(0.16, 0, 0.08 + breathe * 0.015);
    view.armLeft.rotation.set(-1.2, 0, 0.52);
    view.armRight.rotation.set(-0.5, 0, -0.34);
    view.legLeft.rotation.set(0.14, 0, -0.12);
    view.legRight.rotation.set(-0.08, 0, 0.14);
  }

  private poseWalk(view: QuarryView, dt: number, carrying: boolean): void {
    const L = QUARRYMAN_LAYOUT;
    view.phase += dt * WALK_PHASE_PER_TICK;
    const s = Math.sin(view.phase);
    this.resetPose(view);
    view.legLeft.rotation.x = s * (carrying ? 0.45 : 0.55);
    view.legRight.rotation.x = -s * (carrying ? 0.45 : 0.55);
    view.torso.position.y = L.hipY + Math.abs(s) * 0.014;
    view.torso.rotation.z = s * (carrying ? 0.1 : 0.075);
    view.torso.rotation.x = carrying ? 0.16 : 0.05;
    view.head.rotation.z = -s * 0.03;
    if (carrying) {
      view.chunk.position.set(0.03, L.chunkY + Math.abs(s) * 0.006, L.chunkZ);
      view.armLeft.rotation.set(-1.05, 0, 0.5);
      view.armRight.rotation.set(-0.95, 0, -0.55);
    } else {
      view.armLeft.rotation.x = s * 0.45;
      view.armLeft.rotation.z = 0.12;
      view.armRight.rotation.set(0.48 - s * 0.06, 0, -0.22);
      view.pickaxe.rotation.set(-0.72, 0, 0);
    }
  }

  private poseMine(view: QuarryView, progress: number): void {
    const L = QUARRYMAN_LAYOUT;
    this.resetPose(view);
    const phase = progress * TAU * MINE_SWINGS;
    const lift = 0.5 + 0.5 * Math.cos(phase);
    const hit = 0.5 - 0.5 * Math.cos(phase);
    view.torso.position.y = L.hipY - hit * 0.012;
    view.torso.rotation.x = 0.08 + hit * 0.22 - lift * 0.06;
    view.torso.rotation.z = Math.sin(phase) * 0.04;
    view.head.rotation.x = 0.1;
    view.legLeft.rotation.x = -0.16;
    view.legRight.rotation.x = 0.22;
    view.armLeft.rotation.set(0.35 - hit * 1.35, 0, 0.28);
    view.armRight.rotation.set(0.45 - hit * 1.25, 0, -0.22);
    view.pickaxe.rotation.set(-1.35 + hit * 4.4, 0, 0);
  }

  private poseDeposit(view: QuarryView, progress: number): void {
    const L = QUARRYMAN_LAYOUT;
    this.resetPose(view);
    const bend = Math.sin(clamp01(progress / 0.72) * Math.PI * 0.5);
    const release = clamp01((progress - 0.45) / 0.2);
    view.torso.position.y = L.hipY - bend * 0.015;
    view.torso.rotation.x = 0.12 + bend * 0.58 - release * 0.08;
    view.head.rotation.x = 0.15 + bend * 0.2;
    view.legLeft.rotation.x = -0.16;
    view.legRight.rotation.x = 0.22;
    view.armLeft.rotation.set(-0.75 - bend * 0.45, 0, 0.28);
    view.armRight.rotation.set(-0.7 - bend * 0.45, 0, -0.25);
    view.chunk.position.set(
      0.03 + release * 0.06,
      L.chunkY - bend * 0.07 - release * 0.12,
      L.chunkZ + 0.04 + release * 0.12
    );
  }

  private animateMiningChips(view: QuarryView, job: QuarryJob, mineElapsed: number): void {
    const progress = clamp01(mineElapsed / MINE_TICKS);
    for (let i = 0; i < view.chips.length; i++) {
      const chip = view.chips[i];
      chip.visible = true;
      const t = (progress * 3 + i / view.chips.length) % 1;
      const angle = i * 2.1 + progress * 4.5;
      const radius = 0.06 + t * 0.26;
      chip.position.set(
        job.targetX + Math.cos(angle) * radius,
        job.targetY + 0.28 + Math.sin(t * Math.PI) * 0.2 - t * 0.16,
        job.targetZ + Math.sin(angle) * radius
      );
      chip.rotation.set(i + t * 5, i * 1.4 + t * 7, t * 4);
      chip.scale.setScalar(Math.min(1, t * 8, (1 - t) * 8) * (0.8 + (i % 2) * 0.25));
    }
    for (let i = 0; i < view.dust.length; i++) {
      const puff = view.dust[i];
      const t = (progress * 1.8 + i / view.dust.length) % 1;
      puff.visible = true;
      puff.position.set(
        job.targetX + Math.sin(i * 2.3 + progress * 4) * 0.1,
        job.targetY + 0.2 + t * 0.22,
        job.targetZ + Math.cos(i * 1.7 + progress * 2) * 0.1
      );
      puff.scale.setScalar(0.5 + t * 1.1);
    }
  }

  private animateDepositDust(view: QuarryView, job: QuarryJob, progress: number): void {
    const active = progress > 0.25 && progress < 0.9;
    const t = clamp01((progress - 0.25) / 0.65);
    for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
    for (let i = 0; i < view.dust.length; i++) {
      const puff = view.dust[i];
      puff.visible = active;
      if (!active) continue;
      const angle = i * 2.4 + progress * 3;
      puff.position.set(
        job.pickupX + Math.cos(angle) * (0.05 + t * 0.1),
        job.pickupY + 0.10 + t * 0.16,
        job.pickupZ + Math.sin(angle) * (0.05 + t * 0.1)
      );
      puff.scale.setScalar(0.45 + t * 1.0);
    }
  }

  private hideParticles(view: QuarryView): void {
    for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
    for (let i = 0; i < view.dust.length; i++) view.dust[i].visible = false;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.geometry.dispose();
    this.blobs.dispose();
  }
}
