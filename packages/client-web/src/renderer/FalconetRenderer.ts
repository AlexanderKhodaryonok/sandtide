import {
  Building,
  BuildingType,
  EnemySquad,
  PendingShot,
  COMBAT_CONFIG,
  distanceSq
} from "@sandtide/core-sim";
import * as THREE from "three";
import { shortestAngleDelta, wrapAngle } from "../utils/angles";
import { buildingYaw } from "../utils/buildingRotation";
import { createFalconetTowerModel, FalconetTowerModel } from "./buildings/FalconetTowerModel";
import { FalconetShotEffects, SHOT_IMPACT_LIFT } from "./FalconetShotEffects";
import { posePirateCannoneer } from "./units/PirateCannoneerModel";

const SECONDS_PER_TICK = 0.1;
const TURN_RATE = 9; // yaw smoothing rate, 1/s
const RECOIL_SECONDS = 0.62;
const RECOIL_DISTANCE = 0.22;
const RECOIL_HOP = 0.11;
const RECOIL_PITCH = 0.07;
const CANNONEER_KICK_BACK = 0.09;
const CANNONEER_KICK_HOP = 0.055;

interface FalconetView {
  readonly root: THREE.Group;
  readonly model: FalconetTowerModel;
  readonly centerX: number;
  readonly centerZ: number;
  recoilStartTicks: number | null;
}

/**
 * Draws the island's falconet towers. The static crooked tower keeps its shadow-map
 * entry; the turret pivot on the round deck turns smoothly towards the nearest enemy
 * (or the locked target of a shot in flight), recoils when it fires, and reveals the
 * ammo pyramid balls from the building's real cannonball buffer.
 */
export class FalconetRenderer {
  private readonly group = new THREE.Group();
  private readonly views = new Map<number, FalconetView>();
  private readonly effects: FalconetShotEffects;
  private lastTimeTicks: number | null = null;
  private readonly tmpMuzzle = new THREE.Vector3();
  private readonly tmpDirection = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(scene: THREE.Scene, private readonly heightAt: (wx: number, wz: number) => number) {
    scene.add(this.group);
    this.effects = new FalconetShotEffects(scene);
  }

  /** Returns true when a tower was added or removed and the cached shadow map needs an update. */
  public sync(
    buildings: readonly Building[],
    enemies: readonly EnemySquad[],
    pendingShots: readonly PendingShot[],
    events: readonly { type: string; turretId?: number; targetX?: number; targetZ?: number }[],
    timeTicks: number
  ): boolean {
    let structureChanged = false;

    const firedByTurret = new Map<number, { targetX: number; targetZ: number }>();
    const impacts: { turretId: number; targetX: number; targetZ: number }[] = [];
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type === "FALCONET_FIRED" && event.turretId !== undefined && event.targetX !== undefined && event.targetZ !== undefined) {
        firedByTurret.set(event.turretId, { targetX: event.targetX, targetZ: event.targetZ });
      } else if (event.type === "CANNON_IMPACT" && event.turretId !== undefined && event.targetX !== undefined && event.targetZ !== undefined) {
        impacts.push({ turretId: event.turretId, targetX: event.targetX, targetZ: event.targetZ });
      }
    }
    const pendingByTurret = new Map<number, PendingShot>();
    for (let i = 0; i < pendingShots.length; i++) {
      pendingByTurret.set(pendingShots[i].turretId, pendingShots[i]);
    }

    const dtTicks = this.lastTimeTicks === null ? 0 : Math.max(0, timeTicks - this.lastTimeTicks);
    this.lastTimeTicks = timeTicks;
    const dt = Math.min(dtTicks * SECONDS_PER_TICK, 0.25);
    const timeSec = timeTicks * SECONDS_PER_TICK;

    const active = new Set<number>();
    for (let i = 0; i < buildings.length; i++) {
      const building = buildings[i];
      if (building.type !== BuildingType.FalconetTurret) continue;
      active.add(building.id);

      let view = this.views.get(building.id);
      if (view === undefined) {
        view = this.add(building);
        this.views.set(building.id, view);
        structureChanged = true;
      }

      this.syncAmmo(view, building);
      this.syncAim(view, building, enemies, pendingByTurret.get(building.id), dt);
      const fired = firedByTurret.get(building.id);
      if (fired !== undefined) view.recoilStartTicks = timeTicks;
      this.syncRecoil(view, timeSec);
      if (fired !== undefined) {
        view.root.updateMatrixWorld(true);
        view.model.muzzle.getWorldPosition(this.tmpMuzzle);
        view.model.muzzle.getWorldQuaternion(this.tmpQuat);
        this.tmpDirection.set(0, 1, 0).applyQuaternion(this.tmpQuat).normalize();
        this.tmpTarget.set(
          fired.targetX, this.heightAt(fired.targetX, fired.targetZ) + SHOT_IMPACT_LIFT, fired.targetZ
        );
        this.effects.fire(building.id, this.tmpMuzzle, this.tmpDirection, this.tmpTarget);
      }
    }

    for (let i = 0; i < impacts.length; i++) {
      const impact = impacts[i];
      this.tmpTarget.set(
        impact.targetX, this.heightAt(impact.targetX, impact.targetZ) + SHOT_IMPACT_LIFT, impact.targetZ
      );
      this.effects.impact(impact.turretId, this.tmpTarget);
    }
    this.effects.update(dt);

    for (const [id, view] of this.views) {
      if (active.has(id)) continue;
      this.group.remove(view.root);
      this.views.delete(id);
      structureChanged = true;
    }
    return structureChanged;
  }

  private add(building: Building): FalconetView {
    const root = new THREE.Group();
    const size = building.def.size;
    // Terrain cells are centred on integer grid coordinates.
    const cx = building.x + (size - 1) * 0.5;
    const cz = building.z + (size - 1) * 0.5;
    root.position.set(cx, this.heightAt(cx, cz) + 0.025, cz);
    root.rotation.y = buildingYaw(building.rotation);
    const model = createFalconetTowerModel(building.def.inputBufferMax);
    root.add(model.root);
    this.group.add(root);
    return {
      root,
      model,
      centerX: root.position.x,
      centerZ: root.position.z,
      recoilStartTicks: null
    };
  }

  private syncAmmo(view: FalconetView, building: Building): void {
    const max = view.model.ballSlots.length;
    const charge = Math.min(
      max, Math.max(0, Math.round(building.getInputFill() * building.def.inputBufferMax))
    );
    for (let i = 0; i < max; i++) view.model.ballSlots[i].visible = i < charge;
  }

  private syncAim(
    view: FalconetView,
    building: Building,
    enemies: readonly EnemySquad[],
    pending: PendingShot | undefined,
    dt: number
  ): void {
    let targetX: number | null = null;
    let targetZ = 0;
    if (pending !== undefined) {
      targetX = pending.targetX;
      targetZ = pending.targetZ;
    } else {
      const enemy = this.findNearestEnemy(building, enemies);
      if (enemy !== null) {
        targetX = enemy.x;
        targetZ = enemy.z;
      }
    }
    if (targetX === null) return;

    const desired = Math.atan2(targetX - view.centerX, targetZ - view.centerZ) -
      view.root.rotation.y;
    const pivot = view.model.turretPivot;
    if (dt <= 0) return;
    const delta = shortestAngleDelta(pivot.rotation.y, desired);
    const factor = 1 - Math.exp(-TURN_RATE * dt);
    pivot.rotation.y = wrapAngle(pivot.rotation.y + delta * factor);
  }

  /** Nearest living enemy in range, matching ArtillerySystem's target choice. */
  private findNearestEnemy(
    building: Building, enemies: readonly EnemySquad[]
  ): EnemySquad | null {
    const range = COMBAT_CONFIG.falconet.rangeCells;
    const rangeSq = range * range + 1e-9;
    let best: EnemySquad | null = null;
    let bestDistance = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive) continue;
      const distance = distanceSq(building.x, building.z, enemy.x, enemy.z);
      if (distance > rangeSq || distance >= bestDistance) continue;
      bestDistance = distance;
      best = enemy;
    }
    return best;
  }

  private syncRecoil(view: FalconetView, timeSec: number): void {
    let back = 0;
    let hop = 0;
    let brace = 0;
    let kick = 0;

    if (view.recoilStartTicks !== null) {
      const elapsed = (timeSec - view.recoilStartTicks * SECONDS_PER_TICK);
      if (elapsed >= RECOIL_SECONDS || elapsed < 0) {
        view.recoilStartTicks = null;
      } else {
        const p = elapsed / RECOIL_SECONDS;
        // Fast kick backwards, slower easing back onto the turntable.
        back = p < 0.16 ? p / 0.16 : Math.pow(1 - (p - 0.16) / 0.84, 2.2);
        // The carriage hops as it fires, then settles.
        hop = Math.sin(Math.min(1, p / 0.55) * Math.PI) * (1 - p * 0.15);
        // Cannoneer clamps his ears under the giant hat and jolts with the shot.
        brace = p < 0.12 ? p / 0.12 : p > 0.65 ? Math.max(0, 1 - (p - 0.65) / 0.35) : 1;
        kick = Math.sin(Math.min(1, p / 0.45) * Math.PI);
      }
    }

    const { model } = view;
    model.carriage.position.z = model.carriageBaseZ - back * RECOIL_DISTANCE;
    model.carriage.position.y = model.carriageBaseY + hop * RECOIL_HOP;
    model.carriage.rotation.x = -back * RECOIL_PITCH;

    const cannoneer = model.cannoneer;
    cannoneer.root.position.set(
      model.cannoneerBase.x,
      model.cannoneerBase.y + kick * CANNONEER_KICK_HOP,
      model.cannoneerBase.z - kick * CANNONEER_KICK_BACK
    );
    posePirateCannoneer(cannoneer, timeSec, brace, kick);
  }
}
