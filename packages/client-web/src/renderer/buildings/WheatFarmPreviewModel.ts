import { Building } from "@sandtide/core-sim";
import * as THREE from "three";
import {
  createWheatCropGeometry, WHEAT_CLUMPS_PER_CELL, WHEAT_CROP_HEIGHT_SPAN,
  WHEAT_CROP_MIN_HEIGHT
} from "../cropGeometry";
import { buildFarmFieldVisuals, FarmFieldLike } from "../FarmFieldView";
import {
  WheatReaperGeometrySet, WheatReaperRig, createWheatReaperGeometrySet,
  createWheatReaperRig, poseWheatReaper
} from "../units/WheatReaperModel";
import { DoorAnimatedModel } from "./BuildingModel";
import { createScarecrow, findScarecrowSpot, ScarecrowActor } from "./Scarecrow";
import { WHEAT_FARM_ANNEX_DOOR, createWheatFarmModel } from "./WheatFarmModel";

const DECK_TOP = 0.1;
const REAPER_SCALE = 0.88;
const CYCLE_SECONDS = 9;
const EXIT_END = 1.8;
const REAP_END = 4.6;
const HOME_END = 5.8;

const PREVIEW_FIELDS: readonly (FarmFieldLike & { readonly cells: readonly (readonly [number, number])[] })[] = [
  { x: -3.55, y: 0, z: 1.2, radius: 2, cells: circleCells() },
  { x: 3.25, y: 0, z: -1.0, radius: 2, cells: circleCells() },
  { x: -3.55, y: 0, z: -3.35, radius: 2, cells: circleCells() }
];

function circleCells(): readonly (readonly [number, number])[] {
  const cells: (readonly [number, number])[] = [];
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dz * dz <= 4) cells.push([dx, dz]);
    }
  }
  return cells;
}

const DOOR = { x: WHEAT_FARM_ANNEX_DOOR.x, y: DECK_TOP, z: WHEAT_FARM_ANNEX_DOOR.z };
const STEP_OFF = { x: -0.62, y: 0, z: 1.07 };
const WORK = { x: -1.55, y: 0, z: 1.16 };
const WORK_YAW = Math.atan2(PREVIEW_FIELDS[0].x - WORK.x, PREVIEW_FIELDS[0].z - WORK.z);

interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface RouteSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
}

function sampleRoute(points: readonly Point3[], t: number): RouteSample {
  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    lengths.push(len);
    total += len;
  }
  let remaining = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const local = lengths[i] <= 0 ? 1 : Math.min(1, remaining / lengths[i]);
      const a = points[i];
      const b = points[i + 1];
      return {
        x: a.x + (b.x - a.x) * local,
        y: a.y + (b.y - a.y) * local,
        z: a.z + (b.z - a.z) * local,
        dx: b.x - a.x,
        dz: b.z - a.z
      };
    }
    remaining -= lengths[i];
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y, z: last.z, dx: 0, dz: 1 };
}

/** Preview-only farm model: barn, dense sample fields, scarecrow and the scripted reaper loop. */
export class WheatFarmPreviewModel implements DoorAnimatedModel {
  public readonly root = new THREE.Group();
  private readonly building = createWheatFarmModel();
  private readonly geometry: WheatReaperGeometrySet = createWheatReaperGeometrySet();
  private readonly reaper: WheatReaperRig;
  private readonly scarecrow: ScarecrowActor;
  private phase = 0;
  private actorTime = 0;
  private lastTime: number | null = null;
  private lastX = 0;
  private lastZ = 0;
  private initialized = false;
  private heading = 0;

  public constructor() {
    this.root.add(this.building.root);
    const fields = new THREE.Group();
    this.root.add(fields);
    buildFarmFieldVisuals(fields, PREVIEW_FIELDS, 0, 0, () => 0);
    this.addWheatCrops(fields);
    this.scarecrow = createScarecrow();
    const spot = findScarecrowSpot(PREVIEW_FIELDS, 0, 0, () => true);
    if (spot !== null) {
      this.scarecrow.root.position.set(spot.x, 0, spot.z);
      this.scarecrow.root.rotation.y = spot.yaw;
    }
    this.root.add(this.scarecrow.root);
    this.reaper = createWheatReaperRig(this.geometry);
    this.reaper.root.scale.setScalar(REAPER_SCALE);
    this.reaper.root.visible = false;
    this.root.add(this.reaper.root);
  }

  private addWheatCrops(parent: THREE.Group): void {
    const geometry = createWheatCropGeometry();
    const material = new THREE.MeshStandardMaterial({
      color: 0xe3b84c, roughness: 0.86, metalness: 0, flatShading: true
    });
    let total = 0;
    for (const field of PREVIEW_FIELDS) total += field.cells.length * WHEAT_CLUMPS_PER_CELL.length;
    const mesh = new THREE.InstancedMesh(geometry, material, total);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    let index = 0;
    for (let f = 0; f < PREVIEW_FIELDS.length; f++) {
      const field = PREVIEW_FIELDS[f];
      for (let c = 0; c < field.cells.length; c++) {
        const [dx, dz] = field.cells[c];
        for (let k = 0; k < WHEAT_CLUMPS_PER_CELL.length; k++) {
          const clump = WHEAT_CLUMPS_PER_CELL[k];
          const seed = f * 31 + c * 7 + k * 13;
          const jitterX = Math.sin(seed * 12.73) * 0.05;
          const jitterZ = Math.cos(seed * 8.17) * 0.05;
          const growth = 0.72 + ((seed * 17) % 29) / 100;
          const height = (WHEAT_CROP_MIN_HEIGHT + WHEAT_CROP_HEIGHT_SPAN * growth) * clump.height;
          dummy.position.set(
            field.x + dx + clump.dx + jitterX, 0.045, field.z + dz + clump.dz + jitterZ
          );
          dummy.rotation.set(0, (seed * 1.37) % (Math.PI * 2) + clump.yaw, 0);
          dummy.scale.set(clump.scale, height, clump.scale);
          dummy.updateMatrix();
          mesh.setMatrixAt(index++, dummy.matrix);
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    parent.add(mesh);
  }

  public sync(building: Building): void {
    this.building.sync(building);
  }

  public setDoorOpen(open: boolean): void {
    this.building.setDoorOpen(open);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const dt = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    this.building.animate(timeTicks, working);
    this.scarecrow.update(timeTicks);
    this.actorTime = working ? (this.actorTime + dt * 0.1) % CYCLE_SECONDS : 0;
    const t = this.actorTime;
    const outside = working && t < HOME_END;
    this.building.setDoorOpen(outside && t < HOME_END - 0.45);
    this.updateReaper(t, dt, working);
  }

  private updateReaper(t: number, dt: number, working: boolean): void {
    const visible = working && t < HOME_END;
    this.reaper.root.visible = visible;
    if (!visible) return;
    let x = 0;
    let y = 0;
    let z = 0;
    let pose: "idle" | "walk" | "reap" | "carry" | "carryWalk" = "walk";
    let moving = false;
    if (t < EXIT_END) {
      const p = sampleRoute([DOOR, STEP_OFF, WORK], t / EXIT_END);
      x = p.x; y = p.y; z = p.z;
      pose = "walk"; moving = true;
      if (Math.hypot(p.dx, p.dz) > 0.001) this.heading = Math.atan2(p.dx, p.dz);
    } else if (t < REAP_END) {
      x = WORK.x; y = WORK.y; z = WORK.z;
      pose = "reap";
      this.heading = WORK_YAW;
    } else {
      const p = sampleRoute([WORK, STEP_OFF, DOOR], (t - REAP_END) / (HOME_END - REAP_END));
      x = p.x; y = p.y; z = p.z;
      pose = "carryWalk"; moving = true;
      if (Math.hypot(p.dx, p.dz) > 0.001) this.heading = Math.atan2(p.dx, p.dz);
    }
    if (this.initialized && moving) {
      this.phase += Math.hypot(x - this.lastX, z - this.lastZ) * 6.5;
    }
    this.initialized = true;
    this.lastX = x;
    this.lastZ = z;
    if (moving) this.phase += dt * 2.1;
    else if (pose === "reap") this.phase += dt * 1.8;
    else this.phase += dt * 0.5;
    this.reaper.root.position.set(x, y, z);
    this.reaper.root.rotation.y = this.heading;
    poseWheatReaper(this.reaper, this.phase, pose);
  }
}

export function createWheatFarmPreviewModel(): WheatFarmPreviewModel {
  return new WheatFarmPreviewModel();
}
