import { PendingShot } from "@sandtide/core-sim";
import * as THREE from "three";

const MAX_WARNINGS = 32;
const GROUND_LIFT = 0.035;

/**
 * Red ground circles under every Falconet target cell while its 0.8 s telegraph
 * runs; the circle lies flat on top of the block the target cell stands on.
 */
export class CannonWarningRenderer {
  private readonly fill: THREE.InstancedMesh;
  private readonly ring: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    const fillGeo = new THREE.CircleGeometry(0.5, 32);
    fillGeo.rotateX(-Math.PI / 2);
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.fill = new THREE.InstancedMesh(fillGeo, fillMat, MAX_WARNINGS);
    this.fill.renderOrder = 1;

    const ringGeo = new THREE.RingGeometry(0.4, 0.5, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xdc2626,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.ring = new THREE.InstancedMesh(ringGeo, ringMat, MAX_WARNINGS);
    this.ring.renderOrder = 2;

    scene.add(this.fill, this.ring);
    this.fill.count = 0;
    this.ring.count = 0;
  }

  public sync(shots: readonly PendingShot[]): void {
    const count = Math.min(shots.length, MAX_WARNINGS);
    for (let i = 0; i < count; i++) {
      const shot = shots[i];
      const y = shot.targetY - 0.5 + GROUND_LIFT;
      this.dummy.position.set(shot.targetX, y, shot.targetZ);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.fill.setMatrixAt(i, this.dummy.matrix);
      this.ring.setMatrixAt(i, this.dummy.matrix);
    }
    this.fill.count = count;
    this.ring.count = count;
    this.fill.instanceMatrix.needsUpdate = true;
    this.ring.instanceMatrix.needsUpdate = true;
  }
}
