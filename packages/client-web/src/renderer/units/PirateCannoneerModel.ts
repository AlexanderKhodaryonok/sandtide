import * as THREE from "three";
import { FUSE_RED, SMOKE } from "../buildings/BuildingParts";
import { UnitPartBuilder } from "./UnitGeometry";

const C = {
  coat: 0x274c77,
  coatDark: 0x1b3554,
  coatWorn: 0x315b86,
  gold: 0xf2b705,
  shirtWhite: 0xe8dcc2,
  sashRed: 0xc93b2b,
  sashRedDark: 0x9f2c20,
  bandana: 0xe04836,
  bandanaDark: 0xb53527,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  beard: 0x2f2117,
  beardLight: 0x452f1e,
  belt: 0x5c3618,
  leather: 0x3b2a1e,
  boot: 0x2c2118,
  pegWood: 0xb98b4e,
  hat: 0x1b1f2a,
  bone: 0xf4ead2,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  fuse: 0xd9b27c,
  iron: 0x2f3338
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.74,
  metalness: 0.04
} as const;

/** Local rig layout of the one-legged cannoneer; heights are in world cells. */
export const CANNONEER_LAYOUT = {
  hipY: 0.18,
  headY: 0.185,
  headZ: 0.01,
  shoulderX: 0.148,
  shoulderY: 0.17,
  fuseTipY: -0.012,
  fuseTipZ: 0.245
} as const;

function bodyRadiusAt(y: number): number {
  return 0.145 + ((0.108 - 0.145) * (y - 0.1075)) / 0.135;
}

function addChestArc(
  b: UnitPartBuilder, y: number, height: number,
  thetaStart: number, thetaLength: number, color: number, offset: number
): void {
  const rTop = bodyRadiusAt(y + height * 0.5) + offset;
  const rBottom = bodyRadiusAt(y - height * 0.5) + offset;
  b.add(
    new THREE.CylinderGeometry(rTop, rBottom, height, 5, 1, true, thetaStart, thetaLength),
    color,
    { y, sz: 0.9 }
  );
}

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.88;
  // Ragged blue captain's coat with a patched, uneven hem.
  b.add(new THREE.CylinderGeometry(0.125, 0.174, 0.105, 12), C.coat, { y: 0.052, sz: zs });
  b.add(new THREE.BoxGeometry(0.075, 0.075, 0.022), C.coatWorn, {
    x: -0.115, y: 0.032, z: 0.075, ry: -0.72, rz: 0.12
  });
  b.add(new THREE.BoxGeometry(0.066, 0.06, 0.02), C.coatDark, {
    x: 0.095, y: 0.012, z: 0.09, ry: 0.62, rz: -0.1
  });
  // Barrel chest.
  b.add(new THREE.CylinderGeometry(0.108, 0.145, 0.135, 12), C.coat, { y: 0.175, sz: 0.9 });
  // Striped shirt showing through the open coat front.
  const stripeCenters = [0.135, 0.165, 0.195, 0.225];
  for (let i = 0; i < stripeCenters.length; i++) {
    addChestArc(
      b, stripeCenters[i], 0.031, -0.62, 1.24,
      i % 2 === 0 ? C.shirtWhite : C.sashRed, 0.004
    );
  }
  // Coat lapels with gold braid framing the open front.
  for (const side of [-1, 1]) {
    const start = side > 0 ? 0.62 : -1.42;
    addChestArc(b, 0.18, 0.128, start, 0.8, C.coatDark, 0.009);
    const trimStart = side > 0 ? 0.62 : -0.76;
    addChestArc(b, 0.18, 0.132, trimStart, 0.14, C.gold, 0.012);
  }
  // Open collar wrapping the back of the neck.
  b.add(new THREE.CylinderGeometry(0.095, 0.118, 0.042, 8, 1, true, 1.0, 4.28), C.coatDark, {
    y: 0.236, sz: 0.9
  });
  // Wide red sash with a knot and two hanging ends at the hip.
  b.add(new THREE.CylinderGeometry(0.155, 0.168, 0.062, 12), C.sashRed, {
    y: 0.102, sz: 0.92, rz: 0.08
  });
  b.add(new THREE.SphereGeometry(0.05, 7, 5), C.sashRed, {
    x: 0.158, y: 0.092, z: 0.018, sx: 0.7, sy: 0.9, sz: 0.85
  });
  b.add(new THREE.BoxGeometry(0.052, 0.15, 0.022), C.sashRed, {
    x: 0.17, y: 0.018, z: 0.03, rz: 0.16, rx: 0.08
  });
  b.add(new THREE.BoxGeometry(0.044, 0.115, 0.02), C.sashRedDark, {
    x: 0.175, y: 0.038, z: -0.018, rz: -0.12, rx: -0.05
  });
  // Split ragged coat tails trailing behind, one long and one torn short.
  b.add(new THREE.BoxGeometry(0.09, 0.19, 0.028), C.coat, {
    x: -0.06, y: 0.025, z: -0.135, rx: 0.32, ry: -0.12, rz: 0.06
  });
  b.add(new THREE.BoxGeometry(0.082, 0.15, 0.028), C.coatDark, {
    x: 0.07, y: 0.045, z: -0.132, rx: 0.3, ry: 0.16, rz: -0.09
  });
  b.add(new THREE.BoxGeometry(0.055, 0.09, 0.024), C.coatWorn, {
    x: -0.145, y: 0.038, z: -0.08, rx: 0.22, ry: -0.45, rz: 0.16
  });
  // Sheathed cutlass hanging from the sash on his left hip.
  b.add(new THREE.BoxGeometry(0.034, 0.21, 0.055), C.leather, {
    x: 0.185, y: -0.005, z: -0.045, rz: 0.36, rx: -0.12
  });
  b.add(new THREE.BoxGeometry(0.044, 0.03, 0.07), C.gold, {
    x: 0.145, y: 0.102, z: -0.052, rz: 0.36, rx: -0.12
  });
  b.add(new THREE.CylinderGeometry(0.02, 0.024, 0.07, 6), C.belt, {
    x: 0.135, y: 0.135, z: -0.055, rz: 0.36, rx: -0.12
  });
  b.add(new THREE.SphereGeometry(0.026, 6, 5), C.gold, { x: 0.122, y: 0.172, z: -0.058 });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.088, 11, 8), C.skin, {
    y: 0.06, z: 0.005, sx: 1.03, sz: 0.95
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.024, 6, 4), C.skinShade, {
      x: side * 0.088, y: 0.055, sx: 0.6, sz: 0.8
    });
  }
  b.add(new THREE.SphereGeometry(0.034, 8, 6), C.nose, { y: 0.056, z: 0.096, sy: 0.95 });
  // Red bandana tied around the skull under the hat, knotted at the back.
  b.add(new THREE.CylinderGeometry(0.091, 0.097, 0.036, 10), C.bandana, {
    y: 0.136, sz: 0.96
  });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), C.bandana, {
    y: 0.136, z: -0.098, sx: 1.2, sy: 0.9, sz: 0.7
  });
  b.add(new THREE.BoxGeometry(0.038, 0.095, 0.018), C.bandana, {
    x: 0.03, y: 0.082, z: -0.112, rz: 0.28, rx: 0.12
  });
  b.add(new THREE.BoxGeometry(0.034, 0.08, 0.018), C.bandanaDark, {
    x: -0.025, y: 0.09, z: -0.11, rz: -0.35, rx: 0.1
  });
  // Big bushy black beard with a curled moustache and lighter streaks.
  b.add(new THREE.SphereGeometry(0.072, 9, 7), C.beard, {
    y: 0.012, z: 0.06, sx: 1.12, sy: 0.92, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.05, 8, 6), C.beard, {
    y: -0.034, z: 0.06, sy: 0.95, sz: 0.75
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.044, 7, 5), C.beard, {
      x: side * 0.055, y: 0.046, z: 0.055, sx: 0.82, sy: 1.05, sz: 0.8
    });
    b.add(new THREE.SphereGeometry(0.04, 7, 4), C.beard, {
      x: side * 0.046, y: 0.046, z: 0.092, rz: side * 0.42, sx: 1.05, sy: 0.42, sz: 0.45
    });
  }
  for (const x of [-0.024, 0.016]) {
    b.add(new THREE.BoxGeometry(0.012, 0.075, 0.022), C.beardLight, {
      x, y: -0.002, z: 0.108, rz: x * 2.2
    });
  }
  // One visible eye with an angry brow; the other sits under a big black patch.
  b.add(new THREE.SphereGeometry(0.023, 7, 5), C.eyeWhite, {
    x: 0.034, y: 0.096, z: 0.079, sx: 0.9, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.011, 6, 4), C.pupil, {
    x: 0.037, y: 0.096, z: 0.092, sz: 0.45
  });
  b.add(new THREE.BoxGeometry(0.046, 0.013, 0.014), C.beard, {
    x: 0.032, y: 0.114, z: 0.086, rz: -0.28
  });
  b.add(new THREE.SphereGeometry(0.032, 8, 5), C.hat, {
    x: -0.035, y: 0.097, z: 0.078, sx: 0.95, sy: 0.9, sz: 0.35
  });
  // Absurdly huge captain's tricorn, raised just enough to show the face.
  b.add(new THREE.CylinderGeometry(0.245, 0.278, 0.03, 3), C.hat, { y: 0.158, ry: 0.52 });
  b.add(new THREE.CylinderGeometry(0.105, 0.152, 0.14, 10), C.hat, {
    y: 0.218, z: -0.01, rx: -0.04, rz: 0.03
  });
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const sx = Math.sin(angle);
    const cz = Math.cos(angle);
    b.add(new THREE.BoxGeometry(0.37, 0.11, 0.038), C.hat, {
      x: sx * 0.145, y: 0.208, z: cz * 0.145, ry: angle, rx: -0.36
    });
    b.add(new THREE.BoxGeometry(0.38, 0.024, 0.046), C.gold, {
      x: sx * 0.132, y: 0.259, z: cz * 0.132, ry: angle, rx: -0.36
    });
  }
  // Skull and crossed bones pinned to the cocked front flap of the hat.
  b.add(new THREE.BoxGeometry(0.086, 0.014, 0.016), C.bone, {
    y: 0.224, z: 0.176, rx: -0.36, rz: 0.62
  });
  b.add(new THREE.BoxGeometry(0.086, 0.014, 0.016), C.bone, {
    y: 0.224, z: 0.176, rx: -0.36, rz: -0.62
  });
  b.add(new THREE.SphereGeometry(0.032, 8, 6), C.bone, {
    y: 0.236, z: 0.18, rx: -0.36, sx: 1, sy: 0.92, sz: 0.55
  });
  b.add(new THREE.BoxGeometry(0.028, 0.022, 0.016), C.bone, {
    y: 0.212, z: 0.196, rx: -0.36
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.009, 5, 4), C.hat, {
      x: side * 0.012, y: 0.238, z: 0.2, sz: 0.5
    });
  }
  // Ragged scarlet plume tucked into the side of the hat.
  b.add(new THREE.ConeGeometry(0.03, 0.22, 5), C.bandana, {
    x: 0.15, y: 0.3, z: -0.04, rz: -0.72, rx: -0.18
  });
  b.add(new THREE.ConeGeometry(0.022, 0.14, 5), C.bandanaDark, {
    x: 0.12, y: 0.29, z: -0.03, rz: -0.92, rx: -0.12
  });
  // Chunky gold hoop earring.
  b.add(new THREE.TorusGeometry(0.027, 0.008, 5, 9), C.gold, {
    x: 0.098, y: 0.006, z: 0.018, ry: Math.PI / 2
  });
  return b.build();
}

function buildArmGeometry(holdingFuse: boolean): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.056, 8, 6), C.coat, { y: -0.006 });
  b.add(new THREE.CylinderGeometry(0.048, 0.056, 0.078, 8), C.coat, { y: -0.055 });
  // Red rag tied around the sleeve above a gold cuff.
  b.add(new THREE.CylinderGeometry(0.057, 0.058, 0.02, 8), C.sashRed, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.051, 0.053, 0.028, 8), C.gold, { y: -0.099 });
  b.add(new THREE.CylinderGeometry(0.035, 0.042, 0.05, 8), C.skinShade, { y: -0.13 });
  b.add(new THREE.SphereGeometry(0.044, 8, 6), C.skin, { y: -0.158, sy: 0.95 });
  if (holdingFuse) {
    // Slow-match fuse held up and forward, its tip smoking past the hand.
    b.add(new THREE.CylinderGeometry(0.011, 0.015, 0.3, 5), C.fuse, {
      y: -0.09, z: 0.115, rx: 1.02
    });
    b.add(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 5), C.iron, {
      y: -0.108, z: 0.087, rx: 1.02
    });
  }
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.062, 0.052, 0.045, 8), C.coatDark, { y: -0.024 });
  // Red rag tied around the stump above the peg.
  b.add(new THREE.CylinderGeometry(0.049, 0.05, 0.025, 8), C.sashRed, { y: -0.054 });
  b.add(new THREE.BoxGeometry(0.03, 0.07, 0.018), C.sashRedDark, {
    x: 0.045, y: -0.078, z: 0.012, rz: -0.28
  });
  // Sturdy wooden peg leg with iron bands and a ferrule cap.
  b.add(new THREE.CylinderGeometry(0.032, 0.042, 0.1, 7), C.pegWood, { y: -0.117 });
  b.add(new THREE.CylinderGeometry(0.044, 0.044, 0.018, 7), C.iron, { y: -0.086 });
  b.add(new THREE.CylinderGeometry(0.026, 0.034, 0.02, 7), C.iron, { y: -0.168 });
  return b.build();
}

const MATERIAL = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
const TORSO_GEO = buildTorsoGeometry();
const HEAD_GEO = buildHeadGeometry();
const ARM_GEO = buildArmGeometry(false);
const FUSE_ARM_GEO = buildArmGeometry(true);
const LEG_GEO = buildLegGeometry();
const EMBER_GEO = new THREE.SphereGeometry(0.026, 6, 5);
const SMOKE_GEO = new THREE.SphereGeometry(0.03, 6, 5);

export interface PirateCannoneerRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeft: THREE.Group;
  readonly armRight: THREE.Group;
  readonly ember: THREE.Mesh;
  readonly smokePuffs: readonly THREE.Mesh[];
}

/** Builds one cannoneer from shared vertex-coloured parts, with separate fuse-arm and hat groups. */
export function createPirateCannoneerRig(): PirateCannoneerRig {
  const root = new THREE.Group();
  root.rotation.order = "YXZ";

  const torso = new THREE.Group();
  torso.position.y = CANNONEER_LAYOUT.hipY;
  root.add(torso);
  torso.add(new THREE.Mesh(TORSO_GEO, MATERIAL));

  const head = new THREE.Group();
  head.position.set(0, CANNONEER_LAYOUT.headY, CANNONEER_LAYOUT.headZ);
  torso.add(head);
  head.add(new THREE.Mesh(HEAD_GEO, MATERIAL));

  const armLeft = new THREE.Group();
  armLeft.position.set(CANNONEER_LAYOUT.shoulderX, CANNONEER_LAYOUT.shoulderY, 0);
  torso.add(armLeft);
  armLeft.add(new THREE.Mesh(ARM_GEO, MATERIAL));

  const armRight = new THREE.Group();
  armRight.position.set(-CANNONEER_LAYOUT.shoulderX, CANNONEER_LAYOUT.shoulderY, 0);
  torso.add(armRight);
  armRight.add(new THREE.Mesh(FUSE_ARM_GEO, MATERIAL));
  const ember = new THREE.Mesh(EMBER_GEO, FUSE_RED);
  ember.position.set(0, CANNONEER_LAYOUT.fuseTipY, CANNONEER_LAYOUT.fuseTipZ);
  armRight.add(ember);
  const smokePuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const puff = new THREE.Mesh(SMOKE_GEO, SMOKE);
    puff.position.set(0, CANNONEER_LAYOUT.fuseTipY, CANNONEER_LAYOUT.fuseTipZ);
    armRight.add(puff);
    smokePuffs.push(puff);
  }

  const leg = new THREE.Mesh(LEG_GEO, MATERIAL);
  leg.position.set(0, CANNONEER_LAYOUT.hipY, 0);
  root.add(leg);

  return { root, torso, head, armLeft, armRight, ember, smokePuffs };
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/**
 * Poses the cannoneer procedurally: idle sway with a smoking fuse, and a
 * `brace` (covers his ears under the giant hat) / `kick` (recoil jolt) envelope.
 */
export function posePirateCannoneer(
  rig: PirateCannoneerRig, timeSec: number, brace: number, kick: number
): void {
  const b = clamp01(brace);
  const k = clamp01(kick);
  const L = CANNONEER_LAYOUT;
  const sway = Math.sin(timeSec * 2.2);
  const swaySlow = Math.sin(timeSec * 1.6 + 0.6);

  rig.torso.position.y = L.hipY + (1 - b) * sway * 0.004 - b * 0.024 + k * 0.026;
  rig.torso.rotation.x = b * 0.17 - k * 0.24;
  rig.torso.rotation.z = (1 - b) * swaySlow * 0.035 + k * 0.07;
  rig.head.rotation.z = (1 - b) * -swaySlow * 0.045 - b * 0.08 + k * 0.09;
  rig.head.rotation.x = (1 - b) * sway * 0.02 - b * 0.1 + k * 0.12;

  // Idle: the fuse arm holds the match forward; bracing claps both hands over the ears.
  const idleLeftX = 0.08 + sway * 0.04;
  const idleLeftZ = 0.12;
  const idleRightX = -0.62 + sway * 0.05;
  const idleRightZ = -0.16;
  rig.armLeft.rotation.x = idleLeftX * (1 - b) - 2.52 * b;
  rig.armLeft.rotation.z = idleLeftZ * (1 - b) - 0.46 * b;
  rig.armRight.rotation.x = idleRightX * (1 - b) - 2.46 * b;
  rig.armRight.rotation.z = idleRightZ * (1 - b) + 0.44 * b;

  // Ember flicker and two rising smoke puffs anchored to the fuse tip.
  const flicker = 0.78 + 0.4 * Math.abs(Math.sin(timeSec * 11.3));
  rig.ember.scale.setScalar(flicker);
  rig.ember.position.y = L.fuseTipY + Math.sin(timeSec * 7.1) * 0.002;
  for (let i = 0; i < rig.smokePuffs.length; i++) {
    const puff = rig.smokePuffs[i];
    const phase = (timeSec * 1.25 + i * 0.5) % 1;
    puff.position.set(
      Math.sin(timeSec * 2.6 + i * 2.1) * 0.035 * phase,
      L.fuseTipY + 0.025 + phase * 0.13,
      L.fuseTipZ - phase * 0.045
    );
    puff.scale.setScalar(0.32 + phase * 0.95);
  }
}
