import * as THREE from "three";
import { UnitPartBuilder } from "./UnitGeometry";

const Q = {
  shirt: 0xd8cdb6,
  shirtShade: 0xb8ad96,
  vest: 0x4f545c,
  vestDark: 0x343a42,
  apron: 0x8a5630,
  apronDark: 0x59351d,
  rust: 0xa64b2a,
  rustDark: 0x7c3520,
  skin: 0xe4a274,
  skinShade: 0xcf8860,
  nose: 0xd87a5c,
  beard: 0x5a3a22,
  mustache: 0x6b4528,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  patch: 0x231b17,
  bandana: 0xb8322d,
  bandanaDark: 0x872321,
  hat: 0x3b2a1e,
  hatDark: 0x241811,
  gold: 0xe0ad3c,
  trousers: 0x34383f,
  boot: 0x2e1c12,
  bootDark: 0x1f130d,
  glove: 0x6b4423,
  gloveDark: 0x4a2e17,
  wood: 0xb98a52,
  iron: 0x7f8c99,
  ironDark: 0x3d4854,
  steel: 0xaab4c0,
  stone: 0x94a3b8,
  stoneDark: 0x64748b,
  dust: 0xcbd5e1
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.78,
  metalness: 0.04
} as const;

/** Local rig layout of the miniature pirate quarryman; heights are in unscaled worker units. */
export const QUARRYMAN_LAYOUT = {
  hipY: 0.17,
  legX: 0.072,
  armX: 0.16,
  armY: 0.15,
  headY: 0.225,
  handY: -0.182,
  chunkY: 0.225,
  chunkZ: -0.075,
  blobRadius: 0.25
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.96;
  b.add(new THREE.CylinderGeometry(0.14, 0.17, 0.085, 11), Q.shirtShade, { y: 0.03, sz: zs });
  b.add(new THREE.CylinderGeometry(0.135, 0.15, 0.09, 11), Q.shirt, { y: 0.105, sz: zs });
  b.add(new THREE.CylinderGeometry(0.118, 0.14, 0.072, 11), Q.vest, { y: 0.178, sz: zs });
  b.add(new THREE.CylinderGeometry(0.09, 0.115, 0.036, 10), Q.vestDark, { y: 0.22, sz: zs });
  b.add(new THREE.CylinderGeometry(0.066, 0.086, 0.026, 9), Q.bandana, { y: 0.238, sz: zs });
  b.add(new THREE.CylinderGeometry(0.056, 0.066, 0.03, 8), Q.skinShade, { y: 0.252, sz: zs });
  // Rolled sleeves and graphite vest lapels.
  for (const side of [-1, 1]) {
    b.add(new THREE.CylinderGeometry(0.064, 0.07, 0.04, 8), Q.shirtShade, {
      x: side * 0.115, y: 0.17, z: -0.01
    });
    b.add(new THREE.BoxGeometry(0.045, 0.17, 0.026), Q.vestDark, {
      x: side * 0.062, y: 0.155, z: 0.112, rz: side * 0.16
    });
  }
  // Heavy stonecutter's leather apron with a dusty patch and rust straps.
  b.add(new THREE.BoxGeometry(0.205, 0.21, 0.034), Q.apron, { y: 0.105, z: 0.118, rx: 0.05 });
  b.add(new THREE.BoxGeometry(0.16, 0.13, 0.03), Q.apronDark, { y: 0.012, z: 0.124, rx: 0.03 });
  b.add(new THREE.BoxGeometry(0.065, 0.055, 0.012), Q.dust, {
    x: 0.055, y: 0.075, z: 0.139, rz: -0.22, rx: 0.03
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.03, 0.125, 0.022), Q.rust, {
      x: side * 0.092, y: 0.195, z: 0.11, rz: side * 0.14
    });
    b.add(new THREE.BoxGeometry(0.022, 0.04, 0.02), Q.gold, {
      x: side * 0.092, y: 0.135, z: 0.126
    });
  }
  // Tool belt with a brass buckle and two chisels tucked at the hip.
  b.add(new THREE.CylinderGeometry(0.155, 0.16, 0.034, 11), Q.apronDark, { y: 0.058, sz: zs });
  b.add(new THREE.BoxGeometry(0.056, 0.045, 0.026), Q.gold, { x: 0.022, y: 0.058, z: 0.146 });
  for (let i = 0; i < 2; i++) {
    b.add(new THREE.CylinderGeometry(0.013, 0.015, 0.115, 6), Q.wood, {
      x: -0.115 - i * 0.026, y: 0.075, z: 0.075, rz: 0.18 + i * 0.12
    });
    b.add(new THREE.CylinderGeometry(0.017, 0.012, 0.04, 6), Q.steel, {
      x: -0.126 - i * 0.026, y: 0.135, z: 0.075, rz: 0.18 + i * 0.12
    });
  }
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.108, 11, 8), Q.skin, { y: 0.085, z: 0.01, sx: 1.07, sz: 1 });
  b.add(new THREE.SphereGeometry(0.031, 7, 5), Q.skinShade, {
    x: 0.108, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.031, 7, 5), Q.skinShade, {
    x: -0.108, y: 0.085, z: 0.005, sx: 0.55, sz: 0.8
  });
  b.add(new THREE.SphereGeometry(0.038, 8, 6), Q.nose, { y: 0.07, z: 0.115, sy: 0.95 });
  // Left eye; the right eye is hidden under a leather eyepatch.
  b.add(new THREE.SphereGeometry(0.024, 7, 5), Q.eyeWhite, {
    x: -0.044, y: 0.112, z: 0.095, sy: 1.05, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.011, 6, 5), Q.pupil, {
    x: -0.044, y: 0.112, z: 0.107, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.035, 8, 6), Q.patch, {
    x: 0.045, y: 0.112, z: 0.095, sy: 0.95, sz: 0.38
  });
  b.add(new THREE.BoxGeometry(0.215, 0.016, 0.02), Q.patch, {
    y: 0.135, z: 0.086, rz: 0.16, rx: -0.08
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.055, 0.016, 0.024), Q.beard, {
      x: side * 0.045, y: 0.142, z: 0.098, rz: side * 0.25
    });
    b.add(new THREE.SphereGeometry(0.04, 7, 5), Q.mustache, {
      x: side * 0.05, y: 0.05, z: 0.105, rz: side * 0.38, sx: 1.3, sy: 0.48, sz: 0.5
    });
  }
  // Chunky beard with stone-dust streaks.
  b.add(new THREE.SphereGeometry(0.08, 8, 6), Q.beard, { y: 0.002, z: 0.055, sy: 0.86, sz: 0.74 });
  b.add(new THREE.SphereGeometry(0.036, 6, 5), Q.beard, { x: 0.078, y: 0.042, z: 0.05, sy: 1.1 });
  b.add(new THREE.SphereGeometry(0.036, 6, 5), Q.beard, { x: -0.078, y: 0.042, z: 0.05, sy: 1.1 });
  b.add(new THREE.SphereGeometry(0.026, 6, 4), Q.dust, {
    x: -0.035, y: 0.005, z: 0.118, sy: 0.7, sz: 0.4
  });
  // Gold hoop earring on the visible ear.
  b.add(new THREE.TorusGeometry(0.02, 0.006, 5, 10), Q.gold, {
    x: -0.112, y: 0.05, z: 0.01, rz: 0.2
  });
  // Battered leather tricorn: crown, rust band, three upturned brim lobes and a pin.
  b.add(new THREE.CylinderGeometry(0.078, 0.098, 0.085, 8), Q.hat, { y: 0.19, z: -0.004 });
  b.add(new THREE.CylinderGeometry(0.101, 0.106, 0.028, 8), Q.rust, { y: 0.157, z: -0.004 });
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.52;
    b.add(new THREE.SphereGeometry(0.078, 8, 5), i === 1 ? Q.hatDark : Q.hat, {
      x: Math.sin(angle) * 0.09, y: 0.158, z: Math.cos(angle) * 0.09,
      ry: angle, sx: 1.28, sy: 0.26, sz: 0.82
    });
  }
  b.add(new THREE.SphereGeometry(0.018, 6, 4), Q.gold, { y: 0.165, z: 0.108 });
  b.add(new THREE.ConeGeometry(0.028, 0.12, 4), Q.rust, {
    x: 0.105, y: 0.20, z: -0.02, rz: -0.72, sz: 0.45
  });
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.058, 8, 6), Q.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.05, 0.055, 0.072, 8), Q.shirt, { y: -0.056 });
  b.add(new THREE.CylinderGeometry(0.061, 0.061, 0.026, 8), Q.shirtShade, { y: -0.101 });
  b.add(new THREE.CylinderGeometry(0.047, 0.043, 0.07, 8), Q.skin, { y: -0.138 });
  // Thick leather quarry glove with a rust-trimmed cuff.
  b.add(new THREE.CylinderGeometry(0.052, 0.048, 0.05, 8), Q.glove, { y: -0.158 });
  b.add(new THREE.CylinderGeometry(0.054, 0.054, 0.018, 8), Q.rust, { y: -0.132 });
  b.add(new THREE.SphereGeometry(0.05, 8, 6), Q.gloveDark, { y: -0.183, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.06, 0.064, 0.085, 8), Q.trousers, { y: -0.04 });
  b.add(new THREE.BoxGeometry(0.07, 0.055, 0.024), Q.apronDark, { y: -0.045, z: 0.055 });
  b.add(new THREE.CylinderGeometry(0.066, 0.064, 0.034, 8), Q.apronDark, { y: -0.084 });
  b.add(new THREE.CylinderGeometry(0.06, 0.064, 0.072, 8), Q.boot, { y: -0.115 });
  b.add(new THREE.CylinderGeometry(0.066, 0.066, 0.02, 8), Q.rustDark, { y: -0.082 });
  b.add(new THREE.SphereGeometry(0.056, 8, 6), Q.bootDark, {
    y: -0.146, z: 0.036, sx: 1.05, sy: 0.52, sz: 1.2
  });
  return b.build();
}

/** Heavy two-pointed pickaxe built along local +Y with its grip at the origin. */
function buildPickaxeGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.016, 0.021, 0.4, 6), Q.wood, { y: 0.175 });
  b.add(new THREE.SphereGeometry(0.026, 6, 5), Q.wood, { y: 0.378, sy: 0.75 });
  b.add(new THREE.SphereGeometry(0.025, 6, 5), Q.wood, { y: -0.026, sy: 0.8 });
  b.add(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 7), Q.rust, { y: 0.305 });
  b.add(new THREE.BoxGeometry(0.115, 0.075, 0.07), Q.iron, { y: 0.33 });
  b.add(new THREE.ConeGeometry(0.058, 0.175, 4), Q.steel, {
    x: 0.145, y: 0.33, rz: -Math.PI / 2, sz: 0.72
  });
  b.add(new THREE.ConeGeometry(0.058, 0.175, 4), Q.steel, {
    x: -0.145, y: 0.33, rz: Math.PI / 2, sz: 0.72
  });
  b.add(new THREE.BoxGeometry(0.03, 0.085, 0.075), Q.ironDark, { y: 0.33 });
  return b.build();
}

/** Rough granite chunk carried on the quarryman's shoulder. */
function buildChunkGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.IcosahedronGeometry(0.105, 0), Q.stone, { sx: 1.18, sy: 0.86, sz: 0.95 });
  b.add(new THREE.DodecahedronGeometry(0.066, 0), Q.stoneDark, {
    x: 0.065, y: 0.028, z: -0.02, rz: 0.5, sx: 1.1, sy: 0.8, sz: 0.9
  });
  b.add(new THREE.BoxGeometry(0.055, 0.04, 0.05), Q.dust, { x: -0.055, y: 0.045, z: 0.03, rz: 0.4 });
  return b.build();
}

export interface QuarrymanGeometrySet {
  readonly material: THREE.MeshStandardMaterial;
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  readonly pickaxe: THREE.BufferGeometry;
  readonly chunk: THREE.BufferGeometry;
  dispose(): void;
}

export function createQuarrymanGeometrySet(): QuarrymanGeometrySet {
  const material = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
  const torso = buildTorsoGeometry();
  const head = buildHeadGeometry();
  const arm = buildArmGeometry();
  const leg = buildLegGeometry();
  const pickaxe = buildPickaxeGeometry();
  const chunk = buildChunkGeometry();
  return {
    material, torso, head, arm, leg, pickaxe, chunk,
    dispose(): void {
      material.dispose();
      torso.dispose();
      head.dispose();
      arm.dispose();
      leg.dispose();
      pickaxe.dispose();
      chunk.dispose();
    }
  };
}
