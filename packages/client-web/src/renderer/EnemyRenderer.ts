import {
  EnemySquad,
  EnemySquadType,
  getEnemySquadDef,
  getSquadFacingX,
  getSquadFacingZ,
  SIEGE_CONFIG
} from "@sandtide/core-sim";
import * as THREE from "three";
import { BlobShadowBatch } from "./BlobShadows";
import { readWalkerPosition } from "./CarrierRenderer";

// Hostile mini-capsules, red for musketeers and orange for bombers.
const BODY_RADIUS = 0.09;
const BODY_LENGTH = 0.18;
const BLOB_RADIUS = 0.14;
const HAT_SIZE = 0.17;
const HAT_HEIGHT = 0.07;
const BODY_COLORS: readonly number[] = [0xdc2626, 0xea580c];
const HAT_COLOR = 0x1e293b;

const ROW_BACK = -0.13;
const ROW_FRONT = 0.15;
const COLUMN_STEP = 0.24;
const SNAP_DISTANCE_SQ = 1;

const MAX_ENEMY_SQUADS: number = SIEGE_CONFIG.waves.reduce(
  (max, wave) => Math.max(max, wave.groups.length), 0
);
const ENEMY_TYPES: readonly EnemySquadType[] = [
  EnemySquadType.Musketeers,
  EnemySquadType.Bombers
];
const MAX_ENEMY_UNITS: number = ENEMY_TYPES.reduce(
  (max, type) => Math.max(max, getEnemySquadDef(type).unitCount), 0
);
const MAX_BODY_COUNT = MAX_ENEMY_SQUADS * MAX_ENEMY_UNITS;

interface SquadFrame {
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
}

/**
 * Draws hostile squads as coloured clusters interpolated between 20 Hz combat ticks,
 * removing individual miniatures as their hit points run out.
 */
export class EnemyRenderer {
  private readonly bodies: THREE.InstancedMesh;
  private readonly hats: THREE.InstancedMesh;
  private readonly blobs: BlobShadowBatch;
  private readonly frames = new Map<number, SquadFrame>();
  private readonly anchors = new Map<number, THREE.Vector3>();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private lastTick = -1;

  constructor(scene: THREE.Scene) {
    this.bodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(BODY_RADIUS, BODY_LENGTH, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }),
      MAX_BODY_COUNT
    );
    this.bodies.castShadow = false;
    this.bodies.frustumCulled = false;
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.hats = new THREE.InstancedMesh(
      new THREE.BoxGeometry(HAT_SIZE, HAT_HEIGHT, HAT_SIZE),
      new THREE.MeshStandardMaterial({ color: HAT_COLOR, roughness: 0.7 }),
      MAX_BODY_COUNT
    );
    this.hats.castShadow = false;
    this.hats.frustumCulled = false;
    this.hats.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blobs = new BlobShadowBatch(scene, MAX_BODY_COUNT);

    scene.add(this.bodies, this.hats);
    for (let slot = 0; slot < MAX_BODY_COUNT; slot++) this.hideSlot(slot);
  }

  public sync(squads: readonly EnemySquad[], tick: number, progress: number): void {
    this.prune(squads);
    const tickChanged = tick !== this.lastTick;
    this.lastTick = tick;
    const t = Math.min(1, Math.max(0, progress));

    for (let i = 0; i < squads.length; i++) {
      const squad = squads[i];
      let frame = this.frames.get(squad.id);
      if (frame === undefined) {
        frame = { from: new THREE.Vector3(), to: new THREE.Vector3() };
        readWalkerPosition(squad, 0, 0, frame.from);
        frame.to.copy(frame.from);
        this.frames.set(squad.id, frame);
      } else if (tickChanged) {
        frame.from.copy(frame.to);
        readWalkerPosition(squad, 0, 0, frame.to);
        if (frame.from.distanceToSquared(frame.to) > SNAP_DISTANCE_SQ) frame.from.copy(frame.to);
      }

      let anchor = this.anchors.get(squad.id);
      if (anchor === undefined) {
        anchor = new THREE.Vector3();
        this.anchors.set(squad.id, anchor);
      }
      anchor.lerpVectors(frame.from, frame.to, t);
    }

    this.blobs.begin();
    for (let squadIndex = 0; squadIndex < MAX_ENEMY_SQUADS; squadIndex++) {
      const squad = squadIndex < squads.length ? squads[squadIndex] : null;
      const anchor = squad !== null ? this.anchors.get(squad.id) ?? null : null;
      for (let unit = 0; unit < MAX_ENEMY_UNITS; unit++) {
        const slot = squadIndex * MAX_ENEMY_UNITS + unit;
        if (
          squad === null || anchor === null ||
          unit >= squad.unitHp.length || squad.unitHp[unit] === 0
        ) {
          this.hideSlot(slot);
          continue;
        }
        this.writeUnit(squad, anchor, unit, slot);
      }
    }
    this.blobs.commit();

    this.bodies.instanceMatrix.needsUpdate = true;
    this.hats.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor !== null) this.bodies.instanceColor.needsUpdate = true;
  }

  private writeUnit(squad: EnemySquad, anchor: THREE.Vector3, unit: number, slot: number): void {
    const row = Math.floor(unit / 3);
    const col = unit % 3;
    const lateral = (col - 1) * COLUMN_STEP;
    const forward = row === 0 ? ROW_BACK : ROW_FRONT;
    const fx = getSquadFacingX(squad.facing);
    const fz = getSquadFacingZ(squad.facing);
    const rx = -fz;
    const rz = fx;
    const x = anchor.x + rx * lateral + fx * forward;
    const z = anchor.z + rz * lateral + fz * forward;
    this.blobs.add(x, anchor.y, z, BLOB_RADIUS);

    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.position.set(x, anchor.y + BODY_RADIUS + BODY_LENGTH * 0.5, z);
    this.dummy.updateMatrix();
    this.bodies.setMatrixAt(slot, this.dummy.matrix);
    this.bodies.setColorAt(slot, this.color.setHex(BODY_COLORS[squad.type]));

    this.dummy.position.set(x, anchor.y + BODY_RADIUS * 2 + BODY_LENGTH, z);
    this.dummy.updateMatrix();
    this.hats.setMatrixAt(slot, this.dummy.matrix);
  }

  private hideSlot(slot: number): void {
    this.dummy.position.set(0, -10, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.bodies.setMatrixAt(slot, this.dummy.matrix);
    this.hats.setMatrixAt(slot, this.dummy.matrix);
  }

  public dispose(): void {
    this.blobs.dispose();
  }

  private prune(squads: readonly EnemySquad[]): void {
    for (const id of this.frames.keys()) {
      if (!squads.some((squad) => squad.id === id)) {
        this.frames.delete(id);
        this.anchors.delete(id);
      }
    }
  }
}
