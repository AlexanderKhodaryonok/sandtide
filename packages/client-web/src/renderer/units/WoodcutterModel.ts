import * as THREE from "three";
import { UnitPartBuilder } from "./UnitGeometry";

const W = {
  shirt: 0xb4532f,
  shirtShade: 0x8c3d22,
  apron: 0x6b4423,
  apronDark: 0x4a2e17,
  belt: 0x3a2415,
  brass: 0xe0ad3c,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  mustache: 0x4a2d1b,
  beard: 0x5c3a22,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  bandana: 0xb8322d,
  bandanaDark: 0x872321,
  trousers: 0x3e3937,
  boot: 0x2e1c12,
  bootDark: 0x1f130d,
  wood: 0xb98a52,
  iron: 0x7f8c99,
  ironDark: 0x3d4854,
  steel: 0xaab4c0
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.76,
  metalness: 0.03
} as const;

/** Local rig layout of the miniature woodcutter; heights are in unscaled worker units. */
export const WOODCUTTER_LAYOUT = {
  hipY: 0.17,
  legX: 0.072,
  armX: 0.158,
  armY: 0.145,
  headY: 0.22,
  handY: -0.178,
  blobRadius: 0.24
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.92;
  b.add(new THREE.CylinderGeometry(0.132, 0.16, 0.08, 11), W.shirtShade, { y: 0.03, sz: zs });
  b.add(new THREE.CylinderGeometry(0.126, 0.142, 0.085, 11), W.shirt, { y: 0.105, sz: zs });
  b.add(new THREE.CylinderGeometry(0.108, 0.13, 0.07, 11), W.shirt, { y: 0.175, sz: zs });
  b.add(new THREE.CylinderGeometry(0.082, 0.105, 0.035, 10), W.shirtShade, { y: 0.215, sz: zs });
  b.add(new THREE.CylinderGeometry(0.064, 0.082, 0.024, 9), W.skinShade, { y: 0.234, sz: zs });
  // Rolled sleeves at the shoulder line.
  b.add(new THREE.CylinderGeometry(0.06, 0.066, 0.036, 8), W.shirtShade, { y: 0.158, z: -0.012 });
  // Leather work apron hanging down the front with a brass buckle.
  b.add(new THREE.BoxGeometry(0.19, 0.19, 0.03), W.apron, { y: 0.105, z: 0.108, rx: 0.05 });
  b.add(new THREE.BoxGeometry(0.15, 0.12, 0.026), W.apronDark, { y: 0.015, z: 0.112, rx: 0.03 });
  b.add(new THREE.CylinderGeometry(0.146, 0.151, 0.032, 11), W.belt, { y: 0.058, sz: zs });
  b.add(new THREE.BoxGeometry(0.052, 0.042, 0.024), W.brass, { x: 0.025, y: 0.058, z: 0.137 });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.028, 0.115, 0.02), W.apronDark, {
      x: side * 0.088, y: 0.185, z: 0.102, rz: side * 0.14
    });
  }
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.105, 11, 8), W.skin, { y: 0.085, z: 0.01, sx: 1.07, sz: 1 });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), W.skinShade, {
    x: 0.105, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), W.skinShade, {
    x: -0.105, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.035, 8, 6), W.nose, { y: 0.072, z: 0.112, sy: 0.95 });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.024, 7, 5), W.eyeWhite, {
      x: side * 0.044, y: 0.112, z: 0.093, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.011, 6, 5), W.pupil, {
      x: side * 0.044, y: 0.112, z: 0.105, sz: 0.45
    });
    b.add(new THREE.BoxGeometry(0.05, 0.012, 0.02), W.mustache, {
      x: side * 0.036, y: 0.135, z: 0.098, rz: side * 0.2
    });
    b.add(new THREE.SphereGeometry(0.036, 7, 5), W.mustache, {
      x: side * 0.046, y: 0.052, z: 0.102, rz: side * 0.35, sx: 1.25, sy: 0.48, sz: 0.5
    });
  }
  // Chunky beard and sideburns.
  b.add(new THREE.SphereGeometry(0.075, 8, 6), W.beard, { y: 0.005, z: 0.055, sy: 0.85, sz: 0.72 });
  b.add(new THREE.SphereGeometry(0.035, 6, 5), W.beard, { x: 0.075, y: 0.045, z: 0.05, sy: 1.1 });
  b.add(new THREE.SphereGeometry(0.035, 6, 5), W.beard, { x: -0.075, y: 0.045, z: 0.05, sy: 1.1 });
  // Red pirate bandana with a knotted tail at the back.
  b.add(new THREE.SphereGeometry(0.108, 10, 7), W.bandana, {
    y: 0.145, z: 0.002, sy: 0.62, sz: 1.02
  });
  b.add(new THREE.CylinderGeometry(0.109, 0.111, 0.026, 10), W.bandanaDark, { y: 0.128, z: 0.002 });
  b.add(new THREE.ConeGeometry(0.035, 0.09, 4), W.bandana, {
    x: -0.108, y: 0.145, z: -0.025, rz: 0.85, sz: 0.45
  });
  b.add(new THREE.ConeGeometry(0.03, 0.075, 4), W.bandanaDark, {
    x: -0.118, y: 0.115, z: -0.055, rz: 1.05, rx: 0.3, sz: 0.4
  });
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.054, 8, 6), W.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.048, 0.052, 0.07, 8), W.shirt, { y: -0.055 });
  b.add(new THREE.CylinderGeometry(0.058, 0.058, 0.025, 8), W.shirtShade, { y: -0.1 });
  b.add(new THREE.CylinderGeometry(0.045, 0.04, 0.075, 8), W.skin, { y: -0.14 });
  b.add(new THREE.CylinderGeometry(0.049, 0.048, 0.03, 8), W.apronDark, { y: -0.16 });
  b.add(new THREE.SphereGeometry(0.048, 8, 6), W.skinShade, { y: -0.18, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.058, 0.062, 0.085, 8), W.trousers, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.064, 0.062, 0.032, 8), W.apronDark, { y: -0.084 });
  b.add(new THREE.CylinderGeometry(0.058, 0.062, 0.07, 8), W.boot, { y: -0.115 });
  b.add(new THREE.SphereGeometry(0.054, 8, 6), W.bootDark, {
    y: -0.145, z: 0.035, sx: 1.05, sy: 0.52, sz: 1.18
  });
  return b.build();
}

/** Hand axe built along local +Y with its grip at the origin. */
function buildAxeGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.015, 0.019, 0.33, 6), W.wood, { y: 0.145 });
  b.add(new THREE.SphereGeometry(0.024, 6, 5), W.wood, { y: 0.315, sy: 0.75 });
  b.add(new THREE.CylinderGeometry(0.023, 0.023, 0.026, 7), W.ironDark, { y: 0.265 });
  b.add(new THREE.BoxGeometry(0.085, 0.08, 0.05), W.steel, { x: 0.022, y: 0.292 });
  b.add(new THREE.ConeGeometry(0.072, 0.155, 4), W.steel, {
    x: 0.085, y: 0.292, rz: -Math.PI / 2, sz: 0.55
  });
  b.add(new THREE.BoxGeometry(0.018, 0.095, 0.042), W.iron, { x: 0.158, y: 0.292 });
  return b.build();
}

export interface WoodcutterGeometrySet {
  readonly material: THREE.MeshStandardMaterial;
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  readonly axe: THREE.BufferGeometry;
  dispose(): void;
}

export function createWoodcutterGeometrySet(): WoodcutterGeometrySet {
  const material = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
  const torso = buildTorsoGeometry();
  const head = buildHeadGeometry();
  const arm = buildArmGeometry();
  const leg = buildLegGeometry();
  const axe = buildAxeGeometry();
  return {
    material, torso, head, arm, leg, axe,
    dispose(): void {
      material.dispose();
      torso.dispose();
      head.dispose();
      arm.dispose();
      leg.dispose();
      axe.dispose();
    }
  };
}
