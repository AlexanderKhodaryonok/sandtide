import {
  FORESTRY, PropType, WoodcutterHut, distanceSqToFootprint
} from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { clamp01 } from "../utils/math";
import {
  BuiltPath, PathNode, PathSample, groundAt, localToWorldX, localToWorldZ,
  makeWorkerMesh, samplePath, worldToLocalX, worldToLocalZ
} from "../utils/workerMotion";
import { BlobShadowBatch } from "./BlobShadows";
import { LOG_END, WOOD, WOOD_PALE } from "./buildings/BuildingParts";
import {
  WOODCUTTER_HUT_DECK_TOP, WOODCUTTER_HUT_DOOR
} from "./buildings/WoodcutterHutModel";
import { propCellKey, propJitterX, propJitterZ } from "./propPlacement";
import {
  WOODCUTTER_LAYOUT, WoodcutterGeometrySet, createWoodcutterGeometrySet
} from "./units/WoodcutterModel";

const WOODCUTTER_SCALE = 0.82;
const WALK_PHASE_PER_TICK = 1.15;
const WALK_CELLS_PER_TICK = 0.34;
const MIN_WALK_TICKS = 7;
const MAX_WALK_TICKS = 40;
const EXIT_DELAY_TICKS = 4;
const CHOP_TICKS = 16;
const CHOP_SWINGS = 4;
const CHIP_COUNT = 5;
const DOOR_CLEAR_DISTANCE = 0.32;
const DOOR_CLOSE_BUFFER_TICKS = 2;
const DOOR_RETURN_LEAD_TICKS = 5;
const STAND_BACK_MIN = 0.28;
const STAND_BACK_MAX = 0.44;
const ROUTE_STEP = 0.6;
const HUT_CLEAR_X = 0.92;
const HUT_CLEAR_Z = 0.85;
const FRONT_CLEAR_Z = 1.0;

interface LocalNode {
  readonly x: number;
  readonly z: number;
  readonly deck: boolean;
}

const DECK_ROUTE: readonly LocalNode[] = [
  { x: WOODCUTTER_HUT_DOOR.x, z: WOODCUTTER_HUT_DOOR.z, deck: true },
  { x: WOODCUTTER_HUT_DOOR.x, z: 0.34, deck: true },
  { x: WOODCUTTER_HUT_DOOR.x - 0.16, z: 0.74, deck: true },
  { x: WOODCUTTER_HUT_DOOR.x - 0.26, z: 0.99, deck: false }
];

export interface RemovedTreeEvent {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly type: PropType;
  readonly growth: number;
}

export interface HeldTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly type: PropType;
  readonly growth: number;
}

interface WoodcutterJob {
  readonly tree: RemovedTreeEvent;
  readonly key: string;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly standX: number;
  readonly standZ: number;
  readonly headingToTree: number;
  readonly path: BuiltPath;
  readonly walkTicks: number;
  elapsed: number;
  chopped: boolean;
}

interface WoodcutterView {
  readonly root: THREE.Group;
  readonly worker: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Mesh;
  readonly armLeft: THREE.Mesh;
  readonly armRight: THREE.Mesh;
  readonly legLeft: THREE.Mesh;
  readonly legRight: THREE.Mesh;
  readonly axe: THREE.Mesh;
  readonly chips: readonly THREE.Mesh[];
  readonly queue: RemovedTreeEvent[];
  job: WoodcutterJob | null;
  phase: number;
  heading: number;
  initialized: boolean;
}

function buildJobPath(
  hut: WoodcutterHut, centerX: number, centerZ: number, yaw: number, floorY: number,
  targetX: number, targetZ: number,
  heightAt: (wx: number, wz: number) => number
): { path: BuiltPath; standX: number; standZ: number } {
  const nodes: PathNode[] = [];
  let distance = 0;
  let previousX = 0;
  let previousZ = 0;
  const fallbackY = hut.y - 0.5;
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
    push(x, node.deck ? floorY + WOODCUTTER_HUT_DECK_TOP : groundAt(heightAt, fallbackY, x, z), z);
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
      push(wx, groundAt(heightAt, fallbackY, wx, wz), wz);
    }
  }

  return {
    path: { nodes, total: distance },
    standX: localToWorldX(centerX, yaw, standLx, standLz),
    standZ: localToWorldZ(centerZ, yaw, standLx, standLz)
  };
}

/**
 * Animates woodcutters leaving their huts, walking to felled trees and chopping
 * them, while holding those removed tree cells visible until the final axe blow.
 */
export class WoodcutterHutRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: WoodcutterGeometrySet = createWoodcutterGeometrySet();
  private readonly chipGeometry = new THREE.BoxGeometry(0.05, 0.02, 0.034);
  private readonly chipMaterials: readonly THREE.Material[] = [WOOD_PALE, WOOD, LOG_END];
  private readonly views = new Map<number, WoodcutterView>();
  private readonly pendingByHut = new Map<number, RemovedTreeEvent[]>();
  private readonly heldTrees = new Map<string, HeldTree>();
  private readonly blobs: BlobShadowBatch;
  private readonly sample: PathSample = { x: 0, y: 0, z: 0, dirX: 0, dirZ: 0 };
  private blobCapacity = 4;
  private lastTimeTicks: number | null = null;

  public constructor(private readonly scene: THREE.Scene) {
    this.group.name = "woodcutter-workers";
    this.scene.add(this.group);
    this.blobs = new BlobShadowBatch(scene, this.blobCapacity);
  }

  /** Matches removed trees to the nearest working woodcutter hut and holds them for the chop. */
  public queueRemovedTrees(
    events: readonly RemovedTreeEvent[], huts: readonly WoodcutterHut[]
  ): void {
    for (let e = 0; e < events.length; e++) {
      const event = events[e];
      if (event.growth < FORESTRY.matureGrowth) continue;
      if (event.type !== PropType.ForestTree && event.type !== PropType.PalmTree) continue;
      const key = propCellKey(event.x, event.y, event.z);
      if (this.heldTrees.has(key)) continue;
      let bestHut: WoodcutterHut | null = null;
      let bestDistance = Infinity;
      for (let h = 0; h < huts.length; h++) {
        const hut = huts[h];
        const radius = hut.def.workRadius;
        if (!hut.isWorking || radius <= 0) continue;
        const distSq = distanceSqToFootprint(event.x, event.z, hut.x, hut.z, hut.def.size);
        if (distSq > radius * radius || distSq >= bestDistance) continue;
        bestDistance = distSq;
        bestHut = hut;
      }
      if (bestHut === null) continue;
      this.heldTrees.set(key, {
        x: event.x, y: event.y, z: event.z, type: event.type, growth: event.growth
      });
      let queue = this.pendingByHut.get(bestHut.id);
      if (queue === undefined) {
        queue = [];
        this.pendingByHut.set(bestHut.id, queue);
      }
      queue.push(event);
    }
  }

  /** Lets PropRenderer keep drawing held trees until their chop animation finishes. */
  public forEachHeldTree(visit: (tree: HeldTree) => void): void {
    for (const tree of this.heldTrees.values()) visit(tree);
  }

  public sync(
    huts: readonly WoodcutterHut[],
    timeTicks: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void
  ): RemovedTreeEvent[] {
    const dt = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    if (huts.length > this.blobCapacity) {
      this.blobCapacity = Math.max(huts.length, this.blobCapacity * 2);
      this.blobs.growTo(this.blobCapacity);
    }
    this.blobs.begin();
    const active = new Set<number>();
    const released: RemovedTreeEvent[] = [];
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
      this.updateView(view, hut, dt, heightAt, setDoorOpen, released);
    }
    this.blobs.commit();

    for (const [id, queue] of this.pendingByHut) {
      if (active.has(id)) continue;
      for (let i = 0; i < queue.length; i++) this.releaseHeld(queue[i], released);
      this.pendingByHut.delete(id);
    }
    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      if (view.job !== null && !view.job.chopped) this.releaseHeld(view.job.tree, released);
      for (let i = 0; i < view.queue.length; i++) this.releaseHeld(view.queue[i], released);
      this.group.remove(view.root);
      this.views.delete(id);
    }
    return released;
  }

  private createView(): WoodcutterView {
    const root = new THREE.Group();
    const worker = new THREE.Group();
    worker.scale.setScalar(WOODCUTTER_SCALE);
    worker.rotation.order = "YXZ";
    worker.visible = false;
    root.add(worker);

    const L = WOODCUTTER_LAYOUT;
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
    const axe = makeWorkerMesh(this.geometry.axe, this.geometry.material);
    axe.position.set(0, L.handY, 0.015);
    axe.rotation.x = 1.1;
    armRight.add(axe);

    const legLeft = makeWorkerMesh(this.geometry.leg, this.geometry.material);
    legLeft.position.set(L.legX, L.hipY, 0);
    worker.add(legLeft);
    const legRight = makeWorkerMesh(this.geometry.leg, this.geometry.material);
    legRight.position.set(-L.legX, L.hipY, 0);
    worker.add(legRight);

    const chips: THREE.Mesh[] = [];
    for (let i = 0; i < CHIP_COUNT; i++) {
      const chip = makeWorkerMesh(this.chipGeometry, this.chipMaterials[i % 3]);
      chip.visible = false;
      root.add(chip);
      chips.push(chip);
    }

    return {
      root, worker, torso, head, armLeft, armRight, legLeft, legRight, axe, chips,
      queue: [], job: null, phase: 0, heading: 0, initialized: false
    };
  }

  private beginJob(
    view: WoodcutterView, hut: WoodcutterHut, event: RemovedTreeEvent,
    heightAt: (wx: number, wz: number) => number
  ): WoodcutterJob {
    const offset = (hut.def.size - 1) * 0.5;
    const centerX = hut.x + offset;
    const centerZ = hut.z + offset;
    const yaw = buildingYaw(hut.rotation);
    const floorY = hut.y - 0.5;
    const targetX = event.x + propJitterX(event.x, event.z);
    const targetZ = event.z + propJitterZ(event.x, event.z);
    const targetY = groundAt(heightAt, floorY, targetX, targetZ);
    const built = buildJobPath(
      hut, centerX, centerZ, yaw, floorY, targetX, targetZ, heightAt
    );
    const walkTicks = Math.min(
      MAX_WALK_TICKS, Math.max(MIN_WALK_TICKS, Math.round(built.path.total / WALK_CELLS_PER_TICK))
    );
    return {
      tree: event,
      key: propCellKey(event.x, event.y, event.z),
      targetX, targetY, targetZ,
      standX: built.standX,
      standZ: built.standZ,
      headingToTree: Math.atan2(targetX - built.standX, targetZ - built.standZ),
      path: built.path,
      walkTicks,
      elapsed: 0,
      chopped: false
    };
  }

  private releaseHeld(tree: RemovedTreeEvent, released: RemovedTreeEvent[]): void {
    const key = propCellKey(tree.x, tree.y, tree.z);
    if (!this.heldTrees.delete(key)) return;
    released.push(tree);
  }

  private updateView(
    view: WoodcutterView, hut: WoodcutterHut, dt: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void,
    released: RemovedTreeEvent[]
  ): void {
    if (view.job === null && view.queue.length > 0) {
      const event = view.queue.shift() as RemovedTreeEvent;
      view.job = this.beginJob(view, hut, event, heightAt);
    }
    const job = view.job;
    if (job === null) {
      view.worker.visible = false;
      for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
      setDoorOpen(hut.id, false);
      return;
    }

    job.elapsed += dt;
    const elapsed = job.elapsed;
    const exitStart = EXIT_DELAY_TICKS;
    const exitEnd = exitStart + job.walkTicks;
    const chopEnd = exitEnd + CHOP_TICKS;
    const returnEnd = chopEnd + job.walkTicks;

    if (!job.chopped && elapsed >= chopEnd) {
      job.chopped = true;
      this.releaseHeld(job.tree, released);
    }

    let doorOpen = false;
    if (elapsed < exitEnd) {
      const clearTicks = EXIT_DELAY_TICKS +
        job.walkTicks * Math.min(1, DOOR_CLEAR_DISTANCE / Math.max(0.01, job.path.total)) +
        DOOR_CLOSE_BUFFER_TICKS;
      doorOpen = elapsed < clearTicks;
    } else if (elapsed >= chopEnd) {
      doorOpen = returnEnd - elapsed <= DOOR_RETURN_LEAD_TICKS;
    }
    setDoorOpen(hut.id, doorOpen);

    if (elapsed >= returnEnd) {
      if (!job.chopped) this.releaseHeld(job.tree, released);
      view.job = null;
      view.worker.visible = false;
      for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
      setDoorOpen(hut.id, false);
      return;
    }

    let visible = true;
    let walking = false;
    let chopping = false;
    let targetHeading = view.heading;
    if (elapsed < exitStart) {
      visible = false;
    } else if (elapsed < exitEnd) {
      const progress = clamp01((elapsed - exitStart) / job.walkTicks);
      samplePath(job.path, job.path.total * progress, this.sample, false);
      targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
      walking = true;
    } else if (elapsed < chopEnd) {
      samplePath(job.path, job.path.total, this.sample, false);
      targetHeading = job.headingToTree;
      chopping = true;
    } else {
      const progress = clamp01((elapsed - chopEnd) / job.walkTicks);
      samplePath(job.path, job.path.total * (1 - progress), this.sample, true);
      targetHeading = Math.atan2(this.sample.dirX, this.sample.dirZ);
      walking = true;
    }

    if (!visible) {
      view.worker.visible = false;
      for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
      return;
    }
    view.worker.visible = true;
    view.worker.position.set(this.sample.x, this.sample.y + 0.004, this.sample.z);
    const turn = Math.atan2(
      Math.sin(targetHeading - view.heading), Math.cos(targetHeading - view.heading)
    );
    if (!view.initialized || elapsed < exitStart + 1.5) {
      view.heading = targetHeading;
    } else {
      const maxTurn = dt * 1.6;
      view.heading += Math.max(-maxTurn, Math.min(maxTurn, turn));
    }
    view.worker.rotation.y = view.heading;
    this.blobs.add(
      this.sample.x, this.sample.y, this.sample.z,
      WOODCUTTER_LAYOUT.blobRadius * WOODCUTTER_SCALE
    );

    if (chopping) {
      view.phase += dt * 1.4;
      this.poseChop(view, (elapsed - exitEnd) / CHOP_TICKS);
      this.animateChips(view, job, elapsed - exitEnd);
    } else {
      for (let i = 0; i < view.chips.length; i++) view.chips[i].visible = false;
      if (walking) {
        view.phase += dt * WALK_PHASE_PER_TICK;
        this.poseWalk(view);
      }
    }
    view.initialized = true;
  }

  private animateChips(view: WoodcutterView, job: WoodcutterJob, chopElapsed: number): void {
    const progress = clamp01(chopElapsed / CHOP_TICKS);
    for (let i = 0; i < view.chips.length; i++) {
      const chip = view.chips[i];
      chip.visible = true;
      const t = (progress * 2.4 + i / view.chips.length) % 1;
      const angle = i * 2.1 + progress * 3;
      const radius = 0.06 + t * 0.24;
      chip.position.set(
        job.targetX + Math.cos(angle) * radius,
        job.targetY + 0.28 + Math.sin(t * Math.PI) * 0.2 - t * 0.16,
        job.targetZ + Math.sin(angle) * radius
      );
      chip.rotation.set(i + t * 5, i * 1.4 + t * 7, t * 4);
      chip.scale.setScalar(Math.min(1, t * 8, (1 - t) * 8) * (0.8 + (i % 2) * 0.25));
    }
  }

  private resetPose(view: WoodcutterView): void {
    const L = WOODCUTTER_LAYOUT;
    view.torso.position.set(0, L.hipY, 0);
    view.torso.rotation.set(0, 0, 0);
    view.head.rotation.set(0, 0, 0);
    view.armLeft.rotation.set(0, 0, 0.12);
    view.armRight.rotation.set(0, 0, -0.12);
    view.legLeft.rotation.set(0, 0, 0);
    view.legRight.rotation.set(0, 0, 0);
    view.axe.rotation.set(1.1, 0, 0);
  }

  private poseWalk(view: WoodcutterView): void {
    this.resetPose(view);
    const s = Math.sin(view.phase);
    const L = WOODCUTTER_LAYOUT;
    view.legLeft.rotation.x = s * 0.55;
    view.legRight.rotation.x = -s * 0.55;
    view.torso.position.y = L.hipY + Math.abs(s) * 0.012;
    view.torso.rotation.z = s * 0.075;
    view.torso.rotation.x = 0.05;
    view.head.rotation.z = -s * 0.03;
    view.armLeft.rotation.x = s * 0.48;
    view.armRight.rotation.x = -0.12 - s * 0.2;
    view.armRight.rotation.z = -0.2;
    view.axe.rotation.x = 1.02 + s * 0.08;
  }

  private poseChop(view: WoodcutterView, progress: number): void {
    this.resetPose(view);
    const L = WOODCUTTER_LAYOUT;
    const phase = progress * Math.PI * 2 * CHOP_SWINGS;
    const swing = Math.sin(phase);
    const lift = Math.max(0, Math.cos(phase));
    view.torso.position.y = L.hipY - 0.008 + Math.max(0, swing) * 0.006;
    view.torso.rotation.x = 0.16 + lift * 0.2 - Math.max(0, -swing) * 0.08;
    view.head.rotation.x = 0.12;
    view.legLeft.rotation.x = -0.14;
    view.legRight.rotation.x = 0.2;
    view.armLeft.rotation.set(-0.72 - lift * 0.6, 0, 0.32);
    view.armRight.rotation.set(-0.5 - lift * 1.0 + Math.max(0, -swing) * 0.35, 0, -0.24);
    view.axe.rotation.x = 0.8 + lift * 0.55 - Math.max(0, -swing) * 0.35;
  }

  public dispose(): void {
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.pendingByHut.clear();
    this.heldTrees.clear();
    this.geometry.dispose();
    this.chipGeometry.dispose();
    this.blobs.dispose();
  }
}
