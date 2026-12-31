import { FarmWorkerState, VoxelGrid, WheatFarm } from "@sandtide/core-sim";
import * as THREE from "three";
import { buildingYaw } from "../utils/buildingRotation";
import { WHEAT_FARM_ANNEX_DOOR } from "./buildings/WheatFarmModel";
import { createScarecrow, findScarecrowSpot, ScarecrowActor } from "./buildings/Scarecrow";
import { buildFarmFieldVisuals, disposeFieldGeometries } from "./FarmFieldView";
import {
  WheatReaperGeometrySet, WheatReaperPose, WheatReaperRig,
  createWheatReaperGeometrySet, createWheatReaperRig, poseWheatReaper
} from "./units/WheatReaperModel";

const REAPER_SCALE = 0.88;
const WALK_PHASE_PER_TICK = 2.1;
const WORK_PHASE_PER_TICK = 1.8;
const IDLE_PHASE_PER_TICK = 0.5;
const DOOR_LIFT = 0.1;
const HOME_BLEND_DISTANCE = 0.95;

interface WheatFarmView {
  readonly root: THREE.Group;
  readonly reaper: THREE.Group;
  readonly rig: WheatReaperRig;
  readonly scarecrow: ScarecrowActor;
  readonly fieldGeometries: THREE.BufferGeometry[];
  phase: number;
  lastX: number;
  lastZ: number;
  initialized: boolean;
  heading: number;
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function localToWorld(
  centerX: number, centerZ: number, cos: number, sin: number, x: number, z: number
): { x: number; z: number } {
  return { x: centerX + x * cos + z * sin, z: centerZ - x * sin + z * cos };
}

function groundAt(
  heightAt: (wx: number, wz: number) => number, x: number, z: number, fallback: number
): number {
  const sampled = heightAt(x, z);
  return Number.isFinite(sampled) ? sampled : fallback;
}

/** Draws wheat reapers, their annex doorway and the scarecrow between two fields. */
export class WheatFarmRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: WheatReaperGeometrySet = createWheatReaperGeometrySet();
  private readonly views = new Map<number, WheatFarmView>();
  private lastTimeTicks: number | null = null;

  public constructor(private readonly scene: THREE.Scene) {
    this.group.name = "wheat-farm-workers";
    this.scene.add(this.group);
  }

  public sync(
    farms: readonly WheatFarm[],
    grid: VoxelGrid,
    timeTicks: number, tickProgress: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void
  ): void {
    const dt = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    const active = new Set<number>();
    for (let i = 0; i < farms.length; i++) {
      const farm = farms[i];
      active.add(farm.id);
      let view = this.views.get(farm.id);
      if (view === undefined) {
        view = this.createView(farm, grid, heightAt);
        this.views.set(farm.id, view);
        this.group.add(view.root);
      }
      this.updateView(view, farm, dt, tickProgress, heightAt, setDoorOpen);
      view.scarecrow.update(timeTicks);
    }
    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      this.group.remove(view.root);
      disposeFieldGeometries(view.fieldGeometries);
      this.views.delete(id);
    }
  }

  private createView(
    farm: WheatFarm, grid: VoxelGrid, heightAt: (wx: number, wz: number) => number
  ): WheatFarmView {
    const root = new THREE.Group();
    const centerX = farm.x + (farm.def.size - 1) * 0.5;
    const centerZ = farm.z + (farm.def.size - 1) * 0.5;
    const fieldGeometries = buildFarmFieldVisuals(
      root, farm.fields, centerX, centerZ, heightAt
    );
    const reaperRig = createWheatReaperRig(this.geometry);
    reaperRig.root.scale.setScalar(REAPER_SCALE);
    root.add(reaperRig.root);

    const scarecrow = createScarecrow();
    const spot = findScarecrowSpot(
      farm.fields, centerX, centerZ,
      (x, z) => {
        const cx = Math.round(x);
        const cz = Math.round(z);
        if (!grid.isInBounds(cx, farm.y, cz)) return false;
        if (grid.fieldMask[grid.getIndex(cx, farm.y, cz)] !== 0) return false;
        if (Math.hypot(x - farm.home.x, z - farm.home.z) < 1.1) return false;
        return Number.isFinite(heightAt(x, z));
      }
    );
    scarecrow.root.visible = spot !== null;
    if (spot !== null) {
      scarecrow.root.position.set(spot.x, groundAt(heightAt, spot.x, spot.z, farm.y - 0.5), spot.z);
      scarecrow.root.rotation.y = spot.yaw;
    }
    root.add(scarecrow.root);

    return {
      root, reaper: reaperRig.root, rig: reaperRig, scarecrow, fieldGeometries,
      phase: farm.id * 0.7, lastX: 0, lastZ: 0, initialized: false,
      heading: buildingYaw(farm.rotation)
    };
  }

  private updateView(
    view: WheatFarmView, farm: WheatFarm, dt: number, tickProgress: number,
    heightAt: (wx: number, wz: number) => number,
    setDoorOpen: (buildingId: number, open: boolean) => void
  ): void {
    const worker = farm.worker;
    const inside = worker.state === FarmWorkerState.Inside;
    setDoorOpen(farm.id, !inside);
    view.reaper.visible = !inside;
    if (inside) return;

    const yaw = buildingYaw(farm.rotation);
    const centerX = farm.x + (farm.def.size - 1) * 0.5;
    const centerZ = farm.z + (farm.def.size - 1) * 0.5;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const anchor = localToWorld(
      centerX, centerZ, cos, sin, WHEAT_FARM_ANNEX_DOOR.x, WHEAT_FARM_ANNEX_DOOR.z
    );
    const rawX = worker.renderX(tickProgress);
    const rawZ = worker.renderZ(tickProgress);
    const rawY = worker.renderY(tickProgress);
    const homeDistance = Math.hypot(rawX - farm.home.x, rawZ - farm.home.z);
    const homeWeight = smooth(clamp01(1 - homeDistance / HOME_BLEND_DISTANCE));
    const wx = rawX + (anchor.x - farm.home.x) * homeWeight;
    const wz = rawZ + (anchor.z - farm.home.z) * homeWeight;
    const ground = groundAt(heightAt, wx, wz, rawY - 0.5) + DOOR_LIFT * homeWeight;

    if (view.initialized) {
      const dx = wx - view.lastX;
      const dz = wz - view.lastZ;
      const distance = Math.hypot(dx, dz);
      if (distance > 0.0005) {
        view.heading = Math.atan2(dx, dz);
        view.phase += distance * 6.5;
      }
    }
    view.initialized = true;
    view.lastX = wx;
    view.lastZ = wz;
    view.reaper.position.set(wx, ground, wz);
    view.reaper.rotation.y = view.heading;

    const state = worker.state;
    const reaping = state === FarmWorkerState.Harvesting || state === FarmWorkerState.Planting;
    const moving = worker.isMoving && (
      state === FarmWorkerState.MovingToPlant ||
      state === FarmWorkerState.MovingToHarvest ||
      state === FarmWorkerState.ReturningCrop ||
      state === FarmWorkerState.ReturningHome
    );
    let pose: WheatReaperPose = "idle";
    if (reaping) pose = "reap";
    else if (moving) pose = worker.carryingCrop ? "carryWalk" : "walk";
    else if (worker.carryingCrop) pose = "carry";
    if (pose === "walk" || pose === "carryWalk") {
      view.phase += dt * WALK_PHASE_PER_TICK;
    } else if (pose === "reap") {
      view.phase += dt * WORK_PHASE_PER_TICK;
    } else {
      view.phase += dt * IDLE_PHASE_PER_TICK;
    }
    poseWheatReaper(view.rig, view.phase, pose);
  }

  public dispose(): void {
    for (const view of this.views.values()) disposeFieldGeometries(view.fieldGeometries);
    this.scene.remove(this.group);
    this.group.clear();
    this.views.clear();
    this.geometry.dispose();
  }
}
