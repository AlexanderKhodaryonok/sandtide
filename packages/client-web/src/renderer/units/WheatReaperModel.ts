import * as THREE from "three";
import { UnitPartBuilder } from "./UnitGeometry";

const C = {
  skin: 0xd99a6c,
  skinShade: 0xc48358,
  nose: 0xdd9566,
  stubble: 0x4b2f20,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  patch: 0x15171c,
  bandana: 0xb3261e,
  bandanaDark: 0x7d1a16,
  shirt: 0xe9d8b5,
  stripe: 0xb27a33,
  apron: 0x7c4a2d,
  apronDark: 0x56311c,
  leather: 0x4f3220,
  glove: 0x8d5a31,
  gold: 0xe8b923,
  pants: 0x4a3c2e,
  boot: 0x33241a,
  straw: 0xe8c65c,
  strawDark: 0xb98b2e,
  strawLight: 0xf3d77a,
  wheat: 0xeabf4c,
  wheatLight: 0xf5d873,
  wheatDark: 0xc28f2f,
  tie: 0x8a5a2b,
  blade: 0xd7dee6,
  bladeDark: 0x9aa3ab,
  handle: 0x6b4423
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.78,
  metalness: 0.04
} as const;

export const WHEAT_REAPER_LAYOUT = {
  hipY: 0.17,
  legX: 0.074,
  armX: 0.15,
  armY: 0.145,
  headY: 0.22,
  bundleX: 0.06,
  bundleY: 0.27,
  bundleZ: -0.12
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.84;
  b.add(new THREE.CylinderGeometry(0.112, 0.13, 0.07, 10), C.stripe, { y: 0.04, sz: zs });
  b.add(new THREE.CylinderGeometry(0.124, 0.126, 0.062, 10), C.shirt, { y: 0.098, sz: zs });
  b.add(new THREE.CylinderGeometry(0.13, 0.132, 0.055, 10), C.stripe, { y: 0.148, sz: zs });
  b.add(new THREE.CylinderGeometry(0.105, 0.122, 0.045, 10), C.shirt, { y: 0.19, sz: zs });
  b.add(new THREE.CylinderGeometry(0.136, 0.139, 0.034, 10), C.leather, { y: 0.014, sz: zs * 1.01 });
  b.add(new THREE.BoxGeometry(0.056, 0.046, 0.026), C.gold, { y: 0.014, z: 0.119 });
  // Leather harvest apron with a chest bib, shoulder straps and a front pocket.
  b.add(new THREE.BoxGeometry(0.248, 0.235, 0.034), C.apron, { y: 0.09, z: 0.118, rx: -0.05 });
  b.add(new THREE.BoxGeometry(0.205, 0.072, 0.034), C.apron, { y: 0.215, z: 0.108, rx: -0.1 });
  b.add(new THREE.BoxGeometry(0.242, 0.03, 0.038), C.apronDark, { y: 0.2, z: 0.122, rx: -0.08 });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.028, 0.17, 0.024), C.apronDark, {
      x: side * 0.086, y: 0.265, z: 0.07, rx: -0.48, rz: side * -0.25
    });
  }
  b.add(new THREE.BoxGeometry(0.105, 0.072, 0.026), C.apronDark, { y: 0.052, z: 0.14, rx: -0.04 });
  b.add(new THREE.BoxGeometry(0.082, 0.048, 0.024), C.apron, { y: 0.058, z: 0.146, rx: -0.04 });
  // Wheat-ear emblem pinned to the bib.
  b.add(new THREE.CylinderGeometry(0.007, 0.008, 0.1, 5), C.wheatLight, { y: 0.163, z: 0.145, rx: -0.08 });
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    b.add(new THREE.SphereGeometry(0.016, 6, 4), C.wheat, {
      x: side * 0.014, y: 0.185 + i * 0.014, z: 0.148, rz: side * 0.55, sy: 1.5
    });
  }
  // Belt pouch and a coil of harvest twine.
  b.add(new THREE.BoxGeometry(0.07, 0.072, 0.06), C.apronDark, { x: -0.135, y: 0.01, z: 0.03 });
  b.add(new THREE.TorusGeometry(0.042, 0.011, 5, 9), C.tie, {
    x: 0.142, y: 0.02, z: 0.025, ry: Math.PI / 2, rx: 0.15
  });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.104, 11, 8), C.skin, { y: 0.085, z: 0.01, sx: 1.05, sz: 1 });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.03, 7, 5), C.skinShade, {
      x: side * 0.105, y: 0.082, z: 0.005, sx: 0.55, sz: 0.8
    });
  }
  // Heavy stubble, chin tuft and moustache.
  b.add(new THREE.SphereGeometry(0.094, 10, 7), C.stubble, {
    y: 0.045, z: 0.035, sx: 1.02, sy: 0.62, sz: 0.86
  });
  b.add(new THREE.ConeGeometry(0.034, 0.07, 5), C.stubble, { y: 0.002, z: 0.075, rx: 0.2 });
  b.add(new THREE.SphereGeometry(0.031, 8, 6), C.nose, { y: 0.068, z: 0.108, sy: 0.98 });
  b.add(new THREE.SphereGeometry(0.024, 7, 5), C.skinShade, { y: 0.062, z: 0.132, sx: 0.72, sy: 0.72 });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.028, 7, 5), C.stubble, {
      x: side * 0.032, y: 0.045, z: 0.108, rz: side * 0.45, sx: 1.2, sy: 0.42, sz: 0.42
    });
  }
  b.add(new THREE.BoxGeometry(0.038, 0.01, 0.018), 0x2a1712, { y: 0.028, z: 0.111 });
  // One bright eye and a pirate eyepatch with a skewed strap.
  b.add(new THREE.SphereGeometry(0.023, 7, 5), C.eyeWhite, { x: -0.043, y: 0.108, z: 0.092, sy: 1.05, sz: 0.45 });
  b.add(new THREE.SphereGeometry(0.0105, 6, 5), C.pupil, { x: -0.043, y: 0.108, z: 0.103, sz: 0.45 });
  b.add(new THREE.BoxGeometry(0.058, 0.014, 0.018), C.stubble, { x: -0.046, y: 0.134, z: 0.099, rz: -0.12 });
  b.add(new THREE.SphereGeometry(0.039, 8, 6), C.patch, { x: 0.043, y: 0.108, z: 0.096, sx: 1, sy: 0.95, sz: 0.28 });
  b.add(new THREE.BoxGeometry(0.2, 0.017, 0.02), C.patch, { x: 0.002, y: 0.13, z: 0.088, rz: 0.16 });
  // Gold hoop earring.
  b.add(new THREE.TorusGeometry(0.025, 0.007, 5, 10), C.gold, { x: -0.118, y: 0.05, z: 0.01, ry: 0.25 });
  // Red bandana tied over the crown, knot tails trailing behind.
  b.add(new THREE.CylinderGeometry(0.106, 0.112, 0.062, 12), C.bandana, { y: 0.143, z: 0.003 });
  b.add(new THREE.SphereGeometry(0.034, 7, 5), C.bandanaDark, { x: 0.07, y: 0.148, z: -0.088 });
  b.add(new THREE.ConeGeometry(0.028, 0.13, 5), C.bandana, {
    x: 0.105, y: 0.095, z: -0.1, rz: -0.45, rx: 0.25
  });
  b.add(new THREE.ConeGeometry(0.024, 0.095, 5), C.bandanaDark, {
    x: 0.04, y: 0.105, z: -0.105, rz: 0.35, rx: -0.15
  });
  // Broad crooked straw hat; its red band doubles as the bandana wrap.
  b.add(new THREE.CylinderGeometry(0.205, 0.218, 0.024, 14), C.straw, {
    y: 0.188, z: 0.004, rx: 0.06, rz: -0.05
  });
  b.add(new THREE.CylinderGeometry(0.095, 0.128, 0.135, 12), C.straw, {
    y: 0.262, z: 0.0, rx: 0.04, rz: -0.04
  });
  b.add(new THREE.CylinderGeometry(0.131, 0.135, 0.03, 12), C.bandana, {
    y: 0.206, z: 0.002, rx: 0.04, rz: -0.04
  });
  b.add(new THREE.SphereGeometry(0.092, 9, 6), C.strawLight, { y: 0.33, z: -0.003, sy: 0.28 });
  // Straw patches and a golden wheat sprig tucked into the hatband.
  b.add(new THREE.BoxGeometry(0.075, 0.022, 0.12), C.strawDark, { x: -0.115, y: 0.194, z: 0.05, ry: 0.4, rz: 0.06 });
  b.add(new THREE.BoxGeometry(0.065, 0.018, 0.09), C.strawLight, { x: 0.07, y: 0.198, z: 0.125, ry: -0.3, rz: -0.08 });
  b.add(new THREE.CylinderGeometry(0.007, 0.008, 0.16, 5), C.wheatLight, {
    x: 0.14, y: 0.265, z: 0.068, rz: -0.55, rx: 0.25
  });
  for (let i = 0; i < 3; i++) {
    b.add(new THREE.SphereGeometry(0.018, 6, 4), i === 0 ? C.wheatLight : C.wheat, {
      x: 0.168 + i * 0.018, y: 0.312 + i * 0.022, z: 0.075, rz: -0.55, sy: 1.5
    });
  }
  // A single wheat stalk clenched in the teeth.
  b.add(new THREE.CylinderGeometry(0.006, 0.007, 0.17, 5), C.wheat, {
    x: -0.08, y: 0.032, z: 0.11, rz: 1.1, rx: 0.25
  });
  b.add(new THREE.SphereGeometry(0.017, 6, 4), C.wheatLight, {
    x: -0.158, y: 0.004, z: 0.125, rz: 1.1, sy: 1.5
  });
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.054, 8, 6), C.stripe, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.05, 0.052, 0.062, 8), C.shirt, { y: -0.058 });
  b.add(new THREE.CylinderGeometry(0.053, 0.055, 0.024, 8), C.stripe, { y: -0.032 });
  b.add(new THREE.CylinderGeometry(0.044, 0.046, 0.07, 8), C.apron, { y: -0.115 });
  b.add(new THREE.CylinderGeometry(0.048, 0.048, 0.022, 8), C.apronDark, { y: -0.088 });
  b.add(new THREE.SphereGeometry(0.046, 8, 6), C.skin, { y: -0.158, sy: 0.95 });
  b.add(new THREE.SphereGeometry(0.042, 8, 6), C.glove, { y: -0.178, sy: 0.9 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.056, 0.06, 0.078, 8), C.pants, { y: -0.039 });
  b.add(new THREE.CylinderGeometry(0.061, 0.063, 0.06, 8), C.boot, { y: -0.103 });
  b.add(new THREE.SphereGeometry(0.052, 8, 6), C.boot, { y: -0.128, z: 0.03, sx: 1.05, sy: 0.5 });
  return b.build();
}

function buildBundleGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = [-0.052, -0.018, 0.018, 0.052];
  for (let i = 0; i < zs.length; i++) {
    const lift = i === 1 || i === 2 ? 0.014 : 0;
    b.add(new THREE.CylinderGeometry(0.02, 0.022, 0.46, 6), i % 2 === 0 ? C.wheat : C.wheatLight, {
      y: lift, z: zs[i], rz: Math.PI / 2
    });
    b.add(new THREE.SphereGeometry(0.032, 6, 5), i % 3 === 0 ? C.wheatDark : C.wheatLight, {
      x: 0.235, y: lift, z: zs[i], sx: 1.8, sy: 0.9, sz: 0.9
    });
  }
  b.add(new THREE.TorusGeometry(0.068, 0.014, 5, 10).rotateY(Math.PI / 2), C.tie, { x: 0.02 });
  b.add(new THREE.TorusGeometry(0.068, 0.012, 5, 10).rotateY(Math.PI / 2), C.tie, { x: -0.11 });
  return b.build();
}

function buildSickleGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  // Wooden grip with a gold pommel, extending forward along +Z from the hand.
  b.add(new THREE.CylinderGeometry(0.017, 0.021, 0.19, 7), C.handle, { z: 0.095, rx: Math.PI / 2 });
  b.add(new THREE.SphereGeometry(0.028, 7, 5), C.gold, { z: -0.01 });
  b.add(new THREE.CylinderGeometry(0.025, 0.023, 0.046, 7), C.bladeDark, { z: 0.19, rx: Math.PI / 2 });
  // Deep curved cutlass-sickle blade. Shape x maps to forward Z after rotation.
  const centerU = 0.205;
  const centerV = 0.025;
  const outer = 0.212;
  const inner = 0.148;
  const start = Math.PI * 1.02;
  const end = Math.PI * 0.27;
  const steps = 14;
  const shape = new THREE.Shape();
  for (let i = 0; i <= steps; i++) {
    const angle = start + (end - start) * (i / steps);
    const u = centerU + Math.cos(angle) * outer;
    const v = centerV + Math.sin(angle) * outer;
    if (i === 0) shape.moveTo(u, v);
    else shape.lineTo(u, v);
  }
  for (let i = steps; i >= 0; i--) {
    const angle = start + (end - start) * (i / steps);
    const u = centerU + Math.cos(angle) * inner;
    const v = centerV + Math.sin(angle) * inner;
    shape.lineTo(u, v);
  }
  shape.closePath();
  const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.024, bevelEnabled: false, curveSegments: 1 });
  blade.rotateY(-Math.PI / 2);
  blade.translate(0.012, 0, 0);
  b.add(blade, C.blade);
  // A dark spine strip and glowing sharp edge read as forged steel.
  const edge = new THREE.CylinderGeometry(0.012, 0.012, 0.02, 5);
  b.add(edge, C.bladeDark, { x: 0.0, y: 0.012, z: 0.22, rx: 0.9 });
  return b.build();
}

export interface WheatReaperGeometrySet {
  readonly material: THREE.MeshStandardMaterial;
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  readonly bundle: THREE.BufferGeometry;
  readonly sickle: THREE.BufferGeometry;
  dispose(): void;
}

export function createWheatReaperGeometrySet(): WheatReaperGeometrySet {
  const material = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
  const torso = buildTorsoGeometry();
  const head = buildHeadGeometry();
  const arm = buildArmGeometry();
  const leg = buildLegGeometry();
  const bundle = buildBundleGeometry();
  const sickle = buildSickleGeometry();
  return {
    material, torso, head, arm, leg, bundle, sickle,
    dispose(): void {
      material.dispose();
      torso.dispose();
      head.dispose();
      arm.dispose();
      leg.dispose();
      bundle.dispose();
      sickle.dispose();
    }
  };
}

export interface WheatReaperRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Mesh;
  readonly armLeft: THREE.Mesh;
  readonly armRight: THREE.Mesh;
  readonly legLeft: THREE.Mesh;
  readonly legRight: THREE.Mesh;
  readonly bundle: THREE.Mesh;
  readonly sickle: THREE.Mesh;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = false;
  result.receiveShadow = false;
  return result;
}

/** Builds the separable reaper miniature. Add it to the scene and pose it with poseWheatReaper. */
export function createWheatReaperRig(geometry: WheatReaperGeometrySet): WheatReaperRig {
  const L = WHEAT_REAPER_LAYOUT;
  const root = new THREE.Group();
  root.rotation.order = "YXZ";
  const torso = new THREE.Group();
  torso.position.y = L.hipY;
  root.add(torso);
  torso.add(mesh(geometry.torso, geometry.material));
  const head = mesh(geometry.head, geometry.material);
  head.position.set(0, L.headY, 0.005);
  torso.add(head);
  const armLeft = mesh(geometry.arm, geometry.material);
  armLeft.position.set(L.armX, L.armY, 0);
  armLeft.rotation.z = 0.12;
  torso.add(armLeft);
  const armRight = mesh(geometry.arm, geometry.material);
  armRight.position.set(-L.armX, L.armY, 0);
  armRight.rotation.z = -0.12;
  torso.add(armRight);
  const sickle = mesh(geometry.sickle, geometry.material);
  sickle.position.set(0, -0.175, 0.02);
  sickle.rotation.set(-0.08, 0.12, -0.1);
  armRight.add(sickle);
  const bundle = mesh(geometry.bundle, geometry.material);
  bundle.position.set(L.bundleX, L.bundleY, L.bundleZ);
  bundle.rotation.set(0.2, 0.25, 1.05);
  bundle.visible = false;
  torso.add(bundle);
  const legLeft = mesh(geometry.leg, geometry.material);
  legLeft.position.set(L.legX, L.hipY, 0);
  root.add(legLeft);
  const legRight = mesh(geometry.leg, geometry.material);
  legRight.position.set(-L.legX, L.hipY, 0);
  root.add(legRight);
  return { root, torso, head, armLeft, armRight, legLeft, legRight, bundle, sickle };
}

export type WheatReaperPose = "idle" | "walk" | "reap" | "carry" | "carryWalk";

/** Procedural reaper animation: wide cutlass-sickle sweeps, sheaf carry and rolling gait. */
export function poseWheatReaper(
  rig: WheatReaperRig, phase: number, pose: WheatReaperPose
): void {
  const L = WHEAT_REAPER_LAYOUT;
  const sin = Math.sin(phase);
  const carrying = pose === "carry" || pose === "carryWalk";
  const moving = pose === "walk" || pose === "carryWalk";
  const reaping = pose === "reap";
  rig.legLeft.rotation.x = moving ? sin * 0.58 : 0;
  rig.legRight.rotation.x = moving ? -sin * 0.58 : 0;
  rig.torso.position.y = L.hipY + (moving ? Math.abs(sin) * 0.015 :
    reaping ? Math.sin(phase * 2) * 0.008 : Math.sin(phase) * 0.004);
  rig.torso.rotation.z = moving ? sin * 0.1 : reaping ? -0.07 + Math.sin(phase * 2) * 0.04 : 0;
  rig.torso.rotation.x = reaping ? 0.3 + Math.sin(phase * 2) * 0.12 : moving ? 0.05 : 0;
  rig.head.rotation.x = reaping ? 0.2 : moving ? -0.04 : 0;
  rig.head.rotation.z = reaping ? Math.sin(phase) * 0.05 : 0;

  if (reaping) {
    rig.armRight.rotation.x = -1.2 + Math.sin(phase * 2) * 0.78;
    rig.armRight.rotation.z = -0.28 + Math.cos(phase * 2) * 0.24;
    rig.armLeft.rotation.x = -0.62 - Math.sin(phase * 2) * 0.16;
    rig.armLeft.rotation.z = 0.28;
  } else if (moving) {
    if (carrying) {
      rig.armLeft.rotation.x = -0.55 + sin * 0.05;
      rig.armRight.rotation.x = -0.1 + sin * 0.16;
      rig.armLeft.rotation.z = 0.18;
      rig.armRight.rotation.z = -0.16;
    } else {
      rig.armLeft.rotation.x = -sin * 0.5;
      rig.armRight.rotation.x = sin * 0.24 - 0.12;
      rig.armLeft.rotation.z = 0.12;
      rig.armRight.rotation.z = -0.16;
    }
  } else if (carrying) {
    rig.armLeft.rotation.x = -0.55;
    rig.armRight.rotation.x = -0.1 + Math.sin(phase) * 0.04;
    rig.armLeft.rotation.z = 0.18;
    rig.armRight.rotation.z = -0.16;
  } else {
    rig.armLeft.rotation.x = Math.sin(phase) * 0.04;
    rig.armRight.rotation.x = -0.08 + Math.sin(phase) * 0.04;
    rig.armLeft.rotation.z = 0.12;
    rig.armRight.rotation.z = -0.16;
  }
  rig.bundle.visible = carrying;
  if (carrying) rig.bundle.rotation.z = 1.05 + sin * 0.05;
}
