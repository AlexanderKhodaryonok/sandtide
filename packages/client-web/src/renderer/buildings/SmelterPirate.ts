import * as THREE from "three";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Local rig layout of the smelter pirate; heights are in world cells before scaling. */
export const SMELTER_PIRATE_LAYOUT = {
  hipY: 0.165,
  legX: 0.085,
  headY: 0.265,
  headZ: 0.01,
  shoulderX: 0.185,
  shoulderY: 0.245,
  upperArmLen: 0.11,
  handY: 0.118,
  knotX: -0.105,
  knotY: 0.17,
  knotZ: -0.095
} as const;

const P = {
  shirt: 0xeee2c8,
  shirtShade: 0xcfc0a4,
  apron: 0x7a4527,
  apronDark: 0x56301b,
  belt: 0x3b2a1e,
  brass: 0xe8b923,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  soot: 0x4b403a,
  mustache: 0x4a2d1b,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  navy: 0x1f3b5c,
  boot: 0x3b2a1e,
  bootCuff: 0x6b4423,
  glove: 0x5c3618,
  gloveDark: 0x3f2412,
  iron: 0x64748b,
  ironDark: 0x334155,
  wood: 0x6b4423
} as const;

const MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.74,
  metalness: 0.05
});

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.86;
  const bands = [
    { y: 0.02, h: 0.065, top: 0.178, bottom: 0.156, color: P.shirt },
    { y: 0.085, h: 0.065, top: 0.195, bottom: 0.178, color: P.shirt },
    { y: 0.15, h: 0.065, top: 0.19, bottom: 0.195, color: P.shirtShade },
    { y: 0.215, h: 0.065, top: 0.162, bottom: 0.19, color: P.shirt }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.152, 0.13, 0.03, 12, 1), P.navy, { y: -0.01, sz: zs });
  b.add(new THREE.CylinderGeometry(0.1, 0.122, 0.032, 10), P.shirt, { y: 0.274, sz: zs });

  // Heavy leather apron: skirt, chest bib, shoulder straps, pocket and soot smear.
  b.add(new THREE.BoxGeometry(0.25, 0.27, 0.032), P.apron, { y: 0.045, z: 0.163, rx: -0.03 });
  b.add(new THREE.BoxGeometry(0.17, 0.13, 0.032), P.apron, { y: 0.225, z: 0.154, rx: 0.08 });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.028, 0.16, 0.026), P.apronDark, {
      x: side * 0.085, y: 0.285, z: 0.125, rx: -0.32
    });
  }
  b.add(new THREE.BoxGeometry(0.1, 0.075, 0.02), P.apronDark, { y: 0.025, z: 0.184 });
  b.add(new THREE.BoxGeometry(0.105, 0.014, 0.024), P.belt, { y: 0.062, z: 0.185 });
  b.add(new THREE.SphereGeometry(0.04, 7, 5), P.soot, {
    x: 0.065, y: 0.135, z: 0.181, sx: 1.2, sy: 0.8, sz: 0.25
  });

  // Wide leather belt, brass buckle, hip pouch and a red sash tail.
  b.add(new THREE.CylinderGeometry(0.186, 0.182, 0.044, 12, 1), P.belt, {
    y: 0.032, sz: zs * 1.01
  });
  b.add(new THREE.BoxGeometry(0.062, 0.052, 0.026), P.brass, { y: 0.04, z: 0.185 });
  b.add(new THREE.BoxGeometry(0.03, 0.024, 0.03), P.belt, { y: 0.04, z: 0.192 });
  b.add(new THREE.BoxGeometry(0.07, 0.09, 0.06), P.apronDark, {
    x: 0.17, y: 0.01, z: 0.03, rz: -0.08
  });
  b.add(new THREE.BoxGeometry(0.05, 0.15, 0.022), P.bandana, {
    x: -0.165, y: -0.02, z: 0.04, rz: -0.16
  });
  b.add(new THREE.BoxGeometry(0.042, 0.11, 0.02), P.bandanaDark, {
    x: -0.175, y: -0.005, z: 0.0, rz: 0.12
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
    b.add(new THREE.SphereGeometry(0.028, 8, 6), P.eyeWhite, {
      x: side * 0.05, y: 0.137, z: 0.118, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.012, 6, 5), P.pupil, {
      x: side * 0.05, y: 0.137, z: 0.131, sz: 0.45
    });
    b.add(new THREE.BoxGeometry(0.055, 0.015, 0.018), P.mustache, {
      x: side * 0.052, y: 0.172, z: 0.114, rz: -side * 0.14
    });
  }
  // Sooty smudge on one cheek.
  b.add(new THREE.SphereGeometry(0.034, 7, 5), P.soot, {
    x: -0.072, y: 0.075, z: 0.112, sx: 1, sy: 0.7, sz: 0.25
  });
  b.add(new THREE.SphereGeometry(0.039, 8, 6), P.nose, {
    y: 0.094, z: 0.128, sy: 0.95, sz: 1.05
  });
  // Grin with one gold tooth.
  b.add(new THREE.SphereGeometry(0.032, 7, 5), P.mustache, {
    y: 0.045, z: 0.127, sx: 1.25, sy: 0.55, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.021, 0.017, 0.012), P.brass, {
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
  // Red bandana cap with a thick rolled rim and a knot at the back.
  b.add(new THREE.SphereGeometry(0.142, 12, 7, 0, Math.PI * 2, 0, 1.32), P.bandana, {
    y: 0.127, z: 0.008, sx: 1.05, sy: 0.88, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.137, 0.021, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    y: 0.162, z: 0.008, rx: -0.05
  });
  b.add(new THREE.SphereGeometry(0.044, 7, 5), P.bandanaDark, {
    x: SMELTER_PIRATE_LAYOUT.knotX,
    y: SMELTER_PIRATE_LAYOUT.knotY,
    z: SMELTER_PIRATE_LAYOUT.knotZ,
    sx: 0.9, sy: 0.85, sz: 0.8
  });
  // Brass smith's goggles pushed up onto the forehead.
  b.add(new THREE.TorusGeometry(0.11, 0.01, 5, 16).rotateX(Math.PI / 2), P.belt, {
    y: 0.193, z: 0.008
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.TorusGeometry(0.032, 0.009, 5, 12), P.brass, {
      x: side * 0.052, y: 0.195, z: 0.124
    });
    b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.014, 10), P.ironDark, {
      x: side * 0.052, y: 0.195, z: 0.124, rx: Math.PI / 2
    });
  }
  // Small gold earring.
  b.add(new THREE.TorusGeometry(0.018, 0.006, 5, 9), P.brass, {
    x: 0.14, y: 0.075, z: 0.01, ry: Math.PI / 2
  });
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
  b.add(new THREE.SphereGeometry(0.061, 8, 6), P.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.06, 0.055, 0.085, 8), P.shirt, { y: -0.055 });
  b.add(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 8), P.shirtShade, { y: -0.095 });
  return b.build();
}

function buildForearmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.048, 0.052, 0.075, 8), P.skin, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.057, 0.053, 0.03, 8), P.gloveDark, { y: -0.082 });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), P.glove, { y: -0.118, sy: 0.95 });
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

function buildPokerGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.018, 6, 4), P.brass, { y: 0.06 });
  b.add(new THREE.CylinderGeometry(0.018, 0.02, 0.16, 7), P.wood, { y: -0.02 });
  b.add(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 6), P.ironDark, { y: -0.28 });
  b.add(new THREE.CylinderGeometry(0.011, 0.011, 0.06, 6), P.iron, {
    x: 0.025, y: -0.46, rz: Math.PI / 2
  });
  b.add(new THREE.ConeGeometry(0.014, 0.035, 5), P.iron, {
    x: 0.062, y: -0.46, rz: -Math.PI / 2
  });
  return b.build();
}

const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const TAILS_GEO = buildTailsGeometry();
const UPPER_ARM_GEO = buildUpperArmGeometry();
const FOREARM_GEO = buildForearmGeometry();
const LEG_GEO = buildLegGeometry();
const POKER_GEO = buildPokerGeometry();

export interface SmelterPirateRig {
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

/** Builds the smeltery's soot-streaked pirate smith with a long iron poker. */
export function createSmelterPirateRig(): SmelterPirateRig {
  const L = SMELTER_PIRATE_LAYOUT;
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
  tool.position.set(0, -L.handY, 0.012);
  armRightFore.add(tool);
  tool.add(new THREE.Mesh(POKER_GEO, MATERIAL));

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
