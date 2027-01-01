import { CaneFarm, FarmWorkerState } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import {
  buildFarmFieldVisuals, disposeFieldGeometries
} from "./FarmFieldView";
import {
  CANE_FARMER_LAYOUT, CaneFarmerGeometrySet, createCaneFarmerGeometrySet
} from "./units/CaneFarmerModel";

const FARMER_SCALE = 0.84;
const WALK_PHASE_PER_TICK = 2.1;
const WORK_PHASE_PER_TICK = 1.8;
const IDLE_PHASE_PER_TICK = 0.5;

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

/** Draws cane farm planters with the shared circular fields and their carried sheaves. */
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
      disposeFieldGeometries(view.fieldGeometries);
      this.views.delete(id);
    }
  }

  private createView(
    farm: CaneFarm, heightAt: (wx: number, wz: number) => number
  ): FarmView {
    const root = new THREE.Group();
    const fieldGeometries = buildFarmFieldVisuals(
      root, farm.fields, farm.x + (farm.def.size - 1) * 0.5, farm.z + (farm.def.size - 1) * 0.5,
      heightAt
    );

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
    const inside = worker.state === FarmWorkerState.Inside;
    view.farmer.visible = !inside;
    if (!inside) {
      view.farmer.position.set(wx, ground, wz);
      view.farmer.rotation.y = view.heading;
      this.animate(view, worker.state, worker.isMoving, worker.carryingCrop, dt);
    }
  }

  private animate(
    view: FarmView, state: FarmWorkerState, isMoving: boolean,
    carryingCrop: boolean, dt: number
  ): void {
    const moving = isMoving && (
      state === FarmWorkerState.MovingToPlant ||
      state === FarmWorkerState.MovingToHarvest ||
      state === FarmWorkerState.ReturningCrop ||
      state === FarmWorkerState.ReturningHome
    );
    const working = state === FarmWorkerState.Planting || state === FarmWorkerState.Harvesting;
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
    for (const view of this.views.values()) disposeFieldGeometries(view.fieldGeometries);
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.geometry.dispose();
  }
}
