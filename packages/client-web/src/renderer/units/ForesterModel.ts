import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { UnitPartBuilder } from "./UnitGeometry";

const F = {
  shirt: 0xe6d4ae,
  shirtShade: 0xcbb58e,
  sash: 0xa52a2a,
  sashDark: 0x7d1f21,
  leather: 0x5b3a22,
  leatherDark: 0x3a2415,
  rope: 0xd2b074,
  brass: 0xe0ad3c,
  gold: 0xf2c14e,
  skin: 0xe9a77c,
  skinShade: 0xd89268,
  nose: 0xdf8e69,
  scar: 0xb05a4a,
  eyeWhite: 0xffffff,
  pupil: 0x14181f,
  brow: 0x4f2e18,
  mustache: 0x5f371c,
  beard: 0x6b3e22,
  bandana: 0xb8322d,
  bandanaDark: 0x872321,
  patch: 0x171310,
  patchStrap: 0x1d1612,
  glove: 0x5c3a20,
  trousers: 0x3e3937,
  boot: 0x2e1c12,
  bootDark: 0x1f130d,
  hat: 0x2f2118,
  hatEdge: 0x3f2c20,
  leaf: 0x3f7d3a,
  leafLight: 0x84cc16,
  leafBright: 0x65c04a,
  wood: 0xa87945,
  woodDark: 0x5c3a20,
  iron: 0x7f8c99,
  ironDark: 0x3d4854
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.76,
  metalness: 0.03
} as const;

const FULL_TURN = Math.PI * 2;

/** Local rig layout of the miniature forester; heights are in unscaled worker units. */
export const FORESTER_LAYOUT = {
  hipY: 0.17,
  legX: 0.07,
  armX: 0.145,
  armY: 0.14,
  headY: 0.22,
  shovelX: -0.17,
  shovelY: 0.1,
  shovelZ: 0.03,
  blobRadius: 0.22
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.9;
  // Loose cream shirt under an open leather waistcoat: a scruffy pirate quartermaster.
  b.add(new THREE.CylinderGeometry(0.128, 0.158, 0.075, 11), F.shirtShade, { y: 0.033, sz: zs });
  b.add(new THREE.CylinderGeometry(0.12, 0.135, 0.085, 11), F.shirt, { y: 0.105, sz: zs });
  b.add(new THREE.CylinderGeometry(0.103, 0.123, 0.07, 11), F.shirt, { y: 0.175, sz: zs });
  b.add(new THREE.CylinderGeometry(0.08, 0.1, 0.035, 10), F.shirtShade, { y: 0.213, sz: zs });
  b.add(new THREE.CylinderGeometry(0.064, 0.08, 0.024, 9), F.skinShade, { y: 0.232, sz: zs });

  // Open waistcoat panels, shoulder straps and back.
  b.add(new THREE.BoxGeometry(0.076, 0.18, 0.03), F.leather, { x: 0.088, y: 0.125, z: 0.098, rz: -0.06 });
  b.add(new THREE.BoxGeometry(0.076, 0.18, 0.03), F.leather, { x: -0.088, y: 0.125, z: 0.098, rz: 0.06 });
  b.add(new THREE.BoxGeometry(0.21, 0.175, 0.032), F.leatherDark, { y: 0.13, z: -0.1 });
  b.add(new THREE.BoxGeometry(0.055, 0.03, 0.17), F.leather, { x: 0.105, y: 0.213, z: 0, rz: -0.12 });
  b.add(new THREE.BoxGeometry(0.055, 0.03, 0.17), F.leather, { x: -0.105, y: 0.213, z: 0, rz: 0.12 });
  for (const side of [-1, 1]) {
    for (const y of [0.08, 0.12, 0.16]) {
      b.add(new THREE.SphereGeometry(0.012, 6, 4), F.brass, {
        x: side * 0.068, y, z: 0.117, sz: 0.45
      });
    }
  }

  // Wide crimson waist sash with a frayed tail hanging down the right hip.
  b.add(new THREE.CylinderGeometry(0.145, 0.152, 0.06, 11), F.sash, { y: 0.062, sz: zs, rz: 0.04 });
  b.add(new THREE.BoxGeometry(0.05, 0.14, 0.028), F.sashDark, {
    x: -0.116, y: -0.004, z: 0.058, ry: -0.2, rz: -0.15
  });
  b.add(new THREE.BoxGeometry(0.052, 0.026, 0.03), F.leatherDark, {
    x: -0.127, y: -0.07, z: 0.067, ry: -0.2, rz: -0.06
  });
  // Heavy leather belt and oversized brass buckle over the sash.
  b.add(new THREE.CylinderGeometry(0.143, 0.15, 0.027, 11), F.leatherDark, { y: 0.048, sz: zs, rz: 0.04 });
  b.add(new THREE.BoxGeometry(0.062, 0.044, 0.024), F.brass, { x: 0.035, y: 0.048, z: 0.132, rz: 0.05 });
  b.add(new THREE.BoxGeometry(0.022, 0.024, 0.028), F.leatherDark, { x: 0.035, y: 0.048, z: 0.138 });

  // Baldric across the chest, with a brass ring and a second strap across the back.
  b.add(new THREE.BoxGeometry(0.032, 0.26, 0.018), F.leatherDark, { y: 0.125, z: 0.113, rz: 0.62 });
  b.add(new THREE.BoxGeometry(0.032, 0.24, 0.016), F.leatherDark, { y: 0.125, z: -0.11, rz: 0.62 });
  b.add(new THREE.BoxGeometry(0.035, 0.03, 0.17), F.leather, { x: -0.075, y: 0.215, z: 0 });
  b.add(new THREE.SphereGeometry(0.017, 6, 4), F.brass, { x: -0.03, y: 0.15, z: 0.126, sz: 0.35 });

  // Brass leaf badge on the right lapel and seedlings in a hip satchel.
  b.add(new THREE.ConeGeometry(0.03, 0.078, 4), F.brass, {
    x: -0.09, y: 0.152, z: 0.122, rz: 0.85, sz: 0.35
  });
  b.add(new THREE.SphereGeometry(0.017, 6, 4), F.leafBright, {
    x: -0.112, y: 0.127, z: 0.12, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.078, 0.075, 0.06), F.leather, {
    x: 0.125, y: 0.07, z: 0.058, rz: -0.08
  });
  b.add(new THREE.BoxGeometry(0.082, 0.03, 0.066), F.leatherDark, {
    x: 0.124, y: 0.108, z: 0.06, rz: -0.08
  });
  b.add(new THREE.SphereGeometry(0.012, 6, 4), F.brass, { x: 0.124, y: 0.107, z: 0.096 });
  b.add(new THREE.ConeGeometry(0.026, 0.085, 4), F.leafLight, {
    x: 0.105, y: 0.155, z: 0.06, rz: 0.35, sz: 0.4
  });
  b.add(new THREE.ConeGeometry(0.024, 0.075, 4), F.leaf, {
    x: 0.146, y: 0.15, z: 0.058, rz: -0.45, sz: 0.4
  });

  // Spare rope coil on the opposite hip.
  b.add(new THREE.TorusGeometry(0.05, 0.014, 5, 9), F.rope, {
    x: -0.135, y: 0.062, z: -0.02, ry: Math.PI / 2, rx: 0.2
  });
  return b.build();
}

function buildHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.11, 11, 8), F.skin, { y: 0.09, z: 0.01, sx: 1.04, sz: 1 });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.031, 7, 5), F.skinShade, {
      x: side * 0.109, y: 0.09, z: 0.005, sx: 0.55, sz: 0.8
    });
  }
  // Visible left eye, raised brow and the heavy black eyepatch over the right eye.
  b.add(new THREE.SphereGeometry(0.024, 7, 5), F.eyeWhite, {
    x: 0.043, y: 0.113, z: 0.094, sy: 1.05, sz: 0.45
  });
  b.add(new THREE.SphereGeometry(0.011, 6, 5), F.pupil, {
    x: 0.043, y: 0.113, z: 0.105, sz: 0.45
  });
  b.add(new THREE.BoxGeometry(0.05, 0.016, 0.022), F.brow, {
    x: 0.043, y: 0.143, z: 0.098, rz: 0.14
  });
  b.add(new THREE.BoxGeometry(0.046, 0.014, 0.022), F.brow, {
    x: -0.044, y: 0.148, z: 0.097, rz: -0.2
  });
  b.add(new THREE.SphereGeometry(0.038, 8, 6), F.patch, {
    x: -0.045, y: 0.113, z: 0.103, sx: 1.05, sy: 0.92, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.24, 0.022, 0.02), F.patchStrap, {
    y: 0.134, z: 0.096, rz: -0.25
  });
  b.add(new THREE.BoxGeometry(0.022, 0.12, 0.02), F.patchStrap, {
    x: -0.108, y: 0.115, z: 0.01, rz: 0.15
  });
  // Cheek scar and a gold hoop earring on the visible ear.
  b.add(new THREE.BoxGeometry(0.012, 0.074, 0.018), F.scar, {
    x: 0.086, y: 0.068, z: 0.092, rz: -0.25
  });
  b.add(new THREE.TorusGeometry(0.027, 0.008, 5, 10), F.gold, { x: 0.118, y: 0.055, z: 0.015 });

  b.add(new THREE.SphereGeometry(0.033, 8, 6), F.nose, { y: 0.074, z: 0.11, sy: 0.95 });
  // Big handlebar moustache and a pointed pirate beard.
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.034, 7, 5), F.mustache, {
      x: side * 0.032, y: 0.048, z: 0.106, rz: side * 0.4, sx: 1.25, sy: 0.45, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.022, 6, 4), F.mustache, {
      x: side * 0.068, y: 0.06, z: 0.097, sy: 0.45, sz: 0.5
    });
  }
  b.add(new THREE.SphereGeometry(0.05, 8, 6), F.beard, { y: 0.02, z: 0.075, sx: 1.15, sy: 0.7, sz: 0.75 });
  b.add(new THREE.ConeGeometry(0.046, 0.11, 5), F.beard, {
    y: -0.005, z: 0.075, rz: Math.PI, sz: 0.7
  });

  // Red bandana wrapped around the skull, knotted at the back with two tails.
  b.add(new THREE.SphereGeometry(0.119, 11, 8), F.bandana, { y: 0.138, z: 0.005, sy: 0.55, sz: 1.02 });
  b.add(new THREE.CylinderGeometry(0.119, 0.122, 0.028, 12), F.bandanaDark, { y: 0.166, z: 0.005 });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), F.bandanaDark, { x: 0.088, y: 0.15, z: -0.103 });
  b.add(new THREE.ConeGeometry(0.025, 0.095, 4), F.bandana, {
    x: 0.106, y: 0.118, z: -0.14, rx: 0.9, rz: -0.3, sz: 0.5
  });
  b.add(new THREE.ConeGeometry(0.022, 0.085, 4), F.bandana, {
    x: 0.07, y: 0.12, z: -0.15, rx: 1.0, rz: 0.2, sz: 0.5
  });

  // Battered dark leather tricorn: broad brim, high crown and three upturned flaps.
  b.add(new THREE.CylinderGeometry(0.2, 0.215, 0.028, 14), F.hat, { y: 0.186, z: 0.005 });
  b.add(new THREE.CylinderGeometry(0.105, 0.145, 0.14, 12), F.hat, { y: 0.26, z: 0.005 });
  b.add(new THREE.CylinderGeometry(0.148, 0.151, 0.032, 12), F.bandanaDark, { y: 0.21, z: 0.005 });
  b.add(new THREE.TorusGeometry(0.153, 0.007, 5, 14).rotateX(Math.PI / 2), F.brass, {
    y: 0.19, z: 0.005
  });
  for (let k = 0; k < 3; k++) {
    const flap = new RoundedBoxGeometry(0.28, 0.036, 0.13, 2, 0.03);
    flap.rotateX(-0.62);
    flap.translate(0, 0, 0.12);
    flap.rotateY(Math.PI / 3 + (k * FULL_TURN) / 3);
    b.add(flap, k === 0 ? F.hatEdge : F.hat);
  }
  // Brass leaf badge and a fresh sprig tucked into the hat band.
  b.add(new THREE.ConeGeometry(0.032, 0.082, 4), F.brass, {
    y: 0.235, z: 0.151, rz: 0.72, sz: 0.35
  });
  b.add(new THREE.ConeGeometry(0.03, 0.145, 4), F.leafLight, {
    x: 0.135, y: 0.285, z: 0.055, rz: -0.7, rx: -0.1, sz: 0.35
  });
  b.add(new THREE.ConeGeometry(0.024, 0.11, 4), F.leaf, {
    x: 0.108, y: 0.275, z: 0.065, rz: -0.45, rx: -0.08, sz: 0.35
  });
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.052, 8, 6), F.shirt, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.048, 0.054, 0.075, 8), F.shirt, { y: -0.055 });
  b.add(new THREE.CylinderGeometry(0.059, 0.059, 0.026, 8), F.shirtShade, { y: -0.102 });
  b.add(new THREE.CylinderGeometry(0.04, 0.044, 0.06, 8), F.skin, { y: -0.137 });
  b.add(new THREE.CylinderGeometry(0.049, 0.048, 0.034, 8), F.leatherDark, { y: -0.16 });
  b.add(new THREE.SphereGeometry(0.05, 8, 6), F.glove, { y: -0.178, sy: 0.95 });
  return b.build();
}

function buildLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.06, 0.064, 0.085, 8), F.trousers, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.063, 0.065, 0.018, 8), F.sashDark, { y: -0.03 });
  b.add(new THREE.CylinderGeometry(0.068, 0.064, 0.036, 8), F.leather, { y: -0.086 });
  b.add(new THREE.BoxGeometry(0.028, 0.026, 0.02), F.brass, { y: -0.086, z: 0.062 });
  b.add(new THREE.CylinderGeometry(0.058, 0.062, 0.07, 8), F.boot, { y: -0.115 });
  b.add(new THREE.SphereGeometry(0.054, 8, 6), F.bootDark, {
    y: -0.145, z: 0.035, sx: 1.05, sy: 0.52, sz: 1.18
  });
  return b.build();
}

/** Wooden peg leg with a ruffled trouser cuff and iron bands. */
function buildPegLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.06, 0.052, 0.085, 8), F.trousers, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.052, 0.062, 0.024, 8), F.shirtShade, { y: -0.085 });
  b.add(new THREE.CylinderGeometry(0.039, 0.041, 0.016, 8), F.brass, { y: -0.076 });
  b.add(new THREE.CylinderGeometry(0.027, 0.037, 0.098, 7), F.wood, { y: -0.12 });
  b.add(new THREE.CylinderGeometry(0.039, 0.041, 0.022, 8), F.ironDark, { y: -0.1 });
  b.add(new THREE.CylinderGeometry(0.039, 0.028, 0.024, 8), F.ironDark, { y: -0.17 });
  return b.build();
}

/** Shovel built along local +Y with its grip at the origin. */
function buildShovelGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.016, 0.019, 0.405, 6), F.wood, { y: 0.245 });
  b.add(new THREE.BoxGeometry(0.105, 0.034, 0.036), F.woodDark, { y: 0.035 });
  b.add(new THREE.CylinderGeometry(0.023, 0.023, 0.028, 6), F.ironDark, { y: 0.065 });
  b.add(new THREE.CylinderGeometry(0.03, 0.034, 0.06, 7), F.ironDark, { y: 0.43 });
  b.add(new RoundedBoxGeometry(0.122, 0.155, 0.022, 2, 0.025), F.iron, { y: 0.515 });
  b.add(new THREE.ConeGeometry(0.06, 0.075, 4), F.iron, { y: 0.605, sz: 0.28 });
  return b.build();
}

export interface ForesterGeometrySet {
  readonly material: THREE.MeshStandardMaterial;
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  readonly pegLeg: THREE.BufferGeometry;
  readonly shovel: THREE.BufferGeometry;
  dispose(): void;
}

export function createForesterGeometrySet(): ForesterGeometrySet {
  const material = new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
  const torso = buildTorsoGeometry();
  const head = buildHeadGeometry();
  const arm = buildArmGeometry();
  const leg = buildLegGeometry();
  const pegLeg = buildPegLegGeometry();
  const shovel = buildShovelGeometry();
  return {
    material, torso, head, arm, leg, pegLeg, shovel,
    dispose(): void {
      material.dispose();
      torso.dispose();
      head.dispose();
      arm.dispose();
      leg.dispose();
      pegLeg.dispose();
      shovel.dispose();
    }
  };
}
