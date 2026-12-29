import { CaneFarm, CaneFarmerState, ResourceType } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { makeCrate, standardMaterial } from "./buildings/BuildingParts";
import { CanePile } from "./buildings/ResourceProps";
import {
  CANE_FARMER_LAYOUT, CaneFarmerGeometrySet, createCaneFarmerGeometrySet
} from "./units/CaneFarmerModel";

const FARMER_SCALE = 0.84;
const CRATE_SCALE = 0.8;
const PILE_SCALE = 0.5;
const PILE_Y = 0.26;
const CRATE_SIDE_OFFSET = 0.42;
const CRATE_FORWARD_OFFSET = 0.25;
const WALK_PHASE_PER_TICK = 2.1;
const WORK_PHASE_PER_TICK = 1.8;
const IDLE_PHASE_PER_TICK = 0.5;
const FIELD_SEGMENTS = 40;
const FIELD_LIFT = 0.045;
const FIELD_BORDER_GAP = 0.02;
const FIELD_BORDER_WIDTH = 0.14;
const FIELD_FURROW_RADII: readonly [number, number][] = [[0.72, 0.82], [1.26, 1.36]];
const FIELD_SOIL = standardMaterial(0x4a3222, 0.98, 0.0);
const FIELD_FURROW = standardMaterial(0x382517, 0.98, 0.0);
const FIELD_BORDER = standardMaterial(0x8b5a2b, 0.9, 0.02);

function terrainRing(
  inner: number, outer: number, lift: number, material: THREE.Material,
  fieldX: number, fieldZ: number, baseY: number,
  heightAt: (wx: number, wz: number) => number
): THREE.Mesh {
  const geometry = inner <= 0
    ? new THREE.CircleGeometry(outer, FIELD_SEGMENTS)
    : new THREE.RingGeometry(inner, outer, FIELD_SEGMENTS, 1);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const h = heightAt(fieldX + position.getX(i), fieldZ + position.getZ(i));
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
  readonly crate: THREE.Group;
  readonly pile: CanePile;
  readonly outputMax: number;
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
    for (let f = 0; f < farm.fields.length; f++) {
      const field = farm.fields[f];
      const sampled = heightAt(field.x, field.z);
      const baseY = Number.isFinite(sampled) ? sampled : field.y - 0.5;
      const group = new THREE.Group();
      const soil = terrainRing(
        0, field.radius, FIELD_LIFT, FIELD_SOIL,
        field.x, field.z, baseY, heightAt
      );
      group.add(soil);
      fieldGeometries.push(soil.geometry);
      for (let r = 0; r < FIELD_FURROW_RADII.length; r++) {
        const ring = terrainRing(
          FIELD_FURROW_RADII[r][0], FIELD_FURROW_RADII[r][1],
          FIELD_LIFT + 0.008, FIELD_FURROW,
          field.x, field.z, baseY, heightAt
        );
        group.add(ring);
        fieldGeometries.push(ring.geometry);
      }
      const border = terrainRing(
        field.radius + FIELD_BORDER_GAP, field.radius + FIELD_BORDER_GAP + FIELD_BORDER_WIDTH,
        FIELD_LIFT + 0.016, FIELD_BORDER,
        field.x, field.z, baseY, heightAt
      );
      group.add(border);
      fieldGeometries.push(border.geometry);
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

    const crate = new THREE.Group();
    const crateBox = makeCrate();
    crateBox.scale.setScalar(CRATE_SCALE);
    crate.add(crateBox);
    const outputMax = Math.max(1, farm.def.outputBufferMax);
    const pile = new CanePile(outputMax);
    pile.root.position.y = PILE_Y;
    pile.root.scale.setScalar(PILE_SCALE);
    crate.add(pile.root);
    root.add(crate);

    return {
      root, farmer, torso, head, armLeft, armRight, legLeft, legRight,
      bundle, crate, pile, outputMax, fieldGeometries,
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

    const door = farm.getDoorPoint();
    const lantern = farm.getLanternPoint();
    const vx = lantern.x - door.x;
    const vz = lantern.z - door.z;
    const length = Math.hypot(vx, vz) || 1;
    const ux = vx / length;
    const uz = vz / length;
    const crateX = door.x / 10 + ux * CRATE_FORWARD_OFFSET - uz * CRATE_SIDE_OFFSET;
    const crateZ = door.z / 10 + uz * CRATE_FORWARD_OFFSET + ux * CRATE_SIDE_OFFSET;
    const crateGround = heightAt(crateX, crateZ);
    view.crate.position.set(
      crateX, Number.isFinite(crateGround) ? crateGround : farm.y - 0.5, crateZ
    );
    view.crate.rotation.y = buildingYaw(farm.rotation);
    view.pile.setCount(farm.getGoodsCount(ResourceType.SugarCane));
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
