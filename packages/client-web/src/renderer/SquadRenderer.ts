import {
  getSquadFacingX,
  getSquadFacingZ,
  MAX_PLAYER_SQUADS,
  MAX_SQUAD_UNITS,
  PlayerSquad,
  SquadFacing,
  SquadType
} from "@sandtide/core-sim";
import * as THREE from "three";
import { BlobShadowBatch } from "./BlobShadows";
import { readWalkerPosition } from "./CarrierRenderer";

// Miniature capsules on one 1×1 cell, with a small plate in front to show facing.
const BODY_RADIUS = 0.09;
const BODY_LENGTH = 0.18;
const BLOB_RADIUS = 0.14;
const GEAR_WIDTH = 0.18;
const GEAR_HEIGHT = 0.2;
const GEAR_DEPTH = 0.045;
const BODY_COLORS: readonly number[] = [0x3b82f6, 0x22c55e];
const GEAR_COLORS: readonly number[] = [0xfef3c7, 0xfde68a];

const RING_INNER = 0.37;
const RING_OUTER = 0.47;
const RING_LIFT = 0.03;
const AIM_RING_INNER = 0.2;
const AIM_RING_OUTER = 0.3;
const AIM_LIFT = 0.035;
const AIM_ARROW_LENGTH = 0.62;
const AIM_ARROW_HEAD_LENGTH = 0.18;
const AIM_ARROW_HEAD_WIDTH = 0.16;

const RING_COLOR = 0xfde047;
const AIM_COLOR = 0xf8fafc;
const AIM_ARROW_COLOR = 0xfef08a;

// A body can move further than this only when it is put back somewhere by the sim.
const SNAP_DISTANCE_SQ = 1;
const MAX_BODY_COUNT = MAX_PLAYER_SQUADS * MAX_SQUAD_UNITS;

export interface SquadAimPreview {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: SquadFacing | null;
}

interface SquadFrame {
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
}

/**
 * Draws every squad as a cluster of mini-capsules standing on its cell, smoothly
 * interpolated between 20 Hz combat ticks, plus the selected squad's yellow ring
 * and the target/heading preview while a move order is being aimed.
 */
export class SquadRenderer {
  private readonly bodies: THREE.InstancedMesh;
  private readonly gears: THREE.InstancedMesh;
  private readonly blobs: BlobShadowBatch;
  private readonly selectionRing: THREE.Mesh;
  private readonly aimRing: THREE.Mesh;
  private readonly aimArrow: THREE.ArrowHelper;
  private readonly frames = new Map<number, SquadFrame>();
  private readonly anchors = new Map<number, THREE.Vector3>();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly direction = new THREE.Vector3();
  private readonly hitBox = new THREE.Box3();
  private readonly hitPoint = new THREE.Vector3();
  private lastTick = -1;
  private offsetLateral = 0;
  private offsetForward = 0;

  constructor(scene: THREE.Scene) {
    this.bodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(BODY_RADIUS, BODY_LENGTH, 6, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
      MAX_BODY_COUNT
    );
    this.bodies.castShadow = false;
    this.bodies.frustumCulled = false;
    this.bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.gears = new THREE.InstancedMesh(
      new THREE.BoxGeometry(GEAR_WIDTH, GEAR_HEIGHT, GEAR_DEPTH),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 }),
      MAX_BODY_COUNT
    );
    this.gears.castShadow = false;
    this.gears.frustumCulled = false;
    this.gears.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blobs = new BlobShadowBatch(scene, MAX_BODY_COUNT);

    const selectionGeo = new THREE.RingGeometry(RING_INNER, RING_OUTER, 40);
    selectionGeo.rotateX(-Math.PI / 2);
    const selectionMat = new THREE.MeshBasicMaterial({
      color: RING_COLOR,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.selectionRing = new THREE.Mesh(selectionGeo, selectionMat);
    this.selectionRing.visible = false;
    this.selectionRing.renderOrder = 2;

    const aimGeo = new THREE.RingGeometry(AIM_RING_INNER, AIM_RING_OUTER, 32);
    aimGeo.rotateX(-Math.PI / 2);
    const aimMat = new THREE.MeshBasicMaterial({
      color: AIM_COLOR,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.aimRing = new THREE.Mesh(aimGeo, aimMat);
    this.aimRing.visible = false;
    this.aimRing.renderOrder = 2;

    this.aimArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(),
      AIM_ARROW_LENGTH,
      AIM_ARROW_COLOR,
      AIM_ARROW_HEAD_LENGTH,
      AIM_ARROW_HEAD_WIDTH
    );
    this.aimArrow.visible = false;
    this.aimArrow.renderOrder = 3;

    scene.add(this.bodies, this.gears, this.selectionRing, this.aimRing, this.aimArrow);
    for (let slot = 0; slot < MAX_BODY_COUNT; slot++) this.hideSlot(slot);
  }

  /** progress is the share of the current 20 Hz combat tick, 0..1. */
  public sync(
    squads: readonly PlayerSquad[],
    selectedId: number | null,
    tick: number,
    progress: number,
    aim: SquadAimPreview | null,
    heightAt: (wx: number, wz: number) => number
  ): void {
    this.prune(squads);
    const tickChanged = tick !== this.lastTick;
    this.lastTick = tick;
    const t = Math.min(1, Math.max(0, progress));

    for (let i = 0; i < squads.length; i++) {
      const squad = squads[i];
      let frame = this.frames.get(squad.id);
      if (frame === undefined) {
        frame = { from: new THREE.Vector3(), to: new THREE.Vector3() };
        readWalkerPosition(squad, heightAt, frame.from);
        frame.to.copy(frame.from);
        this.frames.set(squad.id, frame);
      } else if (tickChanged) {
        frame.from.copy(frame.to);
        readWalkerPosition(squad, heightAt, frame.to);
        if (frame.from.distanceToSquared(frame.to) > SNAP_DISTANCE_SQ) frame.from.copy(frame.to);
      }

      let anchor = this.anchors.get(squad.id);
      if (anchor === undefined) {
        anchor = new THREE.Vector3();
        this.anchors.set(squad.id, anchor);
      }
      anchor.lerpVectors(frame.from, frame.to, t);
    }

    let selectedAnchor: THREE.Vector3 | null = null;
    this.blobs.begin();
    for (let squadIndex = 0; squadIndex < MAX_PLAYER_SQUADS; squadIndex++) {
      const squad = squadIndex < squads.length ? squads[squadIndex] : null;
      const anchor = squad !== null ? this.anchors.get(squad.id) ?? null : null;
      if (squad !== null && anchor !== null && squad.id === selectedId) selectedAnchor = anchor;

      for (let unit = 0; unit < MAX_SQUAD_UNITS; unit++) {
        const slot = squadIndex * MAX_SQUAD_UNITS + unit;
        if (squad === null || anchor === null || unit >= squad.unitHp.length || squad.unitHp[unit] === 0) {
          this.hideSlot(slot);
          continue;
        }
        this.writeUnit(squad, anchor, unit, slot);
      }
    }
    this.blobs.commit();

    this.bodies.instanceMatrix.needsUpdate = true;
    this.gears.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor !== null) this.bodies.instanceColor.needsUpdate = true;
    if (this.gears.instanceColor !== null) this.gears.instanceColor.needsUpdate = true;

    if (selectedAnchor !== null) {
      this.selectionRing.position.set(selectedAnchor.x, selectedAnchor.y + RING_LIFT, selectedAnchor.z);
      this.selectionRing.visible = true;
    } else {
      this.selectionRing.visible = false;
    }

    this.syncAim(aim);
  }

  /** ID of the nearest squad whose tile is under the ray, or null. */
  public pick(raycaster: THREE.Raycaster): number | null {
    let best: number | null = null;
    let bestDistance = Infinity;
    for (const [id, anchor] of this.anchors) {
      this.hitBox.min.set(anchor.x - 0.45, anchor.y, anchor.z - 0.45);
      this.hitBox.max.set(anchor.x + 0.45, anchor.y + 0.62, anchor.z + 0.45);
      if (raycaster.ray.intersectBox(this.hitBox, this.hitPoint) === null) continue;
      const distance = this.hitPoint.distanceToSquared(raycaster.ray.origin);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }
    return best;
  }

  private writeUnit(squad: PlayerSquad, anchor: THREE.Vector3, unit: number, slot: number): void {
    this.formationOffset(squad.type, unit);
    const fx = getSquadFacingX(squad.facing);
    const fz = getSquadFacingZ(squad.facing);
    const rx = -fz;
    const rz = fx;
    const lateral = this.offsetLateral;
    const forward = this.offsetForward;
    const x = anchor.x + rx * lateral + fx * forward;
    const z = anchor.z + rz * lateral + fz * forward;
    this.blobs.add(x, anchor.y, z, BLOB_RADIUS);

    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(1, 1, 1);
    this.dummy.position.set(x, anchor.y + BODY_RADIUS + BODY_LENGTH * 0.5, z);
    this.dummy.updateMatrix();
    this.bodies.setMatrixAt(slot, this.dummy.matrix);
    this.bodies.setColorAt(slot, this.color.setHex(BODY_COLORS[squad.type]));

    const gearForward = forward + BODY_RADIUS + GEAR_DEPTH * 0.5 + 0.008;
    const gearX = anchor.x + rx * lateral + fx * gearForward;
    const gearZ = anchor.z + rz * lateral + fz * gearForward;
    this.dummy.position.set(gearX, anchor.y + 0.2, gearZ);
    this.dummy.rotation.set(0, Math.atan2(fx, fz), 0);
    if (squad.type === SquadType.Sappers) {
      this.dummy.scale.set(0.82, 0.68, 0.8);
    } else {
      this.dummy.scale.set(1, 1, 1);
    }
    this.dummy.updateMatrix();
    this.gears.setMatrixAt(slot, this.dummy.matrix);
    this.gears.setColorAt(slot, this.color.setHex(GEAR_COLORS[squad.type]));
  }

  /** Local formation slot: lateral positive to the right, forward positive ahead. */
  private formationOffset(type: SquadType, unit: number): void {
    if (type === SquadType.Shieldbearers) {
      const row = unit < 3 ? 0 : 1;
      const col = unit % 3;
      this.offsetLateral = (col - 1) * 0.24;
      this.offsetForward = row === 0 ? -0.13 : 0.15;
    } else {
      const row = Math.floor(unit / 2);
      const col = unit % 2;
      this.offsetLateral = (col - 0.5) * 0.28;
      this.offsetForward = (row - 0.5) * 0.28;
    }
  }

  private hideSlot(slot: number): void {
    this.dummy.position.set(0, -10, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(0, 0, 0);
    this.dummy.updateMatrix();
    this.bodies.setMatrixAt(slot, this.dummy.matrix);
    this.gears.setMatrixAt(slot, this.dummy.matrix);
  }

  private syncAim(aim: SquadAimPreview | null): void {
    if (aim === null) {
      this.aimRing.visible = false;
      this.aimArrow.visible = false;
      return;
    }
    const floorY = aim.y - 0.5;
    this.aimRing.position.set(aim.x, floorY + AIM_LIFT, aim.z);
    this.aimRing.visible = true;
    if (aim.facing === null) {
      this.aimArrow.visible = false;
      return;
    }
    this.direction.set(getSquadFacingX(aim.facing), 0, getSquadFacingZ(aim.facing));
    this.aimArrow.position.set(aim.x, floorY + 0.07, aim.z);
    this.aimArrow.setDirection(this.direction);
    this.aimArrow.visible = true;
  }

  public dispose(): void {
    this.blobs.dispose();
  }

  private prune(squads: readonly PlayerSquad[]): void {
    for (const id of this.frames.keys()) {
      let found = false;
      for (let i = 0; i < squads.length; i++) {
        if (squads[i].id === id) {
          found = true;
          break;
        }
      }
      if (!found) {
        this.frames.delete(id);
        this.anchors.delete(id);
      }
    }
  }
}
