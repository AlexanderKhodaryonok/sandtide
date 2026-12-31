import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const FULL_TURN = Math.PI * 2;

/** Wheat stays shorter than sugar cane so reapers and annex doors remain readable. */
export const WHEAT_CROP_MIN_HEIGHT = 0.22;
export const WHEAT_CROP_HEIGHT_SPAN = 0.48;

/** Five overlapping clumps drawn per wheat bed so mature fields read as dense wheat. */
export const WHEAT_CLUMPS_PER_CELL = [
  { dx: 0, dz: 0, scale: 1.05, height: 1.02, yaw: 0.7 },
  { dx: -0.22, dz: -0.2, scale: 0.92, height: 0.94, yaw: 0.3 },
  { dx: 0.22, dz: -0.18, scale: 1, height: 1.04, yaw: 1.5 },
  { dx: -0.18, dz: 0.22, scale: 0.95, height: 0.98, yaw: 2.7 },
  { dx: 0.22, dz: 0.2, scale: 1.04, height: 1.06, yaw: 4.1 }
] as const;

/** Low-poly golden wheat clump, base at y = 0; instance heightScale turns growth into stalk height. */
export function createWheatCropGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * FULL_TURN;
    const radius = 0.055 + (i % 3) * 0.025;
    const height = 0.66 + (i % 3) * 0.09;
    const leanX = Math.sin(angle) * 0.13;
    const leanZ = Math.cos(angle) * 0.13;
    const baseX = Math.cos(angle) * radius;
    const baseZ = Math.sin(angle) * radius;
    const stalk = new THREE.CylinderGeometry(0.009, 0.013, height, 4);
    stalk.translate(0, height * 0.5, 0);
    stalk.rotateX(leanZ);
    stalk.rotateZ(-leanX);
    stalk.translate(baseX, 0, baseZ);
    parts.push(stalk);
    const head = new THREE.ConeGeometry(0.032, 0.19, 5);
    head.translate(0, 0.095, 0);
    head.rotateX(leanZ);
    head.rotateZ(-leanX);
    head.translate(baseX + Math.sin(leanX) * height, height * 0.92, baseZ - Math.sin(leanZ) * height);
    parts.push(head);
    const awn = new THREE.ConeGeometry(0.011, 0.17, 3);
    awn.translate(0, 0.085, 0);
    awn.rotateX(leanZ * 1.8);
    awn.rotateZ(-leanX * 1.8);
    awn.translate(
      baseX + Math.sin(leanX) * height * 1.2,
      height * 1.06,
      baseZ - Math.sin(leanZ) * height * 1.2
    );
    parts.push(awn);
  }
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (merged === null) throw new Error("Could not build wheat crop geometry");
  return merged;
}
