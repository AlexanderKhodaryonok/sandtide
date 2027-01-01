import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Local rig layout of the pig farmer, in world cells before the model scale. */
export const PIG_PIRATE_LAYOUT = {
  hipY: 0.17,
  legX: 0.09,
  headY: 0.282,
  headZ: 0.008,
  shoulderX: 0.188,
  shoulderY: 0.255,
  upperArmLen: 0.108,
  handY: 0.12
} as const;

const P = {
  shirt: 0xd9a84e,
  shirtLight: 0xf0d38c,
  shirtShade: 0xb9873c,
  vest: 0x5a3a24,
  vestDark: 0x3f2717,
  patch: 0x8a6a48,
  belt: 0x35251b,
  brass: 0xe8b923,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20,
  skin: 0xe3a077,
  skinShade: 0xc98962,
  nose: 0xd98a64,
  beard: 0xa85324,
  beardDark: 0x82401d,
  eyeWhite: 0xfffbef,
  pupil: 0x14181f,
  straw: 0xd8b25a,
  strawLight: 0xe8c976,
  strawDark: 0xa9833f,
  trousers: 0x3e4c45,
  trousersDark: 0x2d3833,
  boot: 0x35251b,
  bootCuff: 0x5e402a,
  wood: 0x9a642f,
  woodDark: 0x6b4423,
  woodPale: 0xc5915a,
  iron: 0x475569,
  grain: 0xe7bf55
} as const;

const MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.82,
  metalness: 0.03
});

const GRAIN_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xe7bf55,
  roughness: 0.9,
  metalness: 0,
  flatShading: true
});

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.92;
  const bands = [
    { y: 0.025, h: 0.064, top: 0.18, bottom: 0.164, color: P.shirt },
    { y: 0.086, h: 0.062, top: 0.192, bottom: 0.181, color: P.shirtLight },
    { y: 0.145, h: 0.06, top: 0.2, bottom: 0.191, color: P.shirt },
    { y: 0.204, h: 0.062, top: 0.181, bottom: 0.199, color: P.shirtLight },
    { y: 0.257, h: 0.048, top: 0.145, bottom: 0.169, color: P.shirtShade }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.156, 0.14, 0.034, 12, 1), P.trousers, { y: -0.004, sz: zs });

  // Open leather vest: two front panels, a back panel and shoulder patches.
  for (const side of [-1, 1]) {
    b.add(new RoundedBoxGeometry(0.108, 0.245, 0.04, 2, 0.018), P.vest, {
      x: side * 0.102, y: 0.145, z: 0.155, rx: 0.02, rz: side * 0.05
    });
    b.add(new RoundedBoxGeometry(0.064, 0.09, 0.036, 2, 0.014), P.vestDark, {
      x: side * 0.128, y: 0.07, z: 0.156, rz: side * 0.06
    });
    b.add(new THREE.BoxGeometry(0.06, 0.035, 0.02), P.patch, {
      x: side * 0.075, y: 0.265, z: 0.12, rx: -0.3, rz: side * 0.2
    });
  }
  b.add(new RoundedBoxGeometry(0.3, 0.24, 0.036, 2, 0.016), P.vestDark, {
    y: 0.155, z: -0.155, rx: -0.02
  });

  // Wide belt, brass buckle, hip pouch and a rag tucked at the waist.
  b.add(new THREE.CylinderGeometry(0.19, 0.186, 0.05, 12, 1), P.belt, {
    y: 0.032, sz: zs * 1.01
  });
  b.add(new THREE.BoxGeometry(0.07, 0.06, 0.03), P.brass, { y: 0.034, z: 0.184 });
  b.add(new THREE.BoxGeometry(0.032, 0.026, 0.034), P.belt, { y: 0.034, z: 0.192 });
  b.add(new RoundedBoxGeometry(0.085, 0.105, 0.07, 2, 0.02), P.vestDark, {
    x: 0.17, y: 0.0, z: 0.035, rz: -0.08
  });
  b.add(new THREE.BoxGeometry(0.048, 0.13, 0.022), P.bandana, {
    x: -0.155, y: -0.045, z: 0.09, rz: -0.18, rx: 0.1
  });
  // Mud streaks and straw poking from the vest.
  b.add(new THREE.SphereGeometry(0.034, 7, 5), P.patch, {
    x: 0.06, y: 0.115, z: 0.174, sx: 1.3, sy: 0.72, sz: 0.25
  });
  b.add(new THREE.BoxGeometry(0.12, 0.012, 0.012), P.strawLight, {
    x: 0.118, y: 0.267, z: 0.09, rz: 0.34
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
      x: side * 0.05, y: 0.143, z: 0.119, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.012, 6, 5), P.pupil, {
      x: side * 0.05, y: 0.143, z: 0.132, sz: 0.45
    });
    b.add(new THREE.BoxGeometry(0.066, 0.022, 0.024), P.beard, {
      x: side * 0.054, y: 0.17, z: 0.116, rz: -side * 0.2
    });
  }
  b.add(new THREE.SphereGeometry(0.043, 8, 6), P.nose, {
    y: 0.1, z: 0.132, sy: 0.95, sz: 1.08
  });
  // Big bushy rust beard and moustache, the farmer's readable face.
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.048, 8, 6), P.beard, {
      x: side * 0.05, y: 0.064, z: 0.122, rz: side * 0.38, sx: 1.15, sy: 0.58, sz: 0.58
    });
  }
  b.add(new THREE.ConeGeometry(0.13, 0.2, 8), P.beard, {
    y: 0.01, z: 0.07, rx: 0.28, sy: 1.05, sz: 0.72
  });
  b.add(new THREE.SphereGeometry(0.052, 8, 6), P.beardDark, {
    x: -0.055, y: 0.03, z: 0.1, sx: 0.9, sy: 0.7, sz: 0.7
  });
  b.add(new THREE.SphereGeometry(0.044, 8, 6), P.beardDark, {
    x: 0.07, y: 0.045, z: 0.092, sx: 0.85, sy: 0.64, sz: 0.68
  });
  // Gold hoop earring on the right ear.
  b.add(new THREE.TorusGeometry(0.028, 0.008, 5, 9), P.brass, {
    x: 0.148, y: 0.07, z: 0.02, ry: Math.PI / 2
  });

  // Red bandana tied under the hat with a knot at the back.
  b.add(new THREE.SphereGeometry(0.143, 12, 6, 0, Math.PI * 2, 0, 1.12), P.bandana, {
    y: 0.136, z: 0.008, sx: 1.055, sy: 0.8, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.137, 0.021, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    y: 0.165, z: 0.008, rx: -0.06
  });

  // Enormous floppy straw hat tilted over one eye.
  const brim = new THREE.CylinderGeometry(0.265, 0.28, 0.032, 14, 1);
  b.add(brim, P.straw, {
    x: 0.018, y: 0.212, z: 0.005, rz: -0.16, rx: 0.04, sx: 1.05, sz: 0.94
  });
  b.add(new THREE.TorusGeometry(0.25, 0.022, 5, 16).rotateX(Math.PI / 2), P.strawDark, {
    x: 0.018, y: 0.222, z: 0.005, rz: -0.16
  });
  b.add(new THREE.CylinderGeometry(0.115, 0.15, 0.135, 12, 1), P.strawLight, {
    x: 0.02, y: 0.292, z: 0.005, rz: -0.19, rx: 0.03
  });
  b.add(new THREE.TorusGeometry(0.132, 0.024, 6, 14).rotateX(Math.PI / 2), P.bandana, {
    x: 0.012, y: 0.244, z: 0.004, rz: -0.17
  });
  const ragA = new THREE.ConeGeometry(0.032, 0.125, 4);
  ragA.rotateY(Math.PI / 4);
  b.add(ragA, P.bandana, {
    x: -0.115, y: 0.215, z: -0.115, rx: Math.PI + 0.55, rz: 0.35, sx: 0.85, sz: 0.8
  });
  const ragB = new THREE.ConeGeometry(0.026, 0.1, 4);
  ragB.rotateY(Math.PI / 4);
  b.add(ragB, P.bandanaDark, {
    x: -0.14, y: 0.225, z: -0.085, rx: Math.PI + 0.8, rz: 0.55, sx: 0.8, sz: 0.75
  });
  b.add(new THREE.BoxGeometry(0.095, 0.02, 0.02), P.strawDark, {
    x: 0.02, y: 0.245, z: 0.143, rz: -0.17, rx: -0.12
  });
  return b.build();
}

function buildUpperArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.065, 8, 6), P.shirt, { y: -0.01, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.061, 0.057, 0.062, 8, 1), P.shirtLight, { y: -0.055 });
  b.add(new THREE.CylinderGeometry(0.064, 0.061, 0.03, 8, 1), P.shirtShade, { y: -0.094 });
  return b.build();
}

function buildForearmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.05, 0.056, 0.07, 8, 1), P.skin, { y: -0.035 });
  b.add(new THREE.CylinderGeometry(0.056, 0.054, 0.026, 8, 1), P.shirtShade, { y: -0.078 });
  b.add(new THREE.CylinderGeometry(0.047, 0.05, 0.05, 8, 1), P.skinShade, { y: -0.11 });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), P.skin, { y: -0.145, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.064, 0.071, 0.085, 8, 1), P.trousers, { y: -0.043 });
  b.add(new RoundedBoxGeometry(0.09, 0.06, 0.022, 1, 0.012), P.patch, {
    x: 0.012, y: -0.06, z: 0.062, rx: 0.05, rz: 0.08
  });
  b.add(new THREE.CylinderGeometry(0.075, 0.075, 0.028, 8, 1), P.bootCuff, { y: -0.087 });
  b.add(new THREE.CylinderGeometry(0.065, 0.073, 0.064, 8, 1), P.boot, { y: -0.122 });
  b.add(new THREE.SphereGeometry(0.058, 8, 6), P.boot, {
    y: -0.138, z: 0.037, sx: 1.05, sy: 0.5, sz: 1
  });
  return b.build();
}

function buildBucketGeometry(): THREE.BufferGeometry {
  // Wooden slop bucket hanging from the hand: origin is the top of the handle.
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.102, 0.078, 0.185, 10, 1, true), P.wood, {
    y: -0.21
  });
  b.add(new THREE.CylinderGeometry(0.079, 0.079, 0.018, 10), P.woodDark, { y: -0.3 });
  b.add(new THREE.CylinderGeometry(0.094, 0.094, 0.018, 10), P.woodDark, { y: -0.118 });
  b.add(new THREE.TorusGeometry(0.101, 0.011, 5, 10).rotateX(Math.PI / 2), P.iron, {
    y: -0.155
  });
  b.add(new THREE.TorusGeometry(0.092, 0.011, 5, 10).rotateX(Math.PI / 2), P.iron, {
    y: -0.262
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.25;
    b.add(new THREE.BoxGeometry(0.017, 0.18, 0.02), i % 2 === 0 ? P.woodPale : P.woodDark, {
      x: Math.sin(a) * 0.093, y: -0.21, z: Math.cos(a) * 0.093, ry: a, rz: 0.07
    });
  }
  const handle = new THREE.TorusGeometry(0.09, 0.011, 5, 12, Math.PI);
  b.add(handle, P.iron, { y: -0.118, rx: 0.08 });
  b.add(new THREE.BoxGeometry(0.028, 0.04, 0.03), P.woodPale, {
    x: 0.095, y: -0.207, z: 0.015, rz: 0.1
  });
  return b.build();
}

const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const UPPER_ARM_GEO = buildUpperArmGeometry();
const FOREARM_GEO = buildForearmGeometry();
const LEG_GEO = buildLegGeometry();
const BUCKET_GEO = buildBucketGeometry();
const BUCKET_GRAIN_GEO = new THREE.SphereGeometry(0.086, 9, 5);

export interface PigFarmPirateRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeftUpper: THREE.Group;
  readonly armLeftFore: THREE.Group;
  readonly armRightUpper: THREE.Group;
  readonly armRightFore: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
  readonly tool: THREE.Group;
  readonly bucketGrain: THREE.Mesh;
}

/** Builds the straw-hatted pig farmer carrying his slop bucket. */
export function createPigFarmPirateRig(): PigFarmPirateRig {
  const L = PIG_PIRATE_LAYOUT;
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
  tool.position.set(-L.shoulderX, -L.handY, 0.012);
  armRightFore.add(tool);
  tool.add(new THREE.Mesh(BUCKET_GEO, MATERIAL));
  const bucketGrain = new THREE.Mesh(BUCKET_GRAIN_GEO, GRAIN_MATERIAL);
  bucketGrain.position.y = -0.127;
  bucketGrain.scale.set(0.92, 0.42, 0.92);
  bucketGrain.visible = false;
  tool.add(bucketGrain);

  const legLeft = new THREE.Group();
  legLeft.position.set(L.legX, L.hipY, 0);
  root.add(legLeft);
  legLeft.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  const legRight = new THREE.Group();
  legRight.position.set(-L.legX, L.hipY, 0);
  root.add(legRight);
  legRight.add(new THREE.Mesh(LEG_GEO, MATERIAL));

  return {
    root, torso, head, armLeftUpper, armLeftFore, armRightUpper, armRightFore,
    legLeft, legRight, tool, bucketGrain
  };
}
