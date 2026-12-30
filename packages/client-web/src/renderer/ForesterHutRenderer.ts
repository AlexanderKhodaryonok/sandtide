import { ForesterHut } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { BARK } from "./buildings/BuildingParts";
import {
  FORESTER_HUT_DECK_TOP, FORESTER_HUT_DOOR
} from "./buildings/ForesterHutModel";
import { BlobShadowBatch } from "./BlobShadows";
import {
  PlantedTreeEvent, cellHash, propCellKey, propJitterX, propJitterZ
} from "./propPlacement";
import {
  FORESTER_LAYOUT, ForesterGeometrySet, createForesterGeometrySet
} from "./units/ForesterModel";

const FORESTER_SCALE = 0.76;
const WALK_PHASE_PER_TICK = 0.86;
const WALK_CELLS_PER_TICK = 0.19;
const MIN_WALK_TICKS = 10;
const MAX_WALK_TICKS = 36;
const EXIT_DELAY_TICKS = 4;
const DIG_TICKS = 8;
const PLANT_TICKS = 9;
const TAMP_TICKS = 4;
const SOIL_GROW_TICKS = 4;
const PLANT_REVEAL_PROGRESS = 0.55;
const DOOR_CLEAR_DISTANCE = 0.34;
const DOOR_CLOSE_BUFFER_TICKS = 3;
const DOOR_RETURN_LEAD_TICKS = 6;
const STAND_BACK_MIN = 0.12;
const STAND_BACK_MAX = 0.3;
const ROUTE_STEP = 0.6;
const HUT_CLEAR_X = 1.32;
const HUT_CLEAR_Z = 1.15;
const FRONT_CLEAR_Z = 1.12;

interface LocalNode {
  readonly x: number;
  readonly z: number;
  readonly deck: boolean;
}

const DECK_ROUTE: readonly LocalNode[] = [
  { x: FORESTER_HUT_DOOR.x, z: FORESTER_HUT_DOOR.z - 0.12, deck: true },
  { x: FORESTER_HUT_DOOR.x, z: 0.34, deck: true },
  { x: -0.42, z: 0.58, deck: true },
  { x: -0.28, z: 0.82, deck: true },
  { x: -0.08, z: 1.04, deck: false }
];

interface PathNode {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dist: number;
}

interface BuiltPath {
  readonly nodes: PathNode[];
  readonly total: number;
}

interface PathSample {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
}

interface PlantJob {
  readonly event: PlantedTreeEvent;
  readonly key: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly standX: number;
  readonly standZ: number;
  readonly headingToPlant: number;
  readonly path: BuiltPath;
  readonly walkTicks: number;
  readonly soil: THREE.Mesh;
  elapsed: number;
  revealed: boolean;
  soilGrown: boolean;
}

interface ForesterView {
  readonly root: THREE.Group;
  readonly worker: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Mesh;
  readonly armLeft: THREE.Mesh;
  readonly armRight: THREE.Mesh;
  readonly legLeft: THREE.Mesh;
  readonly legRight: THREE.Mesh;
  readonly shovel: THREE.Mesh;
  readonly queue: PlantedTreeEvent[];
  job: PlantJob | null;
  phase: number;
  heading: number;
  initialized: boolean;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = false;
  result.receiveShadow = false;
  return result;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const p = t - 1;
  return 1 + c3 * p * p * p + c1 * p * p;
}

function localToWorldX(centerX: number, yaw: number, lx: number, lz: number): number {
  return centerX + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
}

function localToWorldZ(centerZ: number, yaw: number, lx: number, lz: number): number {
  return centerZ - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
}

function worldToLocalX(dx: number, dz: number, yaw: number): number {
  return Math.cos(yaw) * dx - Math.sin(yaw) * dz;
}

function worldToLocalZ(dx: number, dz: number, yaw: number): number {
  return Math.sin(yaw) * dx + Math.cos(yaw) * dz;
}

function groundAt(
  heightAt: (wx: number, wz: number) => number, hut: ForesterHut, wx: number, wz: number
): number {
  const sampled = heightAt(wx, wz);
  return Number.isFinite(sampled) ? sampled : hut.y - 0.5;
}

/**
 * Builds the walking polyline from the doorway, around the hut if needed, to a stand
 * point beside the real planted tree cell.
 */
function buildJobPath(
  hut: ForesterHut, centerX: number, centerZ: number, yaw: number, floorY: number,
  targetX: number, targetZ: number,
  heightAt: (wx: number, wz: number) => number
): { path: BuiltPath; standX: number; standZ: number } {
  const nodes: PathNode[] = [];
  let distance = 0;
  let previousX = 0;
  let previousZ = 0;
  const push = (x: number, y: number, z: number): void => {
    if (nodes.length > 0) distance += Math.hypot(x - previousX, z - previousZ);
    nodes.push({ x, y, z, dist: distance });
    previousX = x;
    previousZ = z;
  };

  for (let i = 0; i < DECK_ROUTE.length; i++) {
    const node = DECK_ROUTE[i];
    const x = localToWorldX(centerX, yaw, node.x, node.z);
    const z = localToWorldZ(centerZ, yaw, node.x, node.z);
    push(x, node.deck ? floorY + FORESTER_HUT_DECK_TOP : groundAt(heightAt, hut, x, z), z);
  }

  const gateLocalX = DECK_ROUTE[DECK_ROUTE.length - 1].x;
  const gateLocalZ = DECK_ROUTE[DECK_ROUTE.length - 1].z;
  const targetLx = worldToLocalX(targetX - centerX, targetZ - centerZ, yaw);
  const targetLz = worldToLocalZ(targetX - centerX, targetZ - centerZ, yaw);

  const waypoints: { lx: number; lz: number }[] = [];
  if (targetLz < 0.95) {
    const side = targetLx >= gateLocalX ? 1 : -1;
    waypoints.push({ lx: side * HUT_CLEAR_X, lz: FRONT_CLEAR_Z });
    if (targetLz < -HUT_CLEAR_Z) waypoints.push({ lx: side * HUT_CLEAR_X, lz: -HUT_CLEAR_Z });
  }

  const previousLocal = waypoints.length > 0
    ? waypoints[waypoints.length - 1]
    : { lx: gateLocalX, lz: gateLocalZ };
  let approachX = targetLx - previousLocal.lx;
  let approachZ = targetLz - previousLocal.lz;
  const approachLength = Math.hypot(approachX, approachZ);
  if (approachLength < 0.0001) {
    approachX = 0;
    approachZ = 1;
  } else {
    approachX /= approachLength;
    approachZ /= approachLength;
  }
  const distanceFromGate = Math.hypot(targetLx - gateLocalX, targetLz - gateLocalZ);
  const back = Math.min(
    STAND_BACK_MAX, Math.max(STAND_BACK_MIN, Math.min(approachLength, distanceFromGate) - 0.04)
  );
  const standLx = targetLx - approachX * back;
  const standLz = targetLz - approachZ * back;

  const localPoints = [
    { lx: gateLocalX, lz: gateLocalZ }, ...waypoints, { lx: standLx, lz: standLz }
  ];
  for (let s = 0; s < localPoints.length - 1; s++) {
    const a = localPoints[s];
    const b = localPoints[s + 1];
    const segment = Math.hypot(b.lx - a.lx, b.lz - a.lz);
    const steps = Math.max(1, Math.ceil(segment / ROUTE_STEP));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const lx = a.lx + (b.lx - a.lx) * t;
      const lz = a.lz + (b.lz - a.lz) * t;
      const wx = localToWorldX(centerX, yaw, lx, lz);
      const wz = localToWorldZ(centerZ, yaw, lx, lz);
      push(wx, groundAt(heightAt, hut, wx, wz), wz);
    }
  }

  return {
    path: { nodes, total: distance },
    standX: localToWorldX(centerX, yaw, standLx, standLz),
    standZ: localToWorldZ(centerZ, yaw, standLx, standLz)
  };
}

function samplePath(path: BuiltPath, distance: number, out: PathSample, reverse: boolean): void {
  const target = Math.min(path.total, Math.max(0, distance));
  let index = 0;
  while (index < path.nodes.length - 2 && path.nodes[index + 1].dist < target) index++;
  const a = path.nodes[index];
  const b = path.nodes[Math.min(index + 1, path.nodes.length - 1)];
  const length = b.dist - a.dist || 1;
  const t = clamp01((target - a.dist) / length);
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  const direction = reverse ? -1 : 1;
  out.dirX = ((b.x - a.x) / length) * direction;
  out.dirZ = ((b.z - a.z) / length) * direction;
}

/**
 * Animates foresters leaving their huts, walking to the exact cells where the
 * simulation planted trees, digging, planting the real prop and returning.
 */
export class ForesterHutRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: ForesterGeometrySet = createForesterGeometrySet();
  private readonly soilGeometry = new THREE.CylinderGeometry(0.13, 0.165, 0.035, 9);
  private readonly views = new Map<number, ForesterView>();
  private readonly pendingByHut = new Map<number, PlantedTreeEvent[]>();
  private readonly hiddenTrees = new Set<string>();
  private readonly blobs: BlobShadowBatch;
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, dirX: 0, dirZ: 0 };
  private blobCapacity = 4;
  private lastTimeTicks: number | null = null;

  public constructor(private readonly scene: THREE.Scene) {
    this.group.name = "forester-workers";
    this.scene.add(this.group);
    this.blobs = new BlobShadowBatch(scene, this.blobCapacity);
  }

  /** Matches freshly planted tree cells to the nearest forester hut and hides them until he plants them. */
  public queuePlantedTrees(events: readonly PlantedTreeEvent[], huts: readonly ForesterHut[]): void {
    for (let e = 0; e < events.length; e++) {
      const event = events[e];
      const key = propCellKey(event.x, event.y, event.z);
      if (this.hiddenTrees.has(key)) continue;
      let bestHut: ForesterHut | null = null;
      let bestDistance = Infinity;
      for (let h = 0; h < huts.length; h++) {
        const hut = huts[h];
        const radius = hut.def.workRadius;
        if (radius <= 0) continue;
        const maxX = hut.x + hut.def.size - 1;
        const maxZ = hut.z + hut.def.size - 1;
        const dx = event.x < hut.x ? hut.x - event.x : event.x > maxX ? event.x - maxX : 0;
        const dz = event.z < hut.z ? hut.z - event.z : event.z > maxZ ? event.z - maxZ : 0;
        const distSq = dx * dx + dz * dz;
        if (distSq > radius * radius || distSq >= bestDistance) continue;
        bestDistance = distSq;
        bestHut = hut;
      }
      if (bestHut === null) continue;
      this.hiddenTrees.add(key);
      let queue = this.pendingByHut.get(bestHut.id);
      if (queue === undefined) {
        queue = [];
        this.pendingByHut.set(bestHut.id, queue);
      }
      queue.push(event);
    }
  }

  /** True while a newly planted tree cell is waiting for its forester to finish planting. */
  public isTreeHidden(x: number, y: number, z: number): boolean {
    return this.hiddenTrees.has(propCellKey(x, y, z));
  }

  public sync(
    huts: readonly ForesterHut[],
    timeTicks: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void
  ): PlantedTreeEvent[] {
    const dt = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    if (huts.length > this.blobCapacity) {
      this.blobCapacity = Math.max(huts.length, this.blobCapacity * 2);
      this.blobs.growTo(this.blobCapacity);
    }
    this.blobs.begin();
    const active = new Set<number>();
    const revealed: PlantedTreeEvent[] = [];
    for (let i = 0; i < huts.length; i++) {
      const hut = huts[i];
      active.add(hut.id);
      let view = this.views.get(hut.id);
      if (view === undefined) {
        view = this.createView();
        this.views.set(hut.id, view);
        this.group.add(view.root);
      }
      const incoming = this.pendingByHut.get(hut.id);
      if (incoming !== undefined) {
        for (let q = 0; q < incoming.length; q++) view.queue.push(incoming[q]);
        this.pendingByHut.delete(hut.id);
      }
      this.updateView(view, hut, dt, heightAt, setDoorOpen, revealed);
    }
    this.blobs.commit();

    for (const [id, queue] of this.pendingByHut) {
      if (active.has(id)) continue;
      for (let i = 0; i < queue.length; i++) this.revealEvent(queue[i], revealed);
      this.pendingByHut.delete(id);
    }
    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      if (view.job !== null) this.revealJob(view.job, revealed);
      for (let i = 0; i < view.queue.length; i++) this.revealEvent(view.queue[i], revealed);
      this.group.remove(view.root);
      this.views.delete(id);
    }
    return revealed;
  }

  private createView(): ForesterView {
    const root = new THREE.Group();
    const worker = new THREE.Group();
    worker.scale.setScalar(FORESTER_SCALE);
    worker.rotation.order = "YXZ";
    worker.visible = false;
    root.add(worker);

    const L = FORESTER_LAYOUT;
    const torso = new THREE.Group();
    torso.position.y = L.hipY;
    worker.add(torso);
    torso.add(mesh(this.geometry.torso, this.geometry.material));
    const head = mesh(this.geometry.head, this.geometry.material);
    head.position.set(0, L.headY, 0.005);
    torso.add(head);

    const armLeft = mesh(this.geometry.arm, this.geometry.material);
    armLeft.position.set(L.armX, L.armY, 0);
    armLeft.rotation.z = 0.12;
    torso.add(armLeft);
    const armRight = mesh(this.geometry.arm, this.geometry.material);
    armRight.position.set(-L.armX, L.armY, 0);
    armRight.rotation.z = -0.3;
    torso.add(armRight);

    const shovel = mesh(this.geometry.shovel, this.geometry.material);
    shovel.scale.setScalar(0.88);
    shovel.position.set(L.shovelX, L.shovelY, L.shovelZ);
    shovel.rotation.set(-0.08, 0, 0.26);
    torso.add(shovel);

    const legLeft = mesh(this.geometry.pegLeg, this.geometry.material);
    legLeft.position.set(L.legX, L.hipY, 0);
    worker.add(legLeft);
    const legRight = mesh(this.geometry.leg, this.geometry.material);
    legRight.position.set(-L.legX, L.hipY, 0);
    worker.add(legRight);

    return {
      root, worker, torso, head, armLeft, armRight, legLeft, legRight, shovel,
      queue: [], job: null, phase: 0, heading: 0, initialized: false
    };
  }

  private beginJob(
    view: ForesterView, hut: ForesterHut, event: PlantedTreeEvent,
    heightAt: (wx: number, wz: number) => number
  ): PlantJob {
    const offset = (hut.def.size - 1) * 0.5;
    const centerX = hut.x + offset;
    const centerZ = hut.z + offset;
    const yaw = buildingYaw(hut.rotation);
    const floorY = hut.y - 0.5;
    const targetX = event.x + propJitterX(event.x, event.z);
    const targetZ = event.z + propJitterZ(event.x, event.z);
    const targetY = groundAt(heightAt, hut, targetX, targetZ);
    const built = buildJobPath(
      hut, centerX, centerZ, yaw, floorY, targetX, targetZ, heightAt
    );
    const walkTicks = Math.min(
      MAX_WALK_TICKS, Math.max(MIN_WALK_TICKS, Math.round(built.path.total / WALK_CELLS_PER_TICK))
    );
    const soil = mesh(this.soilGeometry, BARK);
    soil.position.set(targetX, targetY + 0.018, targetZ);
    soil.rotation.y = yaw + cellHash(event.x, event.z, 777) * Math.PI * 2;
    soil.visible = false;
    view.root.add(soil);
    return {
      event,
      key: propCellKey(event.x, event.y, event.z),
      targetX, targetY, targetZ,
      standX: built.standX,
      standZ: built.standZ,
      headingToPlant: Math.atan2(targetX - built.standX, targetZ - built.standZ),
      path: built.path,
      walkTicks,
      soil,
      elapsed: 0,
      revealed: false,
      soilGrown: false
    };
  }

  private revealEvent(event: PlantedTreeEvent, revealed: PlantedTreeEvent[]): void {
    const key = propCellKey(event.x, event.y, event.z);
    if (!this.hiddenTrees.has(key)) return;
    this.hiddenTrees.delete(key);
    revealed.push(event);
  }

  private revealJob(job: PlantJob, revealed: PlantedTreeEvent[]): void {
    if (job.revealed) return;
    job.revealed = true;
    this.revealEvent(job.event, revealed);
  }

  private updateView(
    view: ForesterView, hut: ForesterHut, dt: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void,
    revealed: PlantedTreeEvent[]
  ): void {
    if (view.job === null && view.queue.length > 0) {
      const event = view.queue.shift() as PlantedTreeEvent;
      view.job = this.beginJob(view, hut, event, heightAt);
    }
    const job = view.job;
    if (job === null) {
      view.worker.visible = false;
      setDoorOpen(hut.id, false);
      return;
    }

    job.elapsed += dt;
    const elapsed = job.elapsed;
    const exitEnd = EXIT_DELAY_TICKS + job.walkTicks;
    const digStart = exitEnd;
    const digEnd = digStart + DIG_TICKS;
    const plantStart = digEnd;
    const plantEnd = plantStart + PLANT_TICKS;
    const tampStart = plantEnd;
    const tampEnd = tampStart + TAMP_TICKS;
    const returnEnd = tampEnd + job.walkTicks;

    let doorOpen = false;
    if (elapsed < exitEnd) {
      const clearTicks = EXIT_DELAY_TICKS +
        job.walkTicks * Math.min(1, DOOR_CLEAR_DISTANCE / Math.max(0.01, job.path.total)) +
        DOOR_CLOSE_BUFFER_TICKS;
      doorOpen = elapsed < clearTicks;
    } else if (elapsed >= tampEnd) {
      doorOpen = returnEnd - elapsed <= DOOR_RETURN_LEAD_TICKS;
    }
    setDoorOpen(hut.id, doorOpen);

    if (elapsed >= digStart) {
      job.soil.visible = true;
      if (!job.soilGrown) {
        const progress = clamp01((elapsed - digStart) / SOIL_GROW_TICKS);
        const scale = 0.35 + 0.65 * easeOutBack(progress);
        job.soil.scale.set(scale, Math.max(0.35, scale), scale);
        if (progress >= 1) {
          job.soilGrown = true;
          job.soil.scale.set(1, 1, 1);
        }
      }
    }

    if (!job.revealed && elapsed >= plantStart + PLANT_TICKS * PLANT_REVEAL_PROGRESS) {
      this.revealJob(job, revealed);
    }
    if (elapsed >= returnEnd) {
      this.revealJob(job, revealed);
      view.job = null;
      view.worker.visible = false;
      setDoorOpen(hut.id, false);
      return;
    }

    let visible = true;
    let walking = false;
    let targetHeading = view.heading;
    if (elapsed < EXIT_DELAY_TICKS) {
      visible = false;
    } else if (elapsed < exitEnd) {
      const progress = clamp01((elapsed - EXIT_DELAY_TICKS) / job.walkTicks);
      samplePath(job.path, job.path.total * progress, this.sample, false);
      targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
      walking = true;
    } else if (elapsed < tampEnd) {
      samplePath(job.path, job.path.total, this.sample, false);
      targetHeading = job.headingToPlant;
    } else {
      const progress = clamp01((elapsed - tampEnd) / job.walkTicks);
      samplePath(job.path, job.path.total * (1 - progress), this.sample, true);
      targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
      walking = true;
    }

    if (!visible) {
      view.worker.visible = false;
      return;
    }
    view.worker.visible = true;
    view.worker.position.set(this.sample.x, this.sample.y + 0.004, this.sample.z);
    const turn = Math.atan2(
      Math.sin(targetHeading - view.heading), Math.cos(targetHeading - view.heading)
    );
    if (!view.initialized || elapsed < EXIT_DELAY_TICKS + 1.5) {
      view.heading = targetHeading;
    } else {
      const maxTurn = dt * 1.4;
      view.heading += Math.max(-maxTurn, Math.min(maxTurn, turn));
    }
    view.worker.rotation.y = view.heading;
    this.blobs.add(
      this.sample.x, this.sample.y, this.sample.z,
      FORESTER_LAYOUT.blobRadius * FORESTER_SCALE
    );

    if (walking) {
      view.phase += dt * WALK_PHASE_PER_TICK;
      this.poseWalk(view);
    } else if (elapsed < digEnd) {
      this.poseDig(view, elapsed - digStart);
    } else if (elapsed < plantEnd) {
      this.posePlant(view, (elapsed - plantStart) / PLANT_TICKS);
    } else {
      this.poseTamp(view, (elapsed - tampStart) / TAMP_TICKS);
    }
    view.initialized = true;
  }

  private resetPose(view: ForesterView): void {
    const L = FORESTER_LAYOUT;
    view.torso.position.set(0, L.hipY, 0);
    view.torso.rotation.set(0, 0, 0);
    view.head.rotation.set(0, 0, 0);
    view.armLeft.rotation.set(0, 0, 0.12);
    view.armRight.rotation.set(0, 0, -0.3);
    view.legLeft.rotation.set(0, 0, 0);
    view.legRight.rotation.set(0, 0, 0);
    view.shovel.position.set(L.shovelX, L.shovelY, L.shovelZ);
    view.shovel.rotation.set(-0.08, 0, 0.26);
  }

  private poseWalk(view: ForesterView): void {
    this.resetPose(view);
    const s = Math.sin(view.phase);
    const L = FORESTER_LAYOUT;
    view.legLeft.rotation.x = s * 0.55;
    view.legRight.rotation.x = -s * 0.55;
    view.torso.position.y = L.hipY + Math.abs(s) * 0.012;
    view.torso.rotation.z = s * 0.075;
    view.torso.rotation.x = 0.05;
    view.head.rotation.z = -s * 0.03;
    view.armLeft.rotation.x = s * 0.5;
    view.armRight.rotation.x = -0.06 - s * 0.1;
    view.armRight.rotation.z = -0.34;
    view.shovel.rotation.x = -0.08 + s * 0.025;
  }

  private poseDig(view: ForesterView, elapsed: number): void {
    this.resetPose(view);
    const L = FORESTER_LAYOUT;
    const beat = Math.sin(elapsed * 1.9);
    view.torso.position.y = L.hipY - 0.008 + Math.max(0, beat) * 0.005;
    view.torso.rotation.x = 0.2 + beat * 0.035;
    view.head.rotation.x = 0.18;
    view.legLeft.rotation.x = -0.1;
    view.legRight.rotation.x = 0.16;
    view.armLeft.rotation.set(-1.12 - beat * 0.24, 0, 0.24);
    view.armRight.rotation.set(-1.0 + beat * 0.28, 0, -0.24);
    view.shovel.position.set(-0.08, 0.08, 0.14);
    view.shovel.rotation.set(1.95 + beat * 0.3, 0, -0.08);
  }

  private posePlant(view: ForesterView, progress: number): void {
    this.resetPose(view);
    const L = FORESTER_LAYOUT;
    const reach = Math.sin(clamp01(progress) * Math.PI);
    view.torso.position.y = L.hipY - 0.012;
    view.torso.rotation.x = 0.34 + reach * 0.07;
    view.head.rotation.x = 0.22;
    view.legLeft.rotation.x = -0.18;
    view.legRight.rotation.x = 0.22;
    view.armRight.rotation.set(-0.18, 0, -0.32);
    view.armLeft.rotation.set(-0.72 - reach * 0.65, 0, 0.34 - reach * 0.18);
    view.shovel.rotation.x = -0.28;
  }

  private poseTamp(view: ForesterView, progress: number): void {
    this.resetPose(view);
    const L = FORESTER_LAYOUT;
    const pat = Math.sin(clamp01(progress) * Math.PI * 3);
    view.torso.position.y = L.hipY - 0.006;
    view.torso.rotation.x = 0.28 + pat * 0.03;
    view.head.rotation.x = 0.18;
    view.legLeft.rotation.x = -0.12;
    view.legRight.rotation.x = 0.16;
    view.armRight.rotation.set(-0.2, 0, -0.32);
    view.armLeft.rotation.set(-1.05 + pat * 0.22, 0, 0.28);
    view.shovel.rotation.x = -0.22;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.pendingByHut.clear();
    this.hiddenTrees.clear();
    this.geometry.dispose();
    this.soilGeometry.dispose();
    this.blobs.dispose();
  }
}
