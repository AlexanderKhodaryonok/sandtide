import { Carrier, NO_RESOURCE, RESOURCE_COUNT, ResourceType, Walker } from "@sandtide/core-sim";
import * as THREE from "three";
import { resourceColorHex } from "../utils/resourceColors";
import { BlobShadowBatch } from "./BlobShadows";
import {
  CARRIER_LAYOUT,
  PirateCarrierGeometrySet,
  createPirateCarrierGeometrySet
} from "./units/PirateCarrierModel";
import {
  CarrierRig,
  PirateCarrierAnimator,
  createCarrierRig
} from "./units/PirateCarrierAnimator";

/** World position of a cell-walking unit inside its current step. */
export function readWalkerPosition(
  walker: Walker, radius: number, bodyHeight: number, target: THREE.Vector3
): void {
  const t = walker.stepProgress;
  target.set(
    walker.x + (walker.nextX - walker.x) * t,
    walker.y + (walker.nextY - walker.y) * t - 0.5 + radius + bodyHeight * 0.5,
    walker.z + (walker.nextZ - walker.z) * t
  );
}

interface RigBatches {
  readonly torso: THREE.InstancedMesh;
  readonly head: THREE.InstancedMesh;
  readonly tails: THREE.InstancedMesh;
  readonly armLeft: THREE.InstancedMesh;
  readonly armRight: THREE.InstancedMesh;
  readonly legLeft: THREE.InstancedMesh;
  readonly legRight: THREE.InstancedMesh;
}

interface CarrierBatches {
  readonly rig: RigBatches;
  readonly cargo: readonly (THREE.InstancedMesh | undefined)[];
  readonly fallback: THREE.InstancedMesh;
  readonly all: readonly THREE.InstancedMesh[];
}

/** Draws the instanced pirate carriers, their distinct cargo and waddle/work animations. */
export class CarrierRenderer {
  private readonly group = new THREE.Group();
  private readonly geometry: PirateCarrierGeometrySet;
  private readonly blobs: BlobShadowBatch;
  private readonly animator = new PirateCarrierAnimator();
  private readonly rig: CarrierRig = createCarrierRig();
  private readonly color = new THREE.Color();
  private readonly cargoCounts = new Int32Array(RESOURCE_COUNT);
  private batches: CarrierBatches;
  private capacity: number;
  private fallbackCount = 0;

  constructor(private readonly scene: THREE.Scene, capacity: number) {
    this.capacity = capacity;
    this.geometry = createPirateCarrierGeometrySet();
    this.group.name = "pirate-carriers";
    this.scene.add(this.group);
    this.batches = this.createBatches(capacity);
    this.blobs = new BlobShadowBatch(scene, capacity);
  }

  private createBatch(geometry: THREE.BufferGeometry, capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, this.geometry.material, capacity);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    return mesh;
  }

  private createBatches(capacity: number): CarrierBatches {
    const cargo: (THREE.InstancedMesh | undefined)[] = new Array(RESOURCE_COUNT);
    const all: THREE.InstancedMesh[] = [];
    const add = (mesh: THREE.InstancedMesh): THREE.InstancedMesh => {
      this.group.add(mesh);
      all.push(mesh);
      return mesh;
    };
    const rig: RigBatches = {
      torso: add(this.createBatch(this.geometry.torso, capacity)),
      head: add(this.createBatch(this.geometry.head, capacity)),
      tails: add(this.createBatch(this.geometry.tails, capacity)),
      armLeft: add(this.createBatch(this.geometry.arm, capacity)),
      armRight: add(this.createBatch(this.geometry.arm, capacity)),
      legLeft: add(this.createBatch(this.geometry.leg, capacity)),
      legRight: add(this.createBatch(this.geometry.leg, capacity))
    };
    for (let type = 0; type < RESOURCE_COUNT; type++) {
      const geometry = this.geometry.cargo[type];
      if (geometry !== undefined) cargo[type] = add(this.createBatch(geometry, capacity));
    }
    const fallback = add(this.createBatch(this.geometry.fallbackCargo, capacity));
    return { rig, cargo, fallback, all };
  }

  /** Rebuilds instance buffers at a larger power-of-two size only when the pool outgrows them. */
  private grow(required: number): void {
    let next = Math.max(1, this.capacity);
    while (next < required) next *= 2;
    this.capacity = next;
    for (let i = 0; i < this.batches.all.length; i++) {
      const mesh = this.batches.all[i];
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.batches = this.createBatches(next);
    this.blobs.growTo(next);
  }

  /** progress is how far the current 10 Hz economy tick has come, 0..1; timeTicks is sim time. */
  public sync(
    carriers: readonly Carrier[],
    progress: number,
    timeTicks: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    if (carriers.length > this.capacity) this.grow(carriers.length);
    this.animator.beginFrame(timeTicks);
    this.blobs.begin();
    this.cargoCounts.fill(0);
    this.fallbackCount = 0;
    let rigCount = 0;

    for (let i = 0; i < carriers.length; i++) {
      const carrier = carriers[i];
      if (carrier.isInside) continue;
      const wx = carrier.renderDeciX(progress) / 10;
      const wz = carrier.renderDeciZ(progress) / 10;
      const sampledGround = heightAt(wx, wz);
      const ground = Number.isFinite(sampledGround) ? sampledGround : 0;
      this.blobs.add(wx, ground, wz, CARRIER_LAYOUT.blobRadius);

      this.animator.update({
        id: carrier.id,
        x: wx,
        z: wz,
        groundY: ground,
        state: carrier.state,
        cargo: carrier.cargo
      }, this.rig);
      const slot = rigCount++;
      const rig = this.batches.rig;
      rig.torso.setMatrixAt(slot, this.rig.torso.matrixWorld);
      rig.head.setMatrixAt(slot, this.rig.head.matrixWorld);
      rig.tails.setMatrixAt(slot, this.rig.tails.matrixWorld);
      rig.armLeft.setMatrixAt(slot, this.rig.armLeft.matrixWorld);
      rig.armRight.setMatrixAt(slot, this.rig.armRight.matrixWorld);
      rig.legLeft.setMatrixAt(slot, this.rig.legLeft.matrixWorld);
      rig.legRight.setMatrixAt(slot, this.rig.legRight.matrixWorld);

      const cargo = carrier.cargo;
      if (cargo === NO_RESOURCE) continue;
      const cargoMesh = cargo >= 0 && cargo < RESOURCE_COUNT
        ? this.batches.cargo[cargo] : undefined;
      if (cargoMesh !== undefined) {
        cargoMesh.setMatrixAt(this.cargoCounts[cargo]++, this.rig.cargo.matrixWorld);
      } else {
        const fallbackSlot = this.fallbackCount++;
        this.batches.fallback.setMatrixAt(fallbackSlot, this.rig.cargo.matrixWorld);
        this.batches.fallback.setColorAt(
          fallbackSlot, this.color.setHex(resourceColorHex(cargo as ResourceType))
        );
      }
    }

    const rig = this.batches.rig;
    rig.torso.count = rigCount;
    rig.head.count = rigCount;
    rig.tails.count = rigCount;
    rig.armLeft.count = rigCount;
    rig.armRight.count = rigCount;
    rig.legLeft.count = rigCount;
    rig.legRight.count = rigCount;
    rig.torso.instanceMatrix.needsUpdate = true;
    rig.head.instanceMatrix.needsUpdate = true;
    rig.tails.instanceMatrix.needsUpdate = true;
    rig.armLeft.instanceMatrix.needsUpdate = true;
    rig.armRight.instanceMatrix.needsUpdate = true;
    rig.legLeft.instanceMatrix.needsUpdate = true;
    rig.legRight.instanceMatrix.needsUpdate = true;
    for (let type = 0; type < RESOURCE_COUNT; type++) {
      const mesh = this.batches.cargo[type];
      if (mesh === undefined) continue;
      mesh.count = this.cargoCounts[type];
      if (mesh.count > 0) mesh.instanceMatrix.needsUpdate = true;
    }
    this.batches.fallback.count = this.fallbackCount;
    if (this.fallbackCount > 0) {
      this.batches.fallback.instanceMatrix.needsUpdate = true;
      if (this.batches.fallback.instanceColor !== null) {
        this.batches.fallback.instanceColor.needsUpdate = true;
      }
    }
    this.blobs.commit();
    this.animator.endFrame();
  }

  public dispose(): void {
    this.group.removeFromParent();
    for (let i = 0; i < this.batches.all.length; i++) this.batches.all[i].dispose();
    this.group.clear();
    this.geometry.dispose();
    this.blobs.dispose();
  }
}
