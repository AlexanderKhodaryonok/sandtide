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
  [ResourceType.Cannonballs]: 0x1e293b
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
  private readonly bodies: THREE.InstancedMesh;
  private readonly crates: THREE.InstancedMesh;
  private readonly blobs: BlobShadowBatch;
  private readonly position = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly capacity: number;

  constructor(scene: THREE.Scene, capacity: number) {
    this.capacity = capacity;
    this.bodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(CARRIER_RADIUS, CARRIER_BODY_HEIGHT, 6, 16),
      new THREE.MeshStandardMaterial({ color: CARRIER_COLOR, roughness: 0.5 }),
      capacity
    );
    this.bodies.castShadow = false;
    this.bodies.count = 0;
    this.crates = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE),
      new THREE.MeshStandardMaterial({ color: NO_COLOR, roughness: 0.6 }),
      capacity
    );
    this.crates.castShadow = false;
    this.crates.count = 0;
    this.blobs = new BlobShadowBatch(scene, capacity);
    scene.add(this.bodies, this.crates);
  }

  /** progress is how far the current tick has come, 0..1. */
  public sync(
    carriers: readonly Carrier[], progress: number,
    heightAt: (wx: number, wz: number) => number
  ): void {
    const count = Math.min(carriers.length, this.capacity);
    this.bodies.count = count;
    this.crates.count = count;
    this.blobs.begin();
    for (let i = 0; i < count; i++) {
      const carrier = carriers[i];
      const wx = carrier.renderDeciX(progress) / 10;
      const wz = carrier.renderDeciZ(progress) / 10;
      const ground = heightAt(wx, wz);
      const y = Number.isFinite(ground) ? ground : 0;
      this.blobs.add(wx, y, wz, BLOB_RADIUS);
      this.position.set(wx, y + CARRIER_RADIUS + CARRIER_BODY_HEIGHT * 0.5, wz);
      this.dummy.position.copy(this.position);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(i, this.dummy.matrix);

      const cargo = carrier.cargo;
      if (cargo === NO_RESOURCE) {
        this.dummy.scale.set(0, 0, 0);
      } else {
        this.dummy.position.y += CARRIER_BODY_HEIGHT * 0.5 + CARRIER_RADIUS + CRATE_SIZE * 0.5;
        this.crates.setColorAt(i, this.color.setHex(CRATE_COLORS[cargo] ?? NO_COLOR));
      }
      this.dummy.updateMatrix();
      this.crates.setMatrixAt(i, this.dummy.matrix);
    }
    this.blobs.commit();
    this.bodies.instanceMatrix.needsUpdate = true;
    this.crates.instanceMatrix.needsUpdate = true;
    if (this.crates.instanceColor !== null) this.crates.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.blobs.dispose();
  }
}
