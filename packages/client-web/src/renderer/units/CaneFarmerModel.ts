import * as THREE from "three";
import { UnitPartBuilder } from "./UnitGeometry";

const C = {
  stripeBlue: 0x2b9eb3,
  stripeWhite: 0xf4f0e2,
  navy: 0x1f3b5c,
  belt: 0x5c3618,
  boot: 0x3b2a1e,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  mustache: 0x4a2d1b,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  straw: 0xe6c35c,
  strawDark: 0xb98b2e,
  ribbon: 0xe04836,
  cane: 0x65a30d,
  caneLight: 0x84cc16,
  tie: 0x7a4b26
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.76,
  metalness: 0.03
} as const;

export const CANE_FARMER_LAYOUT = {
  hipY: 0.17,
  legX: 0.07,
  armX: 0.145,
  armY: 0.14,
  headY: 0.22,
  bundleY: 0.27,
  bundleZ: -0.13
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.82;
  b.add(new THREE.CylinderGeometry(0.115, 0.135, 0.07, 10), C.stripeWhite, {
    y: 0.035, sz: zs
  });
  b.add(new THREE.CylinderGeometry(0.125, 0.128, 0.07, 10), C.stripeBlue, {
    y: 0.105, sz: zs
  });
  b.add(new THREE.CylinderGeometry(0.105, 0.118, 0.05, 10), C.stripeWhite, {
    y: 0.165, sz: zs
  });
  b.add(new THREE.CylinderGeometry(0.132, 0.135, 0.032, 10), C.belt, { y: 0.012, sz: zs * 1.01 });
  b.add(new THREE.BoxGeometry(0.05, 0.042, 0.025), C.strawDark, { y: 0.012, z: 0.118 });
  // Rolled sleeves at the shoulder line.
  b.add(new THREE.CylinderGeometry(0.055, 0.06, 0.04, 8), C.stripeBlue, { y: 0.155, z: -0.012 });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.105, 11, 8), C.skin, { y: 0.085, z: 0.01, sx: 1.05, sz: 1 });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), C.skinShade, {
    x: 0.105, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), C.skinShade, {
    x: -0.105, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.03, 8, 6), C.nose, { y: 0.068, z: 0.105, sy: 0.95 });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.023, 7, 5), C.eyeWhite, {
      x: side * 0.042, y: 0.108, z: 0.092, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.0105, 6, 5), C.pupil, {
      x: side * 0.042, y: 0.108, z: 0.103, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.03, 7, 5), C.mustache, {
      x: side * 0.03, y: 0.043, z: 0.102, rz: side * 0.4, sx: 1.15, sy: 0.45, sz: 0.45
    });
  }
  // Broad straw hat: brim, crown and a red ribbon.
  b.add(new THREE.CylinderGeometry(0.185, 0.195, 0.024, 14), C.straw, { y: 0.165, z: 0.005 });
  b.add(new THREE.CylinderGeometry(0.105, 0.135, 0.13, 12), C.straw, { y: 0.238, z: 0.005 });
  b.add(new THREE.CylinderGeometry(0.136, 0.139, 0.028, 12), C.ribbon, { y: 0.185, z: 0.005 });
  b.add(new THREE.SphereGeometry(0.02, 6, 4), C.strawDark, { x: 0.02, y: 0.185, z: 0.142 });
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.052, 8, 6), C.stripeBlue, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.047, 0.05, 0.07, 8), C.stripeWhite, { y: -0.058 });
  b.add(new THREE.CylinderGeometry(0.042, 0.045, 0.075, 8), C.skin, { y: -0.13 });
  b.add(new THREE.SphereGeometry(0.045, 8, 6), C.skin, { y: -0.17, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.054, 0.057, 0.075, 8), C.navy, { y: -0.038 });
  b.add(new THREE.CylinderGeometry(0.058, 0.06, 0.06, 8), C.boot, { y: -0.102 });
  b.add(new THREE.SphereGeometry(0.05, 8, 6), C.boot, {
    y: -0.126, z: 0.03, sx: 1.05, sy: 0.5
  });
  return b.build();
}

function buildBundleGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = [-0.05, -0.017, 0.017, 0.05];
  for (let i = 0; i < zs.length; i++) {
    const h = i === 1 || i === 2 ? 0.014 : 0;
    b.add(new THREE.CylinderGeometry(0.024, 0.026, 0.46, 6), i % 2 === 0 ? C.cane : C.caneLight, {
      y: h, z: zs[i], rz: Math.PI / 2
    });
  }
  // Tie around the middle of the sheaf.
  b.add(new THREE.TorusGeometry(0.068, 0.014, 5, 10).rotateY(Math.PI / 2), C.tie, { x: 0.035 });
  for (let i = 0; i < 2; i++) {
    const leaf = new THREE.ConeGeometry(0.04, 0.19, 4);
    leaf.scale(1, 1, 0.4);
    leaf.rotateZ(-Math.PI / 2 - 0.45 + i * 0.9);
    b.add(leaf, i === 0 ? C.caneLight : C.cane, { x: 0.25, y: 0.02, z: (i - 0.5) * 0.05 });
  }
  return b.build();
}

export interface CaneFarmerGeometrySet {
  readonly material: THREE.MeshStandardMaterial;
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  readonly bundle: THREE.BufferGeometry;
  dispose(): void;
}

export function createCaneFarmerGeometrySet(): CaneFarmerGeometrySet {
  const material = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
  const torso = buildTorsoGeometry();
  const head = buildHeadGeometry();
  const arm = buildArmGeometry();
  const leg = buildLegGeometry();
  const bundle = buildBundleGeometry();
  return {
    material, torso, head, arm, leg, bundle,
    dispose(): void {
      material.dispose();
      torso.dispose();
      head.dispose();
      arm.dispose();
      leg.dispose();
      bundle.dispose();
    }
  };
}
