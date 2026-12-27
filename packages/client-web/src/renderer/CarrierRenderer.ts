import { Carrier, NO_RESOURCE, ResourceType, Walker } from "@sandtide/core-sim";
import * as THREE from "three";

// Carriers: capsules ~0.34 cells wide with a crate on their back while they carry something.
const CARRIER_RADIUS = 0.17;
const CARRIER_BODY_HEIGHT = 0.3;
const CARRIER_COLOR = 0xf97316;
const CRATE_SIZE = 0.32;
const CRATE_COLORS: Record<number, number> = {
  [ResourceType.Planks]: 0xf5e0c0,
  [ResourceType.Rum]: 0x7c2d12,
  [ResourceType.Cannonballs]: 0x1e293b
};
const NO_COLOR = 0xffffff;

/**
 * The centre of a walker's capsule inside its current step, as it stands on the floor
 * of its cell: where the walker is between its last two ticks.
 */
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

/** Draws the crab carriers and the crates they carry, each between its last two ticks like the test unit. */
export class CarrierRenderer {
  private readonly bodies: THREE.InstancedMesh;
  private readonly crates: THREE.InstancedMesh;
  private readonly frames: { from: THREE.Vector3; to: THREE.Vector3 }[] = [];
  private readonly position = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private lastTick = -1;
  private activeCount = 0;

  constructor(scene: THREE.Scene, capacity: number) {
    this.bodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(CARRIER_RADIUS, CARRIER_BODY_HEIGHT, 6, 16),
      new THREE.MeshStandardMaterial({ color: CARRIER_COLOR, roughness: 0.5 }),
      capacity
    );
    this.bodies.castShadow = true;
    // No carrier exists until the warehouse is placed: draw nothing until one does.
    this.bodies.count = 0;
    this.crates = new THREE.InstancedMesh(
      new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE),
      new THREE.MeshStandardMaterial({ color: NO_COLOR, roughness: 0.6 }),
      capacity
    );
    this.crates.castShadow = true;
    this.crates.count = 0;
    for (let i = 0; i < capacity; i++) {
      this.frames.push({ from: new THREE.Vector3(), to: new THREE.Vector3() });
    }
    scene.add(this.bodies, this.crates);
  }

  /** progress is how far the current tick has come, 0..1. */
  public sync(carriers: readonly Carrier[], tick: number, progress: number): void {
    // Never index past the preallocated instance buffers, whatever the simulation hands over.
    const count = Math.min(carriers.length, this.frames.length);
    this.bodies.count = count;
    this.crates.count = count;

    // Carriers spawn between ticks: start their first frame where they stand, not at the origin.
    if (count > this.activeCount) {
      for (let i = this.activeCount; i < count; i++) {
        const frame = this.frames[i];
        readWalkerPosition(carriers[i], CARRIER_RADIUS, CARRIER_BODY_HEIGHT, frame.to);
        frame.from.copy(frame.to);
      }
    }
    this.activeCount = count;

    if (tick !== this.lastTick) {
      this.lastTick = tick;
      for (let i = 0; i < count; i++) {
        const frame = this.frames[i];
        frame.from.copy(frame.to);
        readWalkerPosition(carriers[i], CARRIER_RADIUS, CARRIER_BODY_HEIGHT, frame.to);
        // Further than any step or fall of one cell moves it in a tick (a respawn): follow at once.
        if (frame.from.distanceToSquared(frame.to) > 1) frame.from.copy(frame.to);
      }
    }

    for (let i = 0; i < count; i++) {
      const frame = this.frames[i];
      this.position.lerpVectors(frame.from, frame.to, progress);

      this.dummy.position.copy(this.position);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(i, this.dummy.matrix);

      const cargo = carriers[i].cargo;
      if (cargo === NO_RESOURCE) {
        this.dummy.scale.set(0, 0, 0);
      } else {
        this.dummy.position.y += CARRIER_BODY_HEIGHT * 0.5 + CARRIER_RADIUS + CRATE_SIZE * 0.5;
        this.crates.setColorAt(i, this.color.setHex(CRATE_COLORS[cargo] ?? NO_COLOR));
      }
      this.dummy.updateMatrix();
      this.crates.setMatrixAt(i, this.dummy.matrix);
    }

    this.bodies.instanceMatrix.needsUpdate = true;
    this.crates.instanceMatrix.needsUpdate = true;
    if (this.crates.instanceColor !== null) this.crates.instanceColor.needsUpdate = true;
  }
}
