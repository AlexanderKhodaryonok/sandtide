import { Carrier, NO_RESOURCE, ResourceType, Walker } from "@sandtide/core-sim";
import * as THREE from "three";
import { BlobShadowBatch } from "./BlobShadows";

const CARRIER_RADIUS = 0.17;
const CARRIER_BODY_HEIGHT = 0.3;
const BLOB_RADIUS = 0.25;
const CARRIER_COLOR = 0xf97316;
const CRATE_SIZE = 0.32;
const CRATE_COLORS: Record<number, number> = {
  [ResourceType.Planks]: 0xf5e0c0,
  [ResourceType.Rum]: 0x7c2d12,
  [ResourceType.Cannonballs]: 0x1e293b,
  [ResourceType.Fish]: 0x38bdf8,
  [ResourceType.Bread]: 0xd6a35c,
  [ResourceType.CrabMeat]: 0xfb7185
};
const NO_COLOR = 0xffffff;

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

/** Draws crab carriers on their road positions, with crates while carrying cargo. */
export class CarrierRenderer {
  private bodies: THREE.InstancedMesh;
  private crates: THREE.InstancedMesh;
  private readonly blobs: BlobShadowBatch;
  private readonly position = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private capacity: number;
  private readonly bodyGeometry: THREE.CapsuleGeometry;
  private readonly bodyMaterial: THREE.MeshStandardMaterial;
  private readonly crateGeometry: THREE.BoxGeometry;
  private readonly crateMaterial: THREE.MeshStandardMaterial;

  constructor(private readonly scene: THREE.Scene, capacity: number) {
    this.capacity = capacity;
    this.bodyGeometry = new THREE.CapsuleGeometry(CARRIER_RADIUS, CARRIER_BODY_HEIGHT, 6, 16);
    this.bodyMaterial = new THREE.MeshStandardMaterial({ color: CARRIER_COLOR, roughness: 0.5 });
    this.crateGeometry = new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE);
    this.crateMaterial = new THREE.MeshStandardMaterial({ color: NO_COLOR, roughness: 0.6 });
    this.bodies = this.createBodies(capacity);
    this.crates = this.createCrates(capacity);
    this.blobs = new BlobShadowBatch(scene, capacity);
    scene.add(this.bodies, this.crates);
  }

  private createBodies(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.bodyGeometry, this.bodyMaterial, capacity);
    mesh.castShadow = false;
    mesh.count = 0;
    return mesh;
  }

  private createCrates(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.crateGeometry, this.crateMaterial, capacity);
    mesh.castShadow = false;
    mesh.count = 0;
    return mesh;
  }

  /** Rebuilds instance buffers at a larger power-of-two size only when the pool outgrows them. */
  private grow(required: number): void {
    let next = Math.max(1, this.capacity);
    while (next < required) next *= 2;
    this.capacity = next;
    this.bodies.removeFromParent();
    this.crates.removeFromParent();
    this.bodies.dispose();
    this.crates.dispose();
    this.bodies = this.createBodies(next);
    this.crates = this.createCrates(next);
    this.scene.add(this.bodies, this.crates);
    this.blobs.growTo(next);
  }

  /** progress is how far the current tick has come, 0..1. */
  public sync(
    carriers: readonly Carrier[], progress: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    if (carriers.length > this.capacity) this.grow(carriers.length);
    this.bodies.count = 0;
    this.crates.count = 0;
    this.blobs.begin();
    let count = 0;
    for (let i = 0; i < carriers.length; i++) {
      const carrier = carriers[i];
      if (carrier.isInside) continue;
      const wx = carrier.renderDeciX(progress) / 10;
      const wz = carrier.renderDeciZ(progress) / 10;
      const ground = heightAt(wx, wz);
      const y = Number.isFinite(ground) ? ground : 0;
      this.blobs.add(wx, y, wz, BLOB_RADIUS);
      this.position.set(wx, y + CARRIER_RADIUS + CARRIER_BODY_HEIGHT * 0.5, wz);
      this.dummy.position.copy(this.position);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(count, this.dummy.matrix);

      const cargo = carrier.cargo;
      if (cargo === NO_RESOURCE) {
        this.dummy.scale.set(0, 0, 0);
      } else {
        this.dummy.position.y += CARRIER_BODY_HEIGHT * 0.5 + CARRIER_RADIUS + CRATE_SIZE * 0.5;
        this.crates.setColorAt(count, this.color.setHex(CRATE_COLORS[cargo] ?? NO_COLOR));
      }
      this.dummy.updateMatrix();
      this.crates.setMatrixAt(count, this.dummy.matrix);
      count++;
    }
    this.bodies.count = count;
    this.crates.count = count;
    this.blobs.commit();
    this.bodies.instanceMatrix.needsUpdate = true;
    this.crates.instanceMatrix.needsUpdate = true;
    if (this.crates.instanceColor !== null) this.crates.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.bodies.removeFromParent();
    this.crates.removeFromParent();
    this.bodies.dispose();
    this.crates.dispose();
    this.bodyGeometry.dispose();
    this.bodyMaterial.dispose();
    this.crateGeometry.dispose();
    this.crateMaterial.dispose();
    this.blobs.dispose();
  }
}
