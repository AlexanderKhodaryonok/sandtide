import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Local rig layout of the bakery pirate, in world cells before the model scale. */
export const BAKERY_BAKER_LAYOUT = {
  hipY: 0.17,
  legX: 0.082,
  headY: 0.275,
  headZ: 0.008,
  shoulderX: 0.183,
  shoulderY: 0.252,
  upperArmLen: 0.105,
  handY: 0.12,
  knotX: -0.11,
  knotY: 0.196,
  knotZ: -0.078
} as const;

const P = {
  shirt: 0xf1e4c8,
  stripe: 0x2f7f8f,
  shirtShade: 0xcbb895,
  apron: 0x7b4525,
  apronDark: 0x57301c,
  patch: 0xb98552,
  belt: 0x3b2a1e,
  brass: 0xe8b923,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20,
  skin: 0xe9a77c,
  skinShade: 0xd38f67,
  nose: 0xdf8e69,
  mustache: 0x4a2d1b,
  eyeWhite: 0xfffbef,
  pupil: 0x14181f,
  flour: 0xf7eedb,
  flourShade: 0xdfd0b5,
  navy: 0x26364d,
  boot: 0x3b2a1e,
  bootCuff: 0x6b4423,
  wood: 0x9a642f,
  woodDark: 0x6b4423,
  woodPale: 0xd4a15d,
  patchMetal: 0x64748b
} as const;

const MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.8,
  metalness: 0.03
});

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.9;
  const bands = [
    { y: 0.025, h: 0.064, top: 0.177, bottom: 0.158, color: P.shirt },
    { y: 0.086, h: 0.062, top: 0.188, bottom: 0.177, color: P.stripe },
    { y: 0.145, h: 0.06, top: 0.196, bottom: 0.188, color: P.shirt },
    { y: 0.204, h: 0.062, top: 0.173, bottom: 0.196, color: P.stripe },
    { y: 0.257, h: 0.048, top: 0.146, bottom: 0.166, color: P.shirtShade }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.152, 0.136, 0.032, 12, 1), P.navy, { y: -0.004, sz: zs });

  // Bulky leather apron: belly-hugging skirt, bib, crossed straps, pocket and flour marks.
  b.add(new RoundedBoxGeometry(0.27, 0.285, 0.035, 2, 0.02), P.apron, {
    y: 0.035, z: 0.165, rx: -0.035
  });
  b.add(new RoundedBoxGeometry(0.18, 0.14, 0.034, 2, 0.018), P.apron, {
    y: 0.218, z: 0.153, rx: 0.08
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.03, 0.17, 0.026), P.apronDark, {
      x: side * 0.083, y: 0.286, z: 0.124, rx: -0.3, rz: side * 0.12
    });
  }
  b.add(new THREE.BoxGeometry(0.11, 0.082, 0.022), P.apronDark, { y: 0.012, z: 0.194 });
  b.add(new THREE.BoxGeometry(0.112, 0.016, 0.026), P.belt, { y: 0.054, z: 0.195 });
  b.add(new THREE.BoxGeometry(0.065, 0.05, 0.022), P.patch, {
    x: -0.062, y: 0.092, z: 0.189, rz: -0.22
  });
  b.add(new THREE.SphereGeometry(0.036, 7, 5), P.flour, {
    x: 0.062, y: 0.11, z: 0.186, sx: 1.35, sy: 0.78, sz: 0.22
  });
  b.add(new THREE.SphereGeometry(0.024, 6, 4), P.flourShade, {
    x: 0.102, y: 0.16, z: 0.18, sx: 1.1, sy: 0.8, sz: 0.2
  });

  // Wide belt, oversized brass buckle, sash tail and a cluttered hip pouch.
  b.add(new THREE.CylinderGeometry(0.19, 0.186, 0.046, 12, 1), P.belt, {
    y: 0.034, sz: zs * 1.01
  });
  b.add(new THREE.BoxGeometry(0.068, 0.057, 0.028), P.brass, { y: 0.036, z: 0.186 });
  b.add(new THREE.BoxGeometry(0.032, 0.025, 0.032), P.belt, { y: 0.036, z: 0.193 });
  b.add(new THREE.BoxGeometry(0.075, 0.095, 0.062), P.apronDark, {
    x: 0.168, y: 0.008, z: 0.028, rz: -0.09
  });
  b.add(new THREE.BoxGeometry(0.042, 0.14, 0.022), P.bandana, {
    x: -0.166, y: -0.024, z: 0.03, rz: -0.15
  });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.132, 12, 9), P.skin, {
    y: 0.115, z: 0.012, sx: 1.05, sy: 0.98, sz: 1
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.034, 7, 5), P.skinShade, {
      x: side * 0.137, y: 0.113, z: 0.006, sx: 0.55, sy: 1, sz: 0.8
    });
    b.add(new THREE.SphereGeometry(0.028, 8, 6), P.eyeWhite, {
      x: side * 0.05, y: 0.142, z: 0.119, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.012, 6, 5), P.pupil, {
      x: side * 0.05, y: 0.142, z: 0.132, sz: 0.45
    });
    b.add(new THREE.BoxGeometry(0.058, 0.019, 0.02), P.mustache, {
      x: side * 0.052, y: 0.173, z: 0.118, rz: -side * 0.18
    });
  }
  // Flour smear on the cheek and a big bulbous nose.
  b.add(new THREE.SphereGeometry(0.035, 7, 5), P.flour, {
    x: -0.074, y: 0.08, z: 0.112, sx: 1.1, sy: 0.72, sz: 0.22
  });
  b.add(new THREE.SphereGeometry(0.041, 8, 6), P.nose, {
    y: 0.098, z: 0.13, sy: 0.95, sz: 1.08
  });
  b.add(new THREE.SphereGeometry(0.034, 7, 5), P.mustache, {
    y: 0.046, z: 0.125, sx: 1.28, sy: 0.55, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.022, 0.018, 0.012), P.brass, {
    x: 0.02, y: 0.051, z: 0.139, rz: 0.1
  });
  // Huge curled moustache, the pirate's most readable facial feature.
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.042, 8, 5), P.mustache, {
      x: side * 0.04, y: 0.07, z: 0.132, rz: side * 0.38, sx: 1.18, sy: 0.48, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.031, 7, 5), P.mustache, {
      x: side * 0.095, y: 0.055, z: 0.112, rz: side * 0.76, sx: 1.16, sy: 0.4, sz: 0.42
    });
  }
  // Red bandana wrapped tight under the hat, with a knot peeking out at the back.
  b.add(new THREE.SphereGeometry(0.143, 12, 6, 0, Math.PI * 2, 0, 1.15), P.bandana, {
    y: 0.136, z: 0.008, sx: 1.055, sy: 0.82, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.138, 0.022, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    y: 0.166, z: 0.008, rx: -0.06
  });
  b.add(new THREE.SphereGeometry(0.045, 7, 5), P.bandanaDark, {
    x: -0.108, y: 0.18, z: -0.075, sx: 0.9, sy: 0.85, sz: 0.8
  });

  // Enormous flour-dusted toque flopped over to one side: the silhouette anchor.
  b.add(new THREE.CylinderGeometry(0.127, 0.118, 0.072, 12, 1), P.flourShade, {
    x: 0.014, y: 0.23, z: 0.002, rx: -0.05, rz: -0.16
  });
  b.add(new THREE.TorusGeometry(0.12, 0.021, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    x: 0.014, y: 0.264, z: 0.006, rz: -0.16
  });
  b.add(new THREE.SphereGeometry(0.136, 11, 8), P.flour, {
    x: 0.028, y: 0.326, z: 0.012, sx: 1.12, sy: 0.88, sz: 1.04, rz: -0.22
  });
  b.add(new THREE.SphereGeometry(0.112, 10, 7), P.flour, {
    x: -0.046, y: 0.35, z: 0.015, sx: 1, sy: 0.86, sz: 0.96, rz: -0.24
  });
  b.add(new THREE.SphereGeometry(0.106, 10, 7), P.flourShade, {
    x: 0.116, y: 0.354, z: -0.006, sx: 0.88, sy: 0.86, sz: 0.9, rz: 0.1
  });
  b.add(new THREE.SphereGeometry(0.048, 7, 5), P.flourShade, {
    x: 0.07, y: 0.306, z: 0.118, sx: 0.95, sy: 0.86, sz: 0.5
  });
  b.add(new THREE.SphereGeometry(0.026, 6, 4), P.flourShade, {
    x: -0.012, y: 0.402, z: 0.032, sx: 1, sy: 0.75, sz: 0.9
  });
  return b.build();
}

function buildTailsGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const long = new THREE.ConeGeometry(0.05, 0.17, 4);
  long.translate(0, 0.085, 0);
  long.rotateY(Math.PI / 4);
  long.rotateX(Math.PI + 1.0);
  long.scale(0.68, 1, 1);
  b.add(long, P.bandana);
  const short = new THREE.ConeGeometry(0.045, 0.13, 4);
  short.translate(0, 0.065, 0);
  short.rotateY(Math.PI / 4);
  short.rotateX(Math.PI + 1.22);
  short.rotateY(-0.4);
  short.scale(0.68, 1, 1);
  b.add(short, P.bandanaDark);
  return b.build();
}

function buildUpperArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.064, 8, 6), P.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.062, 0.058, 0.07, 8, 1), P.stripe, { y: -0.058 });
  b.add(new THREE.CylinderGeometry(0.06, 0.06, 0.032, 8, 1), P.shirt, { y: -0.1 });
  return b.build();
}

function buildForearmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.046, 0.054, 0.072, 8, 1), P.shirt, { y: -0.036 });
  b.add(new THREE.CylinderGeometry(0.058, 0.053, 0.026, 8, 1), P.shirtShade, { y: -0.08 });
  b.add(new THREE.CylinderGeometry(0.046, 0.05, 0.06, 8, 1), P.skin, { y: -0.112 });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), P.skinShade, { y: -0.146, sy: 0.95 });
  b.add(new THREE.SphereGeometry(0.03, 6, 4), P.flour, {
    y: -0.11, z: 0.042, sx: 1.3, sy: 0.6, sz: 0.28
  });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.062, 0.068, 0.082, 8, 1), P.navy, { y: -0.041 });
  b.add(new THREE.CylinderGeometry(0.073, 0.073, 0.026, 8, 1), P.bootCuff, { y: -0.084 });
  b.add(new THREE.CylinderGeometry(0.064, 0.071, 0.066, 8, 1), P.boot, { y: -0.12 });
  b.add(new THREE.SphereGeometry(0.057, 8, 6), P.boot, {
    y: -0.137, z: 0.036, sx: 1.05, sy: 0.5, sz: 1
  });
  return b.build();
}

function buildPeelGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  // Long oven peel: handle at the hand, broad worn paddle far down the shaft.
  b.add(new THREE.SphereGeometry(0.024, 7, 5), P.brass, { y: 0.065 });
  b.add(new THREE.CylinderGeometry(0.018, 0.022, 0.38, 7, 1), P.wood, { y: -0.15 });
  b.add(new THREE.CylinderGeometry(0.027, 0.027, 0.07, 7, 1), P.apronDark, { y: 0.02 });
  b.add(new RoundedBoxGeometry(0.22, 0.29, 0.036, 2, 0.055), P.woodPale, {
    y: -0.47, z: 0
  });
  b.add(new THREE.BoxGeometry(0.18, 0.025, 0.042), P.woodDark, { y: -0.335 });
  b.add(new THREE.CylinderGeometry(0.012, 0.012, 0.024, 6, 1), P.patchMetal, {
    x: 0.074, y: -0.49, z: 0.025, rz: 0.2
  });
  b.add(new THREE.SphereGeometry(0.062, 7, 5), P.flour, {
    x: -0.025, y: -0.47, z: 0.024, sx: 1.15, sy: 1.35, sz: 0.14
  });
  return b.build();
}

const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const TAILS_GEO = buildTailsGeometry();
const UPPER_ARM_GEO = buildUpperArmGeometry();
const FOREARM_GEO = buildForearmGeometry();
const LEG_GEO = buildLegGeometry();
const PEEL_GEO = buildPeelGeometry();

export interface BakeryBakerRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly tails: THREE.Group;
  readonly armLeftUpper: THREE.Group;
  readonly armLeftFore: THREE.Group;
  readonly armRightUpper: THREE.Group;
  readonly armRightFore: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
  readonly tool: THREE.Group;
}

/** Builds the bakery's stocky, flour-dusted pirate baker with an oversized peel. */
export function createBakeryBakerRig(): BakeryBakerRig {
  const L = BAKERY_BAKER_LAYOUT;
  const root = new THREE.Group();
  root.rotation.order = "YXZ";

  const torso = new THREE.Group();
  torso.position.y = L.hipY;
  root.add(torso);
  torso.add(new THREE.Mesh(TORSO_GEO, MATERIAL));

  const head = new THREE.Group();
  head.position.set(0, L.headY, L.headZ);
  torso.add(head);
  head.add(new THREE.Mesh(HEAD_GEO, MATERIAL));

  const tails = new THREE.Group();
  tails.position.set(L.knotX, L.knotY - L.headY, L.knotZ - L.headZ);
  head.add(tails);
  tails.add(new THREE.Mesh(TAILS_GEO, MATERIAL));

  const armLeftUpper = new THREE.Group();
  armLeftUpper.position.set(L.shoulderX, L.shoulderY, 0);
  torso.add(armLeftUpper);
  armLeftUpper.add(new THREE.Mesh(UPPER_ARM_GEO, MATERIAL));
  const armLeftFore = new THREE.Group();
  armLeftFore.position.y = -L.upperArmLen;
  armLeftUpper.add(armLeftFore);
  armLeftFore.add(new THREE.Mesh(FOREARM_GEO, MATERIAL));

  const armRightUpper = new THREE.Group();
  armRightUpper.position.set(-L.shoulderX, L.shoulderY, 0);
  torso.add(armRightUpper);
  armRightUpper.add(new THREE.Mesh(UPPER_ARM_GEO, MATERIAL));
  const armRightFore = new THREE.Group();
  armRightFore.position.y = -L.upperArmLen;
  armRightUpper.add(armRightFore);
  armRightFore.add(new THREE.Mesh(FOREARM_GEO, MATERIAL));

  const tool = new THREE.Group();
  tool.position.set(0, -L.handY, 0.008);
  armRightFore.add(tool);
  tool.add(new THREE.Mesh(PEEL_GEO, MATERIAL));

  const legLeft = new THREE.Group();
  legLeft.position.set(L.legX, L.hipY, 0);
  root.add(legLeft);
  legLeft.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  const legRight = new THREE.Group();
  legRight.position.set(-L.legX, L.hipY, 0);
  root.add(legRight);
  legRight.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  return {
    root, torso, head, tails,
    armLeftUpper, armLeftFore, armRightUpper, armRightFore, legLeft, legRight, tool
  };
}
