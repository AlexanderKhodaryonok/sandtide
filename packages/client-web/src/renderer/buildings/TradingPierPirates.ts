import * as THREE from "three";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Shared vertex-coloured material for the two pier workers. */
const WORKER_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff, vertexColors: true, roughness: 0.78, metalness: 0.05, flatShading: true
});

export const PIER_PIRATE_LAYOUT = {
  hipY: 0.2,
  shoulderX: 0.175,
  shoulderY: 0.185,
  upperArmLen: 0.105,
  foreArmLen: 0.105,
  headY: 0.29
} as const;

/** Separable limbs shared by the counter clerk and the crane operator. */
export interface PierPirateRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeftUpper: THREE.Group;
  readonly armLeftFore: THREE.Group;
  readonly armRightUpper: THREE.Group;
  readonly armRightFore: THREE.Group;
}

const CLERK = {
  skin: 0xe6ab7c, skinShade: 0xd08c60, nose: 0xdf9769, blush: 0xdd9375,
  mustache: 0x4c2f1d, eyeWhite: 0xf8fafc, pupil: 0x18212b, mouth: 0x5a2b22,
  shirt: 0xeadfc4, stripe: 0xa85b3d, waistcoat: 0x5a2839, waistcoatDark: 0x3e1b28,
  apron: 0xc48a3f, apronDark: 0x8c5c27, leather: 0x5b3820, pants: 0x2f3b4a,
  boot: 0x2b1e16, bootCuff: 0x4a3121, hat: 0x1e3d3b, hatBand: 0xc99a3f,
  feather: 0xe8d8b0, featherTip: 0x2f8d8a, gold: 0xe8b923, goldDark: 0xb98716,
  ink: 0x1f2a30, rope: 0xc8a56a
} as const;

const OPERATOR = {
  skin: 0xc7885a, skinShade: 0xb27348, nose: 0xcf8a58, blush: 0xb87552,
  bandana: 0x9c2b25, bandanaDark: 0x6c1b18, beard: 0xb8572c, beardDark: 0x8a3b1d,
  shirt: 0xe7ddc6, stripe: 0x29465b, vest: 0x4a3222, vestDark: 0x312015,
  pants: 0x2e3842, boot: 0x291b13, bootCuff: 0x4b3121, rope: 0xc8a56a,
  glove: 0x985a2c, gloveCuff: 0x6b3d1d, gold: 0xe8b923, eyeWhite: 0xf8fafc,
  pupil: 0x141c24, mouth: 0x542a20
} as const;

function tintSphere(
  b: UnitPartBuilder, color: number, radius: number,
  x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0
): void {
  b.add(new THREE.SphereGeometry(radius, 10, 8), color, { x, y, z, sx, sy, sz, rx, ry, rz });
}

function tintBox(
  b: UnitPartBuilder, color: number, w: number, h: number, d: number,
  x: number, y: number, z: number, rx = 0, ry = 0, rz = 0
): void {
  b.add(new THREE.BoxGeometry(w, h, d), color, { x, y, z, rx, ry, rz });
}

function tintCyl(
  b: UnitPartBuilder, color: number, rTop: number, rBottom: number, height: number,
  segments: number, x: number, y: number, z: number,
  rx = 0, ry = 0, rz = 0, sx = 1, sz = 1
): void {
  b.add(new THREE.CylinderGeometry(rTop, rBottom, height, segments), color, {
    x, y, z, rx, ry, rz, sx, sz
  });
}

function tintTorus(
  b: UnitPartBuilder, color: number, radius: number, tube: number,
  x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1
): void {
  b.add(new THREE.TorusGeometry(radius, tube, 6, 12), color, { x, y, z, rx, ry, rz, sx, sy });
}

// ---- Merchant / port clerk -------------------------------------------------

function buildClerkLower(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  for (const side of [-1, 1]) {
    const x = side * 0.078;
    tintCyl(b, CLERK.pants, 0.06, 0.068, 0.15, 8, x, 0.135, 0);
    tintCyl(b, CLERK.bootCuff, 0.068, 0.072, 0.034, 8, x, 0.085, 0);
    tintBox(b, CLERK.boot, 0.088, 0.07, 0.14, x, 0.035, 0.025, 0, side * 0.08, 0);
    tintSphere(b, CLERK.boot, 0.052, x, 0.04, 0.09, 1, 0.72, 1.15);
  }
  tintSphere(b, CLERK.pants, 0.132, 0, 0.2, 0, 1.12, 0.62, 0.85);
  tintCyl(b, CLERK.leather, 0.148, 0.152, 0.04, 12, 0, 0.215, 0, 0, 0, 0, 1, 0.86);
  tintBox(b, CLERK.gold, 0.055, 0.045, 0.022, 0, 0.215, 0.122);
  // Coin purse and tally sticks hanging from the belt.
  tintSphere(b, CLERK.leather, 0.054, -0.153, 0.155, 0.02, 0.82, 1, 0.72);
  tintSphere(b, CLERK.gold, 0.024, -0.158, 0.172, 0.062, 1, 1, 0.5);
  tintCyl(b, CLERK.rope, 0.015, 0.018, 0.045, 6, -0.153, 0.197, 0.02);
  return b.build();
}

function buildClerkTorso(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  // Striped shirt with a paunch.
  tintCyl(b, CLERK.shirt, 0.138, 0.13, 0.055, 12, 0, 0.045, 0, 0, 0, 0, 1.04, 0.92);
  tintCyl(b, CLERK.stripe, 0.146, 0.138, 0.036, 12, 0, 0.087, 0, 0, 0, 0, 1.04, 0.92);
  tintCyl(b, CLERK.shirt, 0.15, 0.146, 0.045, 12, 0, 0.13, 0, 0, 0, 0, 1.04, 0.92);
  tintCyl(b, CLERK.stripe, 0.142, 0.15, 0.034, 12, 0, 0.17, 0, 0, 0, 0, 1.04, 0.92);
  tintCyl(b, CLERK.shirt, 0.118, 0.142, 0.038, 12, 0, 0.207, 0, 0, 0, 0, 1.04, 0.92);

  // Waistcoat back, side panels and lapels.
  tintBox(b, CLERK.waistcoat, 0.27, 0.21, 0.075, 0, 0.14, -0.085, 0.04, 0, 0);
  for (const side of [-1, 1]) {
    tintBox(b, CLERK.waistcoat, 0.07, 0.205, 0.15, side * 0.14, 0.14, -0.005, 0, 0, side * 0.05);
    tintBox(b, CLERK.waistcoatDark, 0.062, 0.095, 0.036, side * 0.108, 0.192, 0.104, 0.05, side * 0.25, side * 0.3);
    tintSphere(b, CLERK.gold, 0.015, side * 0.062, 0.165, 0.142);
    tintSphere(b, CLERK.gold, 0.015, side * 0.062, 0.125, 0.146);
  }

  // Heavy leather apron, chest badge, pocket and gold chain.
  tintBox(b, CLERK.apron, 0.255, 0.27, 0.036, 0, 0.115, 0.128, -0.06, 0, 0.02);
  tintBox(b, CLERK.apronDark, 0.235, 0.036, 0.04, 0, 0.244, 0.135, -0.06, 0, 0.012);
  for (const side of [-1, 1]) {
    tintBox(b, CLERK.apronDark, 0.03, 0.17, 0.026, side * 0.085, 0.27, 0.063, -0.48, 0, side * -0.28);
  }
  tintBox(b, CLERK.apronDark, 0.11, 0.078, 0.024, 0, 0.042, 0.154, -0.06, 0, 0.03);
  tintBox(b, CLERK.apron, 0.085, 0.05, 0.022, 0, 0.05, 0.162, -0.06, 0, 0.03);
  tintCyl(b, CLERK.gold, 0.034, 0.034, 0.026, 12, 0, 0.192, 0.146, Math.PI / 2, 0, 0);
  tintCyl(b, CLERK.goldDark, 0.021, 0.021, 0.014, 10, 0, 0.192, 0.165, Math.PI / 2, 0, 0);
  tintBox(b, CLERK.gold, 0.062, 0.012, 0.014, 0.078, 0.156, 0.151, 0, 0, -0.36);
  tintBox(b, CLERK.gold, 0.05, 0.012, 0.014, 0.121, 0.127, 0.146, 0, 0, -0.58);
  // Ink vial tucked behind the apron pocket.
  tintCyl(b, CLERK.ink, 0.02, 0.024, 0.055, 7, -0.13, 0.09, 0.145);
  tintCyl(b, CLERK.apron, 0.013, 0.013, 0.022, 6, -0.13, 0.126, 0.145);
  return b.build();
}

function buildClerkTorsoArms(): { upper: THREE.BufferGeometry; foreLeft: THREE.BufferGeometry; foreRight: THREE.BufferGeometry } {
  const upper = new UnitPartBuilder();
  tintSphere(upper, CLERK.shirt, 0.054, 0, 0, 0, 1, 0.95, 1);
  tintCyl(upper, CLERK.shirt, 0.046, 0.039, 0.09, 8, 0, -0.055, 0);
  tintCyl(upper, CLERK.stripe, 0.048, 0.047, 0.015, 8, 0, -0.036, 0);
  tintCyl(upper, CLERK.stripe, 0.043, 0.041, 0.014, 8, 0, -0.082, 0);
  const upperGeo = upper.build();

  const makeFore = (withQuill: boolean): THREE.BufferGeometry => {
    const b = new UnitPartBuilder();
    tintSphere(b, CLERK.shirt, 0.04, 0, 0, 0);
    tintCyl(b, CLERK.stripe, 0.043, 0.043, 0.028, 8, 0, -0.022, 0);
    tintCyl(b, CLERK.shirt, 0.038, 0.032, 0.065, 8, 0, -0.064, 0);
    tintCyl(b, CLERK.stripe, 0.034, 0.033, 0.012, 8, 0, -0.084, 0);
    tintSphere(b, CLERK.skin, 0.036, 0, -0.115, 0.005, 1.05, 0.95, 0.95);
    tintSphere(b, CLERK.skinShade, 0.017, 0.025, -0.11, 0.025, 1, 1, 0.9);
    if (withQuill) {
      // Long goose-feather quill held in the right hand.
      tintCyl(b, CLERK.feather, 0.006, 0.004, 0.17, 6, 0.02, -0.145, 0.034, 0.55, 0, -0.32);
      tintSphere(b, CLERK.feather, 0.03, 0.054, -0.062, 0.068, 0.42, 1.9, 0.24, 0.55, 0, -0.35);
      tintCyl(b, CLERK.featherTip, 0.018, 0.021, 0.055, 6, 0.068, -0.028, 0.085, 0.55, 0, -0.4);
      tintSphere(b, CLERK.ink, 0.009, 0.008, -0.224, 0.002, 1, 1, 1);
    }
    return b.build();
  };
  return { upper: upperGeo, foreLeft: makeFore(false), foreRight: makeFore(true) };
}

function buildClerkHead(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  tintCyl(b, CLERK.skinShade, 0.052, 0.058, 0.06, 8, 0, 0.025, 0);
  tintSphere(b, CLERK.skin, 0.105, 0, 0.125, 0, 1.04, 0.98, 0.95);
  for (const side of [-1, 1]) {
    tintSphere(b, CLERK.skinShade, 0.033, side * 0.109, 0.115, -0.006, 0.6, 1, 0.9);
    tintSphere(b, CLERK.blush, 0.043, side * 0.056, 0.084, 0.074, 1, 0.74, 0.55);
    tintSphere(b, CLERK.eyeWhite, 0.025, side * 0.043, 0.141, 0.086, 1, 1, 0.5);
    tintSphere(b, CLERK.pupil, 0.011, side * 0.043, 0.141, 0.101, 1, 1, 0.5);
    tintBox(b, CLERK.mustache, 0.056, 0.013, 0.02, side * 0.045, 0.169, 0.089, 0, 0, side * 0.2);
    // Round brass spectacles.
    tintTorus(b, CLERK.gold, 0.037, 0.0065, side * 0.043, 0.141, 0.108, 0, 0, 0);
    tintBox(b, CLERK.gold, 0.014, 0.009, 0.08, side * 0.081, 0.146, 0.066, 0, side * 0.34, side * 0.04);
  }
  tintBox(b, CLERK.gold, 0.027, 0.007, 0.01, 0, 0.143, 0.117);
  tintSphere(b, CLERK.nose, 0.038, 0, 0.107, 0.101, 1, 1.04, 1.15);
  tintSphere(b, CLERK.mouth, 0.028, 0, 0.058, 0.093, 1.2, 0.46, 0.4);
  // Big curled moustache and a small pointed goatee.
  for (const side of [-1, 1]) {
    tintSphere(b, CLERK.mustache, 0.046, side * 0.043, 0.072, 0.101, 1.35, 0.42, 0.5);
    tintSphere(b, CLERK.mustache, 0.022, side * 0.093, 0.084, 0.09, 1, 1, 0.55);
    tintSphere(b, CLERK.mustache, 0.016, side * 0.112, 0.1, 0.083, 1, 1, 0.55);
  }
  tintSphere(b, CLERK.mustache, 0.03, 0, 0.018, 0.074, 0.78, 1.4, 0.66);

  // Wide-brimmed tarred hat with a gold coin pinned to the band and a plume.
  tintCyl(b, CLERK.hat, 0.205, 0.215, 0.026, 9, 0, 0.228, 0, 0.05, 0.1, -0.06);
  tintCyl(b, CLERK.hat, 0.1, 0.112, 0.085, 9, 0, 0.279, 0, -0.04, 0, 0.03);
  tintCyl(b, CLERK.hatBand, 0.113, 0.115, 0.032, 9, 0, 0.247, 0, -0.04, 0, 0.03);
  tintSphere(b, CLERK.hat, 0.096, 0, 0.321, 0, 1, 0.35, 1);
  tintCyl(b, CLERK.gold, 0.029, 0.029, 0.014, 10, 0, 0.252, 0.118, Math.PI / 2 + 0.04, 0, 0);
  b.add(new THREE.ConeGeometry(0.042, 0.22, 5), CLERK.feather, {
    x: -0.15, y: 0.36, z: 0.0, rz: 0.65, rx: 0.1
  });
  b.add(new THREE.ConeGeometry(0.026, 0.11, 5), CLERK.featherTip, {
    x: -0.2, y: 0.445, z: 0.005, rz: 0.62, rx: 0.1
  });
  return b.build();
}

// ---- Crane operator --------------------------------------------------------

function buildOperatorLower(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  for (const side of [-1, 1]) {
    const x = side * 0.088;
    tintCyl(b, OPERATOR.pants, 0.062, 0.072, 0.16, 8, x, 0.135, 0);
    tintCyl(b, OPERATOR.bootCuff, 0.073, 0.078, 0.038, 8, x, 0.078, 0);
    tintBox(b, OPERATOR.boot, 0.092, 0.07, 0.15, x, 0.035, 0.025, 0, side * 0.1, 0);
    tintSphere(b, OPERATOR.boot, 0.056, x, 0.04, 0.095, 1, 0.72, 1.15);
    tintSphere(b, OPERATOR.pants, 0.06, x, 0.18, -0.015, 1.05, 0.65, 0.95);
  }
  tintSphere(b, OPERATOR.pants, 0.138, 0, 0.2, 0, 1.14, 0.65, 0.85);
  tintCyl(b, OPERATOR.rope, 0.15, 0.154, 0.05, 12, 0, 0.213, 0, 0, 0, 0, 1, 0.86);
  tintBox(b, OPERATOR.gold, 0.062, 0.052, 0.024, 0, 0.213, 0.122);
  tintCyl(b, OPERATOR.gold, 0.026, 0.026, 0.014, 8, 0, 0.213, 0.136, Math.PI / 2, 0, 0);
  // Coil of spare rope hanging from the belt.
  tintTorus(b, OPERATOR.rope, 0.06, 0.016, -0.158, 0.14, 0.015, 0, Math.PI / 2, 0, 0.75, 1.1);
  tintTorus(b, OPERATOR.beardDark, 0.052, 0.014, -0.16, 0.14, 0.03, 0, Math.PI / 2, 0, 0.75, 1.1);
  return b.build();
}

function buildOperatorTorso(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  // Broad striped shirt, slightly barrel-chested.
  tintCyl(b, OPERATOR.stripe, 0.128, 0.122, 0.05, 12, 0, 0.032, 0, 0, 0, 0, 1.04, 0.82);
  tintCyl(b, OPERATOR.shirt, 0.138, 0.128, 0.044, 12, 0, 0.076, 0, 0, 0, 0, 1.04, 0.82);
  tintCyl(b, OPERATOR.stripe, 0.148, 0.138, 0.046, 12, 0, 0.12, 0, 0, 0, 0, 1.04, 0.82);
  tintCyl(b, OPERATOR.shirt, 0.158, 0.148, 0.044, 12, 0, 0.163, 0, 0, 0, 0, 1.04, 0.82);
  tintCyl(b, OPERATOR.stripe, 0.154, 0.158, 0.04, 12, 0, 0.203, 0, 0, 0, 0, 1.04, 0.82);
  tintSphere(b, OPERATOR.shirt, 0.12, 0, 0.218, 0, 1.32, 0.34, 0.84);

  // Open leather vest, shoulder straps and collar.
  tintBox(b, OPERATOR.vest, 0.275, 0.215, 0.075, 0, 0.135, -0.078, 0.04, 0, 0);
  for (const side of [-1, 1]) {
    tintBox(b, OPERATOR.vest, 0.062, 0.205, 0.15, side * 0.142, 0.135, -0.002, 0, 0, side * 0.05);
    tintBox(b, OPERATOR.vestDark, 0.072, 0.1, 0.036, side * 0.098, 0.192, 0.101, 0.05, side * 0.24, side * 0.31);
    tintBox(b, OPERATOR.vestDark, 0.048, 0.075, 0.13, side * 0.108, 0.232, -0.005, 0, 0, side * 0.06);
  }
  // Chest hair at the open collar.
  for (const x of [-0.025, 0, 0.025]) {
    tintSphere(b, OPERATOR.beard, 0.024, x, 0.218, 0.108 - Math.abs(x) * 0.4, 0.8, 1, 0.5);
  }

  // Rope coil slung diagonally across the chest.
  tintTorus(b, OPERATOR.rope, 0.108, 0.024, 0.016, 0.125, 0.132, 0.07, 0, -0.62, 0.95, 1.38);
  tintTorus(b, OPERATOR.rope, 0.094, 0.021, 0.036, 0.125, 0.152, 0.07, 0, -0.56, 0.95, 1.38);
  tintTorus(b, OPERATOR.beardDark, 0.1, 0.013, 0.026, 0.125, 0.143, 0.07, 0, -0.6, 0.95, 1.38);

  // Bosun's whistle on a cord.
  tintBox(b, OPERATOR.rope, 0.014, 0.14, 0.014, 0.05, 0.195, 0.124, 0.3, 0, 0.32);
  tintBox(b, OPERATOR.rope, 0.014, 0.14, 0.014, -0.05, 0.195, 0.124, 0.3, 0, -0.32);
  tintCyl(b, OPERATOR.gold, 0.021, 0.026, 0.055, 7, 0, 0.13, 0.145, 0, 0, Math.PI / 2);
  tintBox(b, OPERATOR.gold, 0.045, 0.018, 0.024, -0.035, 0.133, 0.145, 0, 0, 0.1);
  tintSphere(b, OPERATOR.vestDark, 0.022, 0.032, 0.134, 0.145, 1, 1, 1);
  return b.build();
}

function buildOperatorHead(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  tintCyl(b, OPERATOR.skinShade, 0.058, 0.066, 0.065, 8, 0, 0.03, 0);
  tintSphere(b, OPERATOR.skin, 0.11, 0, 0.13, 0, 1.03, 1.0, 0.96);
  for (const side of [-1, 1]) {
    tintSphere(b, OPERATOR.skinShade, 0.036, side * 0.114, 0.125, -0.004, 0.62, 1, 0.9);
    tintSphere(b, OPERATOR.blush, 0.046, side * 0.058, 0.095, 0.08, 1, 0.72, 0.52);
    tintSphere(b, OPERATOR.eyeWhite, 0.027, side * 0.045, 0.155, 0.09, 1, 0.95, 0.5);
    tintSphere(b, OPERATOR.pupil, 0.011, side * 0.045, 0.152, 0.106, 1, 1, 0.5);
    tintBox(b, OPERATOR.beardDark, 0.068, 0.022, 0.026, side * 0.048, 0.188, 0.092, 0, 0, side * 0.24);
    // Mutton chops merging into the beard.
    tintSphere(b, OPERATOR.beard, 0.056, side * 0.088, 0.092, 0.05, 0.76, 1.35, 0.8);
    tintSphere(b, OPERATOR.beardDark, 0.04, side * 0.1, 0.055, 0.018, 0.7, 1.25, 0.72);
  }
  tintSphere(b, OPERATOR.nose, 0.044, 0, 0.123, 0.11, 1.05, 0.98, 1.16);
  // Huge auburn beard with a long forked point.
  tintSphere(b, OPERATOR.beard, 0.125, 0, 0.06, 0.078, 1.02, 0.92, 0.76);
  tintSphere(b, OPERATOR.beard, 0.085, 0, 0.002, 0.098, 0.88, 1.25, 0.68);
  tintSphere(b, OPERATOR.beardDark, 0.06, 0, -0.058, 0.105, 0.72, 1.25, 0.62);
  for (const side of [-1, 1]) {
    tintSphere(b, OPERATOR.beard, 0.058, side * 0.047, 0.086, 0.128, 1.35, 0.42, 0.45);
    tintSphere(b, OPERATOR.beard, 0.026, side * 0.1, 0.1, 0.11, 1, 1, 0.5);
  }
  tintSphere(b, OPERATOR.mouth, 0.028, 0, 0.068, 0.139, 1.25, 0.4, 0.4);

  // Red bandana with rolled rim, knot and trailing tails.
  b.add(new THREE.SphereGeometry(0.114, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.58), OPERATOR.bandana, {
    x: 0, y: 0.166, z: -0.004, sx: 1.04, sy: 0.95, sz: 1.02
  });
  tintCyl(b, OPERATOR.bandanaDark, 0.117, 0.12, 0.03, 10, 0, 0.178, -0.004, 0.04, 0, -0.03);
  tintSphere(b, OPERATOR.bandanaDark, 0.04, -0.095, 0.185, -0.07, 1, 1, 1);
  tintBox(b, OPERATOR.bandana, 0.036, 0.12, 0.026, -0.125, 0.12, -0.095, 0.25, 0.2, 0.42);
  tintBox(b, OPERATOR.bandanaDark, 0.03, 0.09, 0.024, -0.16, 0.14, -0.07, -0.1, 0.3, 0.75);
  // Gold hoop earring on the left ear.
  tintTorus(b, OPERATOR.gold, 0.026, 0.007, 0.122, 0.092, 0.006, 0, Math.PI / 2, 0);
  return b.build();
}

function buildOperatorArms(): { upper: THREE.BufferGeometry; foreLeft: THREE.BufferGeometry; foreRight: THREE.BufferGeometry } {
  const upper = new UnitPartBuilder();
  tintSphere(upper, OPERATOR.shirt, 0.061, 0, 0, 0, 1, 0.95, 1);
  tintCyl(upper, OPERATOR.shirt, 0.054, 0.047, 0.095, 8, 0, -0.055, 0);
  tintCyl(upper, OPERATOR.stripe, 0.056, 0.055, 0.015, 8, 0, -0.034, 0);
  tintCyl(upper, OPERATOR.stripe, 0.051, 0.049, 0.015, 8, 0, -0.074, 0);
  tintCyl(upper, OPERATOR.shirt, 0.058, 0.058, 0.032, 8, 0, -0.1, 0);
  const upperGeo = upper.build();

  const makeFore = (handSide: number): THREE.BufferGeometry => {
    const b = new UnitPartBuilder();
    tintSphere(b, OPERATOR.skin, 0.047, 0, 0, 0, 1, 0.95, 1);
    tintCyl(b, OPERATOR.skin, 0.046, 0.036, 0.1, 8, 0, -0.055, 0);
    tintSphere(b, OPERATOR.skinShade, 0.048, 0, -0.03, 0.01, 1, 1.15, 0.95);
    tintCyl(b, OPERATOR.gloveCuff, 0.052, 0.047, 0.036, 8, 0, -0.096, 0);
    tintSphere(b, OPERATOR.glove, 0.048, 0, -0.127, 0.006, 1.02, 0.95, 1.0);
    tintSphere(b, OPERATOR.glove, 0.022, handSide * 0.032, -0.12, 0.03, 1, 1, 0.9);
    return b.build();
  };
  return { upper: upperGeo, foreLeft: makeFore(1), foreRight: makeFore(-1) };
}

function buildRig(
  lower: THREE.BufferGeometry, torso: THREE.BufferGeometry, head: THREE.BufferGeometry,
  upper: THREE.BufferGeometry, foreLeft: THREE.BufferGeometry, foreRight: THREE.BufferGeometry,
  shoulderX: number = PIER_PIRATE_LAYOUT.shoulderX
): PierPirateRig {
  const L = PIER_PIRATE_LAYOUT;
  const root = new THREE.Group();
  root.rotation.order = "YXZ";
  root.add(new THREE.Mesh(lower, WORKER_MATERIAL));

  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = L.hipY;
  root.add(torsoGroup);
  torsoGroup.add(new THREE.Mesh(torso, WORKER_MATERIAL));

  const headGroup = new THREE.Group();
  headGroup.position.set(0, L.headY, 0.005);
  torsoGroup.add(headGroup);
  headGroup.add(new THREE.Mesh(head, WORKER_MATERIAL));

  const armLeftUpper = new THREE.Group();
  armLeftUpper.position.set(shoulderX, L.shoulderY, 0);
  torsoGroup.add(armLeftUpper);
  armLeftUpper.add(new THREE.Mesh(upper, WORKER_MATERIAL));
  const armLeftFore = new THREE.Group();
  armLeftFore.position.y = -L.upperArmLen;
  armLeftUpper.add(armLeftFore);
  armLeftFore.add(new THREE.Mesh(foreLeft, WORKER_MATERIAL));

  const armRightUpper = new THREE.Group();
  armRightUpper.position.set(-shoulderX, L.shoulderY, 0);
  torsoGroup.add(armRightUpper);
  armRightUpper.add(new THREE.Mesh(upper, WORKER_MATERIAL));
  const armRightFore = new THREE.Group();
  armRightFore.position.y = -L.upperArmLen;
  armRightUpper.add(armRightFore);
  armRightFore.add(new THREE.Mesh(foreRight, WORKER_MATERIAL));

  return { root, torso: torsoGroup, head: headGroup, armLeftUpper, armLeftFore, armRightUpper, armRightFore };
}

/** Stocky port clerk behind the trading counter; the right hand carries a quill. */
export function createPortClerkRig(): PierPirateRig {
  const arms = buildClerkTorsoArms();
  return buildRig(
    buildClerkLower(), buildClerkTorso(), buildClerkHead(),
    arms.upper, arms.foreLeft, arms.foreRight, 0.18
  );
}

/** Brawny crane operator in a red bandana, leather vest and heavy work gloves. */
export function createCraneOperatorRig(): PierPirateRig {
  const arms = buildOperatorArms();
  return buildRig(
    buildOperatorLower(), buildOperatorTorso(), buildOperatorHead(),
    arms.upper, arms.foreLeft, arms.foreRight, 0.195
  );
}
