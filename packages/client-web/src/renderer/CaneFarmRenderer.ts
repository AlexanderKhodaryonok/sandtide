import { CaneFarm, CaneFarmerState } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { WOOD, WOOD_DARK, addBeam, standardMaterial } from "./buildings/BuildingParts";
import {
  CANE_FARMER_LAYOUT, CaneFarmerGeometrySet, createCaneFarmerGeometrySet
} from "./units/CaneFarmerModel";

const FARMER_SCALE = 0.84;
const WALK_PHASE_PER_TICK = 2.1;
const WORK_PHASE_PER_TICK = 1.8;
const IDLE_PHASE_PER_TICK = 0.5;
const FIELD_SEGMENTS = 40;
const FIELD_LIFT = 0.045;
const FIELD_BORDER_GAP = 0.02;
const FIELD_BORDER_WIDTH = 0.14;
const FIELD_FURROW_RADII: readonly [number, number][] = [[0.4, 0.5], [0.85, 0.95], [1.3, 1.4]];
const FIELD_SOIL = standardMaterial(0x5a3a22, 0.98, 0.0);
const FIELD_FURROW = standardMaterial(0x2f1d10, 0.98, 0.0);
const FIELD_BORDER = standardMaterial(0xa86a36, 0.88, 0.02);
const FIELD_CLIP_GAP = 0.045;
const FENCE_POST_COUNT = 12;
const FENCE_OFFSET = 0.2;
const FENCE_POST_HEIGHT = 0.27;
const FENCE_POST_THICKNESS = 0.055;
const FENCE_RAIL_THICKNESS = 0.035;
const FENCE_GATE_HALF = 0.44;

interface FieldCenter {
  readonly x: number;
  readonly z: number;
}

interface FencePost {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly topX: number;
  readonly topY: number;
  readonly topZ: number;
}

/** Distance along a ray from one field centre to the Voronoi border with its neighbours. */
function fieldRadiusLimit(
  fieldX: number, fieldZ: number, ux: number, uz: number,
  neighbors: readonly FieldCenter[]
): number {
  let limit = Infinity;
  for (let i = 0; i < neighbors.length; i++) {
    const dx = neighbors[i].x - fieldX;
    const dz = neighbors[i].z - fieldZ;
    const projection = ux * dx + uz * dz;
    if (projection <= 1e-5) continue;
    const candidate = (dx * dx + dz * dz) / (2 * projection);
    if (candidate < limit) limit = candidate;
  }
  return limit;
}

function terrainRing(
  inner: number, outer: number, lift: number, material: THREE.Material,
  fieldX: number, fieldZ: number, baseY: number,
  heightAt: (wx: number, wz: number) => number,
  neighbors: readonly FieldCenter[]
): THREE.Mesh {
  const geometry = inner <= 0
    ? new THREE.CircleGeometry(outer, FIELD_SEGMENTS)
    : new THREE.RingGeometry(inner, outer, FIELD_SEGMENTS, 1);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const localX = position.getX(i);
    const localZ = position.getZ(i);
    const localRadius = Math.hypot(localX, localZ);
    let clippedX = localX;
    let clippedZ = localZ;
    if (localRadius > 1e-5 && neighbors.length > 0) {
      const ux = localX / localRadius;
      const uz = localZ / localRadius;
      const limit = Math.max(0, fieldRadiusLimit(fieldX, fieldZ, ux, uz, neighbors) - FIELD_CLIP_GAP);
      const excess = Math.max(0, outer - limit);
      if (excess > 0) {
        const newRadius = Math.max(0, localRadius - excess);
        clippedX = ux * newRadius;
        clippedZ = uz * newRadius;
        position.setX(i, clippedX);
        position.setZ(i, clippedZ);
      }
    }
    const h = heightAt(fieldX + clippedX, fieldZ + clippedZ);
    const relative = (Number.isFinite(h) ? h : baseY) - baseY;
    position.setY(i, relative + lift);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(fieldX, baseY, fieldZ);
  mesh.receiveShadow = true;
  return mesh;
}

function fencePointAt(post: FencePost, fraction: number): THREE.Vector3 {
  return new THREE.Vector3(
    post.baseX + (post.topX - post.baseX) * fraction,
    post.baseY + (post.topY - post.baseY) * fraction,
    post.baseZ + (post.topZ - post.baseZ) * fraction
  );
}

function addFieldFence(
  parent: THREE.Object3D, field: CaneFarm["fields"][number],
  baseY: number, neighbors: readonly FieldCenter[],
  heightAt: (wx: number, wz: number) => number, gateX: number, gateZ: number
): void {
  const gateAngle = Math.atan2(gateZ - field.z, gateX - field.x);
  const desiredRadius = field.radius + FENCE_OFFSET;
  const posts: (FencePost | null)[] = [];
  for (let i = 0; i < FENCE_POST_COUNT; i++) {
    const angle = (i / FENCE_POST_COUNT) * Math.PI * 2;
    let gateDelta = angle - gateAngle;
    while (gateDelta > Math.PI) gateDelta -= Math.PI * 2;
    while (gateDelta < -Math.PI) gateDelta += Math.PI * 2;
    if (Math.abs(gateDelta) < FENCE_GATE_HALF) {
      posts.push(null);
      continue;
    }
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const allowed = fieldRadiusLimit(field.x, field.z, ux, uz, neighbors) - FIELD_CLIP_GAP - 0.02;
    const radius = Math.max(0.5, Math.min(desiredRadius, allowed));
    const wx = field.x + ux * radius;
    const wz = field.z + uz * radius;
    const sampled = heightAt(wx, wz);
    const ground = Number.isFinite(sampled) ? sampled : baseY;
    const baseHeight = FENCE_POST_HEIGHT + Math.sin(i * 2.1 + field.x) * 0.045;
    const baseYPost = ground + FIELD_LIFT;
    const leanX = Math.sin(i * 1.7 + field.z) * 0.035;
    const leanZ = Math.cos(i * 1.3 + field.x) * 0.035;
    const post: FencePost = {
      baseX: wx, baseY: baseYPost, baseZ: wz,
      topX: wx + leanX, topY: baseYPost + baseHeight, topZ: wz + leanZ
    };
    posts.push(post);
    addBeam(
      parent,
      new THREE.Vector3(post.baseX, post.baseY, post.baseZ),
      new THREE.Vector3(post.topX, post.topY, post.topZ),
      FENCE_POST_THICKNESS, i % 3 === 0 ? WOOD_DARK : WOOD
    );
  }
  for (let i = 0; i < posts.length; i++) {
    const a = posts[i];
    const b = posts[(i + 1) % posts.length];
    if (a === null || b === null) continue;
    addBeam(parent, fencePointAt(a, 0.5), fencePointAt(b, 0.5), FENCE_RAIL_THICKNESS + 0.006, WOOD);
    addBeam(parent, fencePointAt(a, 0.8), fencePointAt(b, 0.8), FENCE_RAIL_THICKNESS, WOOD_DARK);
  }
}

interface FarmView {
  readonly root: THREE.Group;
  readonly farmer: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Mesh;
  readonly armLeft: THREE.Mesh;
  readonly armRight: THREE.Mesh;
  readonly legLeft: THREE.Mesh;
  readonly legRight: THREE.Mesh;
  readonly bundle: THREE.Mesh;
  readonly fieldGeometries: THREE.BufferGeometry[];
  phase: number;
  lastX: number;
  lastZ: number;
  initialized: boolean;
  heading: number;
}

function mesh(
  geometry: THREE.BufferGeometry, material: THREE.Material
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = false;
  result.receiveShadow = false;
  return result;
}

/** Draws cane farm planters, their carried sheaves and the harvest crate by the door. */
export class CaneFarmRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: CaneFarmerGeometrySet = createCaneFarmerGeometrySet();
  private readonly views = new Map<number, FarmView>();
  private lastTimeTicks: number | null = null;

  public constructor(private readonly scene: THREE.Scene) {
    this.group.name = "cane-farm-workers";
    this.scene.add(this.group);
  }

  public sync(
    farms: readonly CaneFarm[],
    timeTicks: number, tickProgress: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    const dt = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    const active = new Set<number>();
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      active.add(farm.id);
      let view = this.views.get(farm.id);
      if (view === undefined) {
        view = this.createView(farm, heightAt);
        this.views.set(farm.id, view);
        this.group.add(view.root);
      }
      this.updateView(view, farm, dt, tickProgress, heightAt);
    }
    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      this.group.remove(view.root);
      for (let i = 0; i < view.fieldGeometries.length; i++) view.fieldGeometries[i].dispose();
      this.views.delete(id);
    }
  }

  private createView(
    farm: CaneFarm, heightAt: (wx: number, wz: number) => number
  ): FarmView {
    const root = new THREE.Group();
    const fieldGeometries: THREE.BufferGeometry[] = [];
    const fieldCenters: FieldCenter[] = farm.fields.map((field) => ({ x: field.x, z: field.z }));
    const gateX = farm.x + (farm.def.size - 1) * 0.5;
    const gateZ = farm.z + (farm.def.size - 1) * 0.5;
    for (let f = 0; f < farm.fields.length; f++) {
      const field = farm.fields[f];
      const sampled = heightAt(field.x, field.z);
      const baseY = Number.isFinite(sampled) ? sampled : field.y - 0.5;
      const neighbors: FieldCenter[] = [];
      for (let j = 0; j < fieldCenters.length; j++) {
        if (j !== f) neighbors.push(fieldCenters[j]);
      }
      const group = new THREE.Group();
      const soil = terrainRing(
        0, field.radius, FIELD_LIFT, FIELD_SOIL,
        field.x, field.z, baseY, heightAt, neighbors
      );
      group.add(soil);
      fieldGeometries.push(soil.geometry);
      for (let r = 0; r < FIELD_FURROW_RADII.length; r++) {
        const ring = terrainRing(
          FIELD_FURROW_RADII[r][0], FIELD_FURROW_RADII[r][1],
          FIELD_LIFT + 0.008, FIELD_FURROW,
          field.x, field.z, baseY, heightAt, neighbors
        );
        group.add(ring);
        fieldGeometries.push(ring.geometry);
      }
      const border = terrainRing(
        field.radius + FIELD_BORDER_GAP, field.radius + FIELD_BORDER_GAP + FIELD_BORDER_WIDTH,
        FIELD_LIFT + 0.016, FIELD_BORDER,
        field.x, field.z, baseY, heightAt, neighbors
      );
      group.add(border);
      fieldGeometries.push(border.geometry);
      addFieldFence(group, field, baseY, neighbors, heightAt, gateX, gateZ);
      root.add(group);
    }

    const farmer = new THREE.Group();
    farmer.scale.setScalar(FARMER_SCALE);
    farmer.rotation.order = "YXZ";
    root.add(farmer);

    const L = CANE_FARMER_LAYOUT;
    const torso = new THREE.Group();
    torso.position.y = L.hipY;
    farmer.add(torso);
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
    armRight.rotation.z = -0.12;
    torso.add(armRight);
    const bundle = mesh(this.geometry.bundle, this.geometry.material);
    bundle.position.set(0.02, L.bundleY, L.bundleZ);
    bundle.rotation.set(0.2, 0.25, 0.95);
    bundle.visible = false;
    torso.add(bundle);

    const legLeft = mesh(this.geometry.leg, this.geometry.material);
    legLeft.position.set(L.legX, L.hipY, 0);
    farmer.add(legLeft);
    const legRight = mesh(this.geometry.leg, this.geometry.material);
    legRight.position.set(-L.legX, L.hipY, 0);
    farmer.add(legRight);

    return {
      root, farmer, torso, head, armLeft, armRight, legLeft, legRight,
      bundle, fieldGeometries,
      phase: farm.id * 0.7, lastX: 0, lastZ: 0, initialized: false,
      heading: buildingYaw(farm.rotation)
    };
  }

  private updateView(
    view: FarmView, farm: CaneFarm, dt: number, tickProgress: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    const worker = farm.worker;
    const wx = worker.renderX(tickProgress);
    const wz = worker.renderZ(tickProgress);
    const wy = worker.renderY(tickProgress);
    const sampled = heightAt(wx, wz);
    const ground = Number.isFinite(sampled) ? sampled : wy - 0.5;
    if (view.initialized) {
      const dx = wx - view.lastX;
      const dz = wz - view.lastZ;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.0005) {
        view.heading = Math.atan2(dx, dz);
        view.phase += distance * 7;
      }
    }
    view.initialized = true;
    view.lastX = wx;
    view.lastZ = wz;
    const inside = worker.state === CaneFarmerState.Inside;
    view.farmer.visible = !inside;
    if (!inside) {
      view.farmer.position.set(wx, ground, wz);
      view.farmer.rotation.y = view.heading;
      this.animate(view, worker.state, worker.isMoving, worker.carryingCrop, dt);
    }
  }

  private animate(
    view: FarmView, state: CaneFarmerState, isMoving: boolean,
    carryingCrop: boolean, dt: number
  ): void {
    const moving = isMoving && (
      state === CaneFarmerState.MovingToPlant ||
      state === CaneFarmerState.MovingToHarvest ||
      state === CaneFarmerState.ReturningCrop ||
      state === CaneFarmerState.ReturningHome
    );
    const working = state === CaneFarmerState.Planting || state === CaneFarmerState.Harvesting;
    if (moving) {
      view.phase += dt * WALK_PHASE_PER_TICK;
    } else if (working) {
      view.phase += dt * WORK_PHASE_PER_TICK;
    } else {
      view.phase += dt * IDLE_PHASE_PER_TICK;
    }
    const sin = Math.sin(view.phase);
    const L = CANE_FARMER_LAYOUT;
    view.legLeft.rotation.x = moving ? sin * 0.55 : 0;
    view.legRight.rotation.x = moving ? -sin * 0.55 : 0;
    view.torso.position.y = L.hipY + (moving ? Math.abs(sin) * 0.014 :
      working ? Math.sin(view.phase * 2) * 0.007 : Math.sin(view.phase) * 0.004);
    view.torso.rotation.z = moving ? sin * 0.11 : 0;
    view.torso.rotation.x = working ? 0.3 + Math.sin(view.phase * 2) * 0.1 : 0;
    view.head.rotation.x = working ? 0.18 : moving ? -0.04 : 0;

    if (working) {
      view.armLeft.rotation.x = -0.95 + Math.sin(view.phase * 2) * 0.4;
      view.armRight.rotation.x = -0.95 - Math.sin(view.phase * 2) * 0.4;
      view.armLeft.rotation.z = 0.2;
      view.armRight.rotation.z = -0.2;
    } else if (moving) {
      view.armLeft.rotation.x = -sin * 0.55;
      view.armRight.rotation.x = sin * 0.55;
      view.armLeft.rotation.z = 0.12;
      view.armRight.rotation.z = -0.12;
    } else {
      view.armLeft.rotation.x = carryingCrop ? 0.16 : 0;
      view.armRight.rotation.x = carryingCrop ? 0.16 : 0;
      view.armLeft.rotation.z = 0.12;
      view.armRight.rotation.z = -0.12;
    }
    view.bundle.visible = carryingCrop;
    if (carryingCrop) view.bundle.rotation.z = 0.95 + sin * 0.05;
  }

  public dispose(): void {
    for (const view of this.views.values()) {
      for (let i = 0; i < view.fieldGeometries.length; i++) view.fieldGeometries[i].dispose();
    }
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.geometry.dispose();
  }
}
