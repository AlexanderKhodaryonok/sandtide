import * as THREE from "three";

// Dark translucent discs under moving units; the static shadow map no longer includes them.
const BLOB_COLOR = 0x0b1220;
const BLOB_OPACITY = 0.28;
const BLOB_LIFT = 0.04;
const BLOB_SEGMENTS = 20;

/** Reusable instanced batch of blob shadows, compacted to the number of live units. */
export class BlobShadowBatch {
  private mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.CircleGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private capacity: number;
  private count = 0;

  public constructor(
    private readonly scene: THREE.Scene,
    capacity: number
  ) {
    this.capacity = capacity;
    this.geometry = new THREE.CircleGeometry(1, BLOB_SEGMENTS);
    this.geometry.rotateX(-Math.PI / 2);
    this.material = new THREE.MeshBasicMaterial({
      color: BLOB_COLOR,
      transparent: true,
      opacity: BLOB_OPACITY,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    this.mesh = this.createMesh(capacity);
  }

  private createMesh(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** Allocates a larger instance buffer only when the live batch outgrows it. */
  public growTo(capacity: number): void {
    if (capacity <= this.capacity) return;
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.capacity = capacity;
    this.count = 0;
    this.mesh = this.createMesh(capacity);
  }

  public begin(): void {
    this.count = 0;
  }

  /** Adds one blob centred at (x, z) on the floor at y. */
  public add(x: number, floorY: number, z: number, radius: number): void {
    if (this.count >= this.capacity) return;
    this.dummy.position.set(x, floorY + BLOB_LIFT, z);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.set(radius, 1, radius);
    this.dummy.updateMatrix();
    this.mesh.setMatrixAt(this.count, this.dummy.matrix);
    this.count++;
  }

  public commit(): void {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
