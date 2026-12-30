import * as THREE from "three";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Local rig layout of the sawmill pirate; heights are in world cells. */
export const SAWMILL_PIRATE_LAYOUT = {
  hipY: 0.165,
  legX: 0.085,
  headY: 0.27,
  headZ: 0.01,
  shoulderX: 0.185,
  shoulderY: 0.255,
  upperArmLen: 0.11,
  knotX: -0.105,
  knotY: 0.175,
  knotZ: -0.095
} as const;

const P = {
  stripeTeal: 0x2b9eb3,
  stripeWhite: 0xf4f0e2,
  bandana: 0xe04836,
  bandanaDark: 0xb53527,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  blush: 0xde8f71,
  mustache: 0x4a2d1b,
  mouth: 0x5b2c22,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  black: 0x171a1f,
  navy: 0x1f3b5c,
  boot: 0x3b2a1e,
  bootCuff: 0x6b4423,
  belt: 0x5c3618,
  gold: 0xe8b923,
  ochre: 0xd49b4b,
  graphite: 0x2f3338,
  steel: 0x9aa3ab
} as const;

const MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.72,
  metalness: 0.05
});

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.86;
  const bands = [
    { y: 0.015, h: 0.06, top: 0.178, bottom: 0.152, color: P.stripeWhite },
    { y: 0.075, h: 0.06, top: 0.194, bottom: 0.178, color: P.stripeTeal },
    { y: 0.135, h: 0.06, top: 0.192, bottom: 0.194, color: P.stripeWhite },
    { y: 0.195, h: 0.06, top: 0.168, bottom: 0.192, color: P.stripeTeal },
    { y: 0.25, h: 0.05, top: 0.112, bottom: 0.168, color: P.stripeWhite }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.152, 0.13, 0.03, 12, 1), P.navy, { y: -0.01, sz: zs });
  b.add(new THREE.CylinderGeometry(0.1, 0.122, 0.032, 10), P.stripeTeal, { y: 0.274, sz: zs });
  // Leather belt and brass buckle.
  b.add(new THREE.CylinderGeometry(0.186, 0.182, 0.044, 12, 1), P.belt, {
    y: 0.032, sz: zs * 1.01
  });
  b.add(new THREE.BoxGeometry(0.062, 0.052, 0.026), P.gold, { y: 0.032, z: 0.162 });
  b.add(new THREE.BoxGeometry(0.03, 0.024, 0.03), P.belt, { y: 0.032, z: 0.169 });
  // Small red sash tail hanging from the left hip.
  b.add(new THREE.SphereGeometry(0.05, 7, 5), P.bandana, {
    x: 0.152, y: 0.055, z: 0.02, sx: 0.7, sy: 0.85, sz: 0.8
  });
  b.add(new THREE.BoxGeometry(0.05, 0.14, 0.022), P.bandana, {
    x: 0.168, y: -0.02, z: 0.03, rz: 0.16, rx: 0.06
  });
  b.add(new THREE.BoxGeometry(0.042, 0.105, 0.02), P.bandanaDark, {
    x: 0.174, y: 0.0, z: -0.018, rz: -0.12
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
      x: side * 0.137, y: 0.115, z: 0.005, sx: 0.55, sy: 1, sz: 0.8
    });
    b.add(new THREE.SphereGeometry(0.038, 7, 5), P.blush, {
      x: side * 0.075, y: 0.072, z: 0.105, sx: 1, sy: 0.7, sz: 0.5
    });
  }
  b.add(new THREE.SphereGeometry(0.039, 8, 6), P.nose, {
    y: 0.094, z: 0.128, sy: 0.95, sz: 1.05
  });
  // One bright eye with a brow and the crooked patch over the other eye.
  b.add(new THREE.SphereGeometry(0.029, 8, 6), P.eyeWhite, {
    x: 0.052, y: 0.137, z: 0.118, sy: 1.05, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.0125, 6, 5), P.pupil, {
    x: 0.052, y: 0.137, z: 0.131, sz: 0.45
  });
  b.add(new THREE.BoxGeometry(0.052, 0.013, 0.016), P.mustache, {
    x: 0.052, y: 0.172, z: 0.11, rz: -0.12
  });
  b.add(new THREE.SphereGeometry(0.043, 8, 6), P.black, {
    x: -0.055, y: 0.14, z: 0.119, rx: 0.08, rz: -0.2, sz: 0.24
  });
  b.add(
    new THREE.TorusGeometry(0.135, 0.009, 5, 16).rotateX(Math.PI / 2).rotateZ(-0.28),
    P.black,
    { y: 0.125, z: 0.008 }
  );
  // Grin with one gold tooth.
  b.add(new THREE.SphereGeometry(0.032, 7, 5), P.mouth, {
    y: 0.045, z: 0.127, sx: 1.25, sy: 0.55, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.021, 0.017, 0.012), P.gold, {
    x: 0.019, y: 0.05, z: 0.138, rz: 0.1
  });
  // Big curled moustache.
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.038, 7, 5), P.mustache, {
      x: side * 0.04, y: 0.067, z: 0.132, rz: side * 0.4, sx: 1.15, sy: 0.45, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.028, 6, 5), P.mustache, {
      x: side * 0.088, y: 0.052, z: 0.116, rz: side * 0.75, sx: 1.15, sy: 0.38, sz: 0.42
    });
  }
  // Red bandana with soft cap, thick rolled rim and knot at the back.
  b.add(new THREE.SphereGeometry(0.142, 12, 7, 0, Math.PI * 2, 0, 1.32), P.bandana, {
    y: 0.127, z: 0.008, sx: 1.05, sy: 0.88, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.137, 0.021, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    y: 0.162, z: 0.008, rx: -0.05
  });
  b.add(new THREE.SphereGeometry(0.044, 7, 5), P.bandanaDark, {
    x: SAWMILL_PIRATE_LAYOUT.knotX,
    y: SAWMILL_PIRATE_LAYOUT.knotY,
    z: SAWMILL_PIRATE_LAYOUT.knotZ,
    sx: 0.9, sy: 0.85, sz: 0.8
  });
  // Dark tricorn perched over the bandana, with ochre trim.
  b.add(new THREE.CylinderGeometry(0.185, 0.205, 0.026, 3), P.black, {
    y: 0.238, ry: 0.52
  });
  b.add(new THREE.CylinderGeometry(0.082, 0.115, 0.1, 9), P.black, {
    y: 0.286, z: -0.005, rx: -0.04, rz: 0.03
  });
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const sx = Math.sin(angle);
    const cz = Math.cos(angle);
    b.add(new THREE.BoxGeometry(0.28, 0.085, 0.03), P.black, {
      x: sx * 0.108, y: 0.275, z: cz * 0.108, ry: angle, rx: -0.32
    });
    b.add(new THREE.BoxGeometry(0.285, 0.018, 0.036), P.gold, {
      x: sx * 0.098, y: 0.316, z: cz * 0.098, ry: angle, rx: -0.32
    });
  }
  // Saw-blade badge pinned to the front hat flap.
  b.add(new THREE.CylinderGeometry(0.034, 0.034, 0.016, 10), P.steel, {
    y: 0.286, z: 0.182, rx: -0.32, rz: Math.PI / 2
  });
  b.add(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 6), P.ochre, {
    y: 0.286, z: 0.186, rx: -0.32, rz: Math.PI / 2
  });
  // Signature oversized carpenter's pencil tucked behind the ear, angled backward
  // and outward so it rests alongside the head instead of piercing the skull.
  const pencilDir = new THREE.Vector3(0.55, 0.38, -0.74).normalize();
  const pencilPlace = new THREE.Quaternion()
    .setFromUnitVectors(new THREE.Vector3(0, 1, 0), pencilDir);
  const pencilMatrix = new THREE.Matrix4()
    .makeRotationFromQuaternion(pencilPlace)
    .setPosition(0.148, 0.105, -0.012);
  const addPencilPart = (geometry: THREE.BufferGeometry, color: number): void => {
    geometry.applyMatrix4(pencilMatrix);
    b.add(geometry, color);
  };
  const eraser = new THREE.CylinderGeometry(0.025, 0.025, 0.022, 6);
  eraser.translate(0, -0.011, 0);
  addPencilPart(eraser, P.bandana);
  const ferrule = new THREE.CylinderGeometry(0.0265, 0.0265, 0.016, 6);
  ferrule.translate(0, 0.008, 0);
  addPencilPart(ferrule, P.steel);
  const pencilBody = new THREE.CylinderGeometry(0.024, 0.024, 0.19, 6);
  pencilBody.translate(0, 0.111, 0);
  addPencilPart(pencilBody, P.ochre);
  const pencilTip = new THREE.ConeGeometry(0.024, 0.05, 6);
  pencilTip.translate(0, 0.231, 0);
  addPencilPart(pencilTip, P.stripeWhite);
  const pencilLead = new THREE.ConeGeometry(0.0095, 0.022, 6);
  pencilLead.translate(0, 0.267, 0);
  addPencilPart(pencilLead, P.graphite);
  return b.build();
}

function buildTailsGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const long = new THREE.ConeGeometry(0.055, 0.19, 4);
  long.translate(0, 0.095, 0);
  long.rotateY(Math.PI / 4);
  long.rotateX(Math.PI + 0.95);
  long.scale(0.65, 1, 1);
  b.add(long, P.bandana);
  const short = new THREE.ConeGeometry(0.05, 0.15, 4);
  short.translate(0, 0.075, 0);
  short.rotateY(Math.PI / 4);
  short.rotateX(Math.PI + 1.18);
  short.rotateY(-0.35);
  short.scale(0.65, 1, 1);
  b.add(short, P.bandanaDark);
  return b.build();
}

function buildUpperArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.061, 8, 6), P.stripeTeal, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.06, 0.055, 0.1, 8), P.stripeWhite, { y: -0.06 });
  b.add(new THREE.CylinderGeometry(0.061, 0.061, 0.032, 8), P.stripeTeal, { y: -0.06 });
  b.add(new THREE.CylinderGeometry(0.051, 0.051, 0.026, 8), P.belt, { y: -0.104 });
  return b.build();
}

function buildForearmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.046, 0.05, 0.105, 8), P.skin, { y: -0.052 });
  b.add(new THREE.SphereGeometry(0.053, 8, 6), P.skin, { y: -0.118, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.06, 0.065, 0.08, 8), P.navy, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.072, 0.072, 0.026, 8), P.bootCuff, { y: -0.08 });
  b.add(new THREE.CylinderGeometry(0.064, 0.07, 0.065, 8), P.boot, { y: -0.115 });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), P.boot, {
    y: -0.132, z: 0.035, sx: 1.05, sy: 0.5, sz: 1
  });
  return b.build();
}

const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const TAILS_GEO = buildTailsGeometry();
const UPPER_ARM_GEO = buildUpperArmGeometry();
const FOREARM_GEO = buildForearmGeometry();
const LEG_GEO = buildLegGeometry();

export interface SawmillPirateRig {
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
}

/** Builds the sawmill's caricature pirate worker with separable limbs for posing. */
export function createSawmillPirateRig(): SawmillPirateRig {
  const L = SAWMILL_PIRATE_LAYOUT;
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
    armLeftUpper, armLeftFore, armRightUpper, armRightFore, legLeft, legRight
  };
}
