import * as THREE from "three";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Local rig layout of the flour-dusted miller; heights are in world cells before scaling. */
export const WINDMILL_MILLER_LAYOUT = {
  hipY: 0.17,
  legX: 0.074,
  armX: 0.15,
  armY: 0.145,
  headY: 0.22,
  sackY: 0.1
} as const;

const C = {
  skin: 0xd59a70,
  skinShade: 0xbc8059,
  nose: 0xcf8d64,
  stubble: 0x5a3b27,
  eyeWhite: 0xffffff,
  pupil: 0x15181f,
  patch: 0x1d1b1a,
  shirt: 0xe7dcc5,
  stripe: 0x3e8e9c,
  shirtShade: 0xcbbfa8,
  apron: 0x7d4a2b,
  apronDark: 0x56301b,
  belt: 0x3b2a1e,
  brass: 0xe8b923,
  bandana: 0xc93b2b,
  bandanaDark: 0x91291f,
  flour: 0xf5ead4,
  flourShade: 0xd8c8a9,
  pants: 0x3f4a58,
  boot: 0x33241a,
  bootCuff: 0x5c3b24,
  sack: 0xe6d2a6,
  sackDark: 0xb8905c,
  grain: 0xf0c85f
} as const;

const MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.82,
  metalness: 0.03,
  flatShading: true
});

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.84;
  const bands = [
    { y: 0.03, h: 0.065, top: 0.176, bottom: 0.154, color: C.stripe },
    { y: 0.095, h: 0.065, top: 0.193, bottom: 0.176, color: C.shirt },
    { y: 0.16, h: 0.065, top: 0.188, bottom: 0.193, color: C.stripe },
    { y: 0.225, h: 0.065, top: 0.16, bottom: 0.188, color: C.shirt }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 10, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.155, 0.137, 0.032, 10, 1), C.shirtShade, {
    y: -0.012, sz: zs
  });
  b.add(new THREE.CylinderGeometry(0.102, 0.122, 0.036, 10), C.shirt, { y: 0.286, sz: zs });

  // Long leather apron with a floury hand smear across the skirt.
  b.add(new THREE.BoxGeometry(0.245, 0.27, 0.03), C.apron, { y: 0.05, z: 0.158, rx: -0.03 });
  b.add(new THREE.BoxGeometry(0.175, 0.14, 0.03), C.apron, { y: 0.235, z: 0.147, rx: 0.07 });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.028, 0.165, 0.025), C.apronDark, {
      x: side * 0.088, y: 0.295, z: 0.12, rx: -0.3
    });
  }
  b.add(new THREE.SphereGeometry(0.05, 7, 5), C.flour, {
    x: 0.055, y: 0.105, z: 0.176, sx: 1.35, sy: 0.8, sz: 0.25
  });
  b.add(new THREE.SphereGeometry(0.036, 6, 4), C.flourShade, {
    x: -0.05, y: 0.02, z: 0.176, sx: 1.2, sy: 0.65, sz: 0.22
  });
  b.add(new THREE.BoxGeometry(0.105, 0.074, 0.022), C.apronDark, { y: 0.03, z: 0.177 });
  // Wide belt with a brass buckle and a small sack-tie coil at the hip.
  b.add(new THREE.CylinderGeometry(0.185, 0.181, 0.042, 10, 1), C.belt, {
    y: 0.028, sz: zs * 1.02
  });
  b.add(new THREE.BoxGeometry(0.06, 0.05, 0.026), C.brass, { y: 0.032, z: 0.181 });
  b.add(new THREE.TorusGeometry(0.042, 0.012, 5, 9), C.sackDark, {
    x: 0.162, y: 0.02, z: 0.025, ry: Math.PI / 2, rx: 0.15
  });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.13, 11, 8), C.skin, {
    y: 0.115, z: 0.012, sx: 1.04, sy: 0.99, sz: 0.98
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.033, 7, 5), C.skinShade, {
      x: side * 0.133, y: 0.112, z: 0.005, sx: 0.55, sy: 1, sz: 0.8
    });
    b.add(new THREE.SphereGeometry(0.027, 7, 5), C.eyeWhite, {
      x: side * 0.048, y: 0.137, z: 0.116, sy: 1.05, sz: 0.45
    });
  }
  // One bright eye; the other sits behind a rakish patched eyepatch.
  b.add(new THREE.SphereGeometry(0.012, 6, 5), C.pupil, {
    x: 0.048, y: 0.137, z: 0.13, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), C.patch, {
    x: -0.048, y: 0.137, z: 0.116, sx: 1.25, sy: 1.05, sz: 0.28
  });
  b.add(new THREE.BoxGeometry(0.034, 0.34, 0.025), C.patch, {
    x: -0.012, y: 0.178, z: 0.08, rz: -0.67, ry: 0.25
  });
  // Flour-dusted cheeks and a big rounded nose.
  b.add(new THREE.SphereGeometry(0.032, 7, 5), C.flour, {
    x: 0.07, y: 0.082, z: 0.108, sx: 1.15, sy: 0.75, sz: 0.25
  });
  b.add(new THREE.SphereGeometry(0.039, 8, 6), C.nose, {
    y: 0.095, z: 0.126, sy: 0.95, sz: 1.04
  });
  // Stubble, grinning mouth and one gold tooth.
  b.add(new THREE.SphereGeometry(0.096, 9, 6), C.stubble, {
    y: 0.04, z: 0.03, sx: 1.01, sy: 0.58, sz: 0.84
  });
  b.add(new THREE.SphereGeometry(0.032, 7, 5), C.bandanaDark, {
    y: 0.047, z: 0.124, sx: 1.25, sy: 0.52, sz: 0.28
  });
  b.add(new THREE.BoxGeometry(0.021, 0.016, 0.012), C.brass, {
    x: 0.018, y: 0.052, z: 0.135, rz: 0.1
  });
  // Big handlebar moustache.
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.038, 7, 5), C.stubble, {
      x: side * 0.04, y: 0.068, z: 0.129, rz: side * 0.4, sx: 1.15, sy: 0.45, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.027, 6, 5), C.stubble, {
      x: side * 0.086, y: 0.054, z: 0.113, rz: side * 0.75, sx: 1.15, sy: 0.38, sz: 0.42
    });
  }
  // Soft, flopped canvas miller's cap dusted with flour.
  b.add(new THREE.SphereGeometry(0.16, 12, 7), C.flour, {
    y: 0.215, z: 0.0, sx: 1.06, sy: 0.62, sz: 1.02
  });
  b.add(new THREE.SphereGeometry(0.09, 9, 6), C.flourShade, {
    x: -0.075, y: 0.275, z: -0.02, sx: 1.05, sy: 0.8, sz: 0.95, rz: 0.45
  });
  b.add(new THREE.BoxGeometry(0.16, 0.055, 0.13), C.flour, {
    x: 0.055, y: 0.258, z: 0.08, rx: -0.25, rz: -0.18
  });
  // Scarlet kerchief tied around the cap, tails fluttering behind.
  b.add(new THREE.TorusGeometry(0.142, 0.02, 6, 14).rotateX(Math.PI / 2), C.bandana, {
    y: 0.175, z: 0.006, rx: -0.05
  });
  b.add(new THREE.SphereGeometry(0.04, 7, 5), C.bandanaDark, {
    x: -0.105, y: 0.17, z: -0.098
  });
  b.add(new THREE.ConeGeometry(0.04, 0.14, 4), C.bandana, {
    x: -0.15, y: 0.12, z: -0.13, rz: -0.7, rx: 0.6
  });
  b.add(new THREE.TorusGeometry(0.018, 0.006, 5, 8), C.brass, {
    x: 0.136, y: 0.07, z: 0.008, ry: Math.PI / 2
  });
  return b.build();
}

function buildUpperArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.06, 8, 6), C.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.057, 0.053, 0.08, 8), C.shirt, { y: -0.058 });
  b.add(new THREE.CylinderGeometry(0.058, 0.058, 0.03, 8), C.flourShade, { y: -0.098 });
  return b.build();
}

function buildForearmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.046, 0.05, 0.07, 8), C.skin, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.054, 0.05, 0.03, 8), C.flour, { y: -0.077 });
  b.add(new THREE.SphereGeometry(0.054, 8, 6), C.skin, { y: -0.112, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.058, 0.064, 0.075, 8), C.pants, { y: -0.038 });
  b.add(new THREE.CylinderGeometry(0.07, 0.07, 0.026, 8), C.bootCuff, { y: -0.075 });
  b.add(new THREE.CylinderGeometry(0.062, 0.068, 0.06, 8), C.boot, { y: -0.108 });
  b.add(new THREE.SphereGeometry(0.054, 8, 6), C.boot, {
    y: -0.128, z: 0.032, sx: 1.05, sy: 0.5, sz: 1
  });
  return b.build();
}

function buildSackGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const body = new THREE.SphereGeometry(0.125, 9, 7);
  b.add(body, C.sack, { y: 0.06, sx: 1.45, sy: 1.08, sz: 1.0 });
  b.add(new THREE.BoxGeometry(0.13, 0.085, 0.012), C.sack, { y: 0.16, z: -0.045, rx: -0.15 });
  b.add(new THREE.CylinderGeometry(0.04, 0.068, 0.08, 7), C.sack, {
    x: -0.175, y: 0.115, z: 0, rz: 1.05
  });
  b.add(new THREE.TorusGeometry(0.048, 0.013, 5, 8), C.sackDark, {
    x: -0.148, y: 0.128, z: 0, rz: 0.6
  });
  b.add(new THREE.BoxGeometry(0.085, 0.062, 0.014), C.grain, {
    y: 0.05, z: 0.123, rx: 0.02
  });
  b.add(new THREE.CylinderGeometry(0.012, 0.014, 0.085, 5), C.sackDark, {
    x: -0.025, y: 0.055, z: 0.134, rz: -0.5
  });
  for (let i = 0; i < 3; i++) {
    b.add(new THREE.SphereGeometry(0.019, 5, 4), C.sackDark, {
      x: -0.005 + i * 0.018, y: 0.078 + i * 0.015, z: 0.136, rz: i % 2 === 0 ? 0.6 : -0.6,
      sx: 1.15, sy: 0.7, sz: 0.5
    });
  }
  // Tied ears at the sack mouth.
  for (const side of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.028, 0.085, 4), C.sackDark, {
      x: side * 0.034, y: 0.182, z: -0.032, rz: side * 0.45
    });
  }
  return b.build();
}

const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const UPPER_ARM_GEO = buildUpperArmGeometry();
const FOREARM_GEO = buildForearmGeometry();
const LEG_GEO = buildLegGeometry();
const SACK_GEO = buildSackGeometry();

export interface WindmillMillerRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeftUpper: THREE.Group;
  readonly armLeftFore: THREE.Group;
  readonly armRightUpper: THREE.Group;
  readonly armRightFore: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
  /** Burlap grain sack held in front of the torso; hidden while empty-handed. */
  readonly sack: THREE.Group;
}

/** Builds the windmill's flour-dusted pirate miller. */
export function createWindmillMillerRig(): WindmillMillerRig {
  const L = WINDMILL_MILLER_LAYOUT;
  const root = new THREE.Group();
  root.rotation.order = "YXZ";

  const torso = new THREE.Group();
  torso.position.y = L.hipY;
  root.add(torso);
  torso.add(new THREE.Mesh(TORSO_GEO, MATERIAL));

  const head = new THREE.Group();
  head.position.set(0, L.headY, 0.008);
  torso.add(head);
  head.add(new THREE.Mesh(HEAD_GEO, MATERIAL));

  const armLeftUpper = new THREE.Group();
  armLeftUpper.position.set(L.armX, L.armY, 0);
  torso.add(armLeftUpper);
  armLeftUpper.add(new THREE.Mesh(UPPER_ARM_GEO, MATERIAL));
  const armLeftFore = new THREE.Group();
  armLeftFore.position.y = -0.1;
  armLeftUpper.add(armLeftFore);
  armLeftFore.add(new THREE.Mesh(FOREARM_GEO, MATERIAL));

  const armRightUpper = new THREE.Group();
  armRightUpper.position.set(-L.armX, L.armY, 0);
  torso.add(armRightUpper);
  armRightUpper.add(new THREE.Mesh(UPPER_ARM_GEO, MATERIAL));
  const armRightFore = new THREE.Group();
  armRightFore.position.y = -0.1;
  armRightUpper.add(armRightFore);
  armRightFore.add(new THREE.Mesh(FOREARM_GEO, MATERIAL));

  const sack = new THREE.Group();
  sack.position.set(0.03, L.sackY, 0.18);
  sack.rotation.set(-0.08, 0, 0.05);
  sack.scale.setScalar(1.12);
  torso.add(sack);
  sack.add(new THREE.Mesh(SACK_GEO, MATERIAL));
  sack.visible = false;

  const legLeft = new THREE.Group();
  legLeft.position.set(L.legX, L.hipY, 0);
  root.add(legLeft);
  legLeft.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  const legRight = new THREE.Group();
  legRight.position.set(-L.legX, L.hipY, 0);
  root.add(legRight);
  legRight.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  return {
    root, torso, head,
    armLeftUpper, armLeftFore, armRightUpper, armRightFore,
    legLeft, legRight, sack
  };
}
