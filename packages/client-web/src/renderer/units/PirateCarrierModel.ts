import { RESOURCE_COUNT, ResourceType } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { PIG_SPOTTED, addPigToBuilder } from "../buildings/PigFigure";
import { UnitPartBuilder } from "./UnitGeometry";

/** Local rig layout of the pirate miniature; all heights are in world cells. */
export const CARRIER_LAYOUT = {
  hipY: 0.155,
  legX: 0.085,
  headY: 0.265,
  headZ: 0.01,
  knotX: -0.105,
  knotY: 0.17,
  knotZ: -0.095,
  shoulderX: 0.185,
  shoulderY: 0.235,
  cargoY: 0.535,
  cargoZ: 0.035,
  blobRadius: 0.27
} as const;

const P = {
  stripeBlue: 0x2b9eb3,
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
  pack: 0x8a5a32,
  packDark: 0x6b4426,
  rope: 0xd9b27c,
  blanket: 0xe7d5b0,
  belt: 0x5c3618,
  gold: 0xf2b705,
  barrelWood: 0x9a5b2a,
  barrelBung: 0xfb923c,
  ironDark: 0x1e293b
} as const;

const VERTEX_COLOR_MATERIAL = {
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.7,
  metalness: 0.05
} as const;

function buildTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.86;
  const bands = [
    { y: 0.015, h: 0.06, top: 0.178, bottom: 0.152, color: P.stripeWhite },
    { y: 0.075, h: 0.06, top: 0.194, bottom: 0.178, color: P.stripeBlue },
    { y: 0.135, h: 0.06, top: 0.192, bottom: 0.194, color: P.stripeWhite },
    { y: 0.195, h: 0.06, top: 0.168, bottom: 0.192, color: P.stripeBlue },
    { y: 0.25, h: 0.05, top: 0.112, bottom: 0.168, color: P.stripeWhite }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.152, 0.13, 0.03, 12, 1), P.navy, { y: -0.01, sz: zs });
  b.add(new THREE.CylinderGeometry(0.1, 0.122, 0.032, 10), P.stripeBlue, { y: 0.274, sz: zs });
  // Leather belt with a brass buckle across the lower stripe.
  b.add(new THREE.CylinderGeometry(0.186, 0.182, 0.044, 12, 1), P.belt, {
    y: 0.032, sz: zs * 1.01
  });
  b.add(new THREE.BoxGeometry(0.062, 0.052, 0.026), P.gold, { y: 0.032, z: 0.162 });
  b.add(new THREE.BoxGeometry(0.03, 0.024, 0.03), P.belt, { y: 0.032, z: 0.169 });
  // Stuffed backpack, cinched neck, bedroll and straps.
  b.add(new THREE.SphereGeometry(0.155, 10, 8), P.pack, {
    y: 0.14, z: -0.195, sx: 1.05, sy: 1, sz: 0.72
  });
  b.add(new THREE.CylinderGeometry(0.07, 0.1, 0.085, 8), P.packDark, { y: 0.28, z: -0.195 });
  b.add(new THREE.TorusGeometry(0.073, 0.013, 5, 10).rotateX(Math.PI / 2), P.rope, {
    y: 0.288, z: -0.195
  });
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.315, 8), P.blanket, {
    y: 0.325, z: -0.195, rz: Math.PI / 2
  });
  b.add(new THREE.TorusGeometry(0.053, 0.011, 5, 8), P.packDark, {
    x: -0.1, y: 0.325, z: -0.195, ry: Math.PI / 2
  });
  b.add(new THREE.TorusGeometry(0.053, 0.011, 5, 8), P.packDark, {
    x: 0.1, y: 0.325, z: -0.195, ry: Math.PI / 2
  });
  for (const x of [-0.085, 0.085]) {
    b.add(new THREE.BoxGeometry(0.03, 0.23, 0.024), P.rope, {
      x, y: 0.15, z: -0.305, rz: x * 0.8
    });
    b.add(new THREE.BoxGeometry(0.03, 0.2, 0.026), P.packDark, {
      x: x * 1.1, y: 0.14, z: 0.15, rx: -0.22, rz: x * 0.7
    });
  }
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
    y: 0.092, z: 0.128, sy: 0.95, sz: 1.05
  });
  // One bright eye, its brow, and the crooked patch over the other eye.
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
  // Smile and a single gold tooth.
  b.add(new THREE.SphereGeometry(0.032, 7, 5), P.mouth, {
    y: 0.045, z: 0.127, sx: 1.25, sy: 0.55, sz: 0.3
  });
  b.add(new THREE.BoxGeometry(0.021, 0.017, 0.012), P.gold, {
    x: 0.019, y: 0.05, z: 0.138, rz: 0.1
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.038, 7, 5), P.mustache, {
      x: side * 0.04, y: 0.067, z: 0.132, rz: side * 0.4, sx: 1.15, sy: 0.45, sz: 0.45
    });
  }
  // Red bandana: soft cap, thick rolled rim and the knot for the tails.
  b.add(new THREE.SphereGeometry(0.142, 12, 7, 0, Math.PI * 2, 0, 1.32), P.bandana, {
    y: 0.127, z: 0.008, sx: 1.05, sy: 0.88, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.137, 0.021, 6, 16).rotateX(Math.PI / 2), P.bandana, {
    y: 0.162, z: 0.008, rx: -0.05
  });
  b.add(new THREE.SphereGeometry(0.044, 7, 5), P.bandanaDark, {
    x: CARRIER_LAYOUT.knotX, y: CARRIER_LAYOUT.knotY, z: CARRIER_LAYOUT.knotZ,
    sx: 0.9, sy: 0.85, sz: 0.8
  });
  return b.build();
}

function buildTailsGeometry(
  light: number = P.bandana, dark: number = P.bandanaDark
): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const long = new THREE.ConeGeometry(0.055, 0.19, 4);
  long.translate(0, 0.095, 0);
  long.rotateY(Math.PI / 4);
  long.rotateX(Math.PI + 0.95);
  long.scale(0.65, 1, 1);
  b.add(long, light);
  const short = new THREE.ConeGeometry(0.05, 0.15, 4);
  short.translate(0, 0.075, 0);
  short.rotateY(Math.PI / 4);
  short.rotateX(Math.PI + 1.18);
  short.rotateY(-0.35);
  short.scale(0.65, 1, 1);
  b.add(short, dark);
  return b.build();
}

function buildArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.061, 8, 6), P.stripeBlue, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.06, 0.055, 0.1, 8), P.stripeWhite, { y: -0.06 });
  b.add(new THREE.CylinderGeometry(0.061, 0.061, 0.032, 8), P.stripeBlue, { y: -0.06 });
  b.add(new THREE.CylinderGeometry(0.046, 0.05, 0.11, 8), P.skin, { y: -0.165 });
  b.add(new THREE.SphereGeometry(0.053, 8, 6), P.skin, { y: -0.238, sy: 0.95 });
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

// --- Second carrier look: the former wheat-cart driver, now a hauler ---

const D = {
  skin: 0xc7885a, skinShade: 0xb27348, nose: 0xcf8a58, blush: 0xb87552,
  bandana: 0x9c2b25, bandanaDark: 0x6c1b18, beard: 0xb8572c, beardDark: 0x8a3b1d,
  shirt: 0xe7ddc6, stripe: 0x29465b, vest: 0x4a3222, vestDark: 0x312015,
  belt: 0x3d2818, pants: 0x2e3842, boot: 0x291b13, bootCuff: 0x4b3121,
  rope: 0xc8a56a, glove: 0x985a2c, gloveCuff: 0x6b3d1d, gold: 0xe8b923,
  eyeWhite: 0xf8fafc, pupil: 0x141c24, mouth: 0x542a20,
  pack: 0x7a4d2b, packDark: 0x57341b, blanket: 0x8e2f24
} as const;

function buildDriverTorsoGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  const zs = 0.88;
  const bands = [
    { y: 0.015, h: 0.06, top: 0.18, bottom: 0.156, color: D.stripe },
    { y: 0.075, h: 0.06, top: 0.196, bottom: 0.18, color: D.shirt },
    { y: 0.135, h: 0.06, top: 0.194, bottom: 0.198, color: D.stripe },
    { y: 0.195, h: 0.06, top: 0.17, bottom: 0.194, color: D.shirt },
    { y: 0.25, h: 0.05, top: 0.114, bottom: 0.17, color: D.stripe }
  ];
  for (const band of bands) {
    b.add(new THREE.CylinderGeometry(band.top, band.bottom, band.h, 12, 1), band.color, {
      y: band.y, sz: zs
    });
  }
  b.add(new THREE.CylinderGeometry(0.104, 0.124, 0.034, 10), D.stripe, { y: 0.274, sz: zs });
  b.add(new THREE.CylinderGeometry(0.19, 0.186, 0.046, 12, 1), D.belt, { y: 0.032, sz: zs * 1.01 });
  b.add(new THREE.BoxGeometry(0.064, 0.054, 0.028), D.gold, { y: 0.032, z: 0.166 });
  b.add(new THREE.BoxGeometry(0.03, 0.024, 0.032), D.belt, { y: 0.032, z: 0.173 });
  // Open leather vest: back panel, side panels and lapels over the striped shirt.
  b.add(new THREE.BoxGeometry(0.3, 0.24, 0.055), D.vest, { y: 0.145, z: -0.145 });
  for (const side of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.07, 0.235, 0.14), D.vest, {
      x: side * 0.155, y: 0.15, z: -0.025, rz: side * 0.055
    });
    b.add(new THREE.BoxGeometry(0.065, 0.11, 0.04), D.vestDark, {
      x: side * 0.108, y: 0.215, z: 0.115, rx: 0.06, rz: side * 0.3
    });
    b.add(new THREE.BoxGeometry(0.03, 0.16, 0.026), D.vestDark, {
      x: side * 0.135, y: 0.11, z: 0.145, rz: side * 0.2
    });
    b.add(new THREE.SphereGeometry(0.016, 6, 4), D.gold, {
      x: side * 0.07, y: 0.18, z: 0.158
    });
  }
  // Stuffed pack with bedroll and rope straps, plus a coil of spare rope at the hip.
  b.add(new THREE.SphereGeometry(0.145, 10, 8), D.pack, {
    y: 0.14, z: -0.2, sx: 1.04, sy: 1, sz: 0.7
  });
  b.add(new THREE.CylinderGeometry(0.062, 0.09, 0.08, 8), D.packDark, { y: 0.275, z: -0.2 });
  b.add(new THREE.TorusGeometry(0.064, 0.013, 5, 10).rotateX(Math.PI / 2), D.rope, {
    y: 0.283, z: -0.2
  });
  b.add(new THREE.CylinderGeometry(0.05, 0.05, 0.31, 8), D.blanket, {
    y: 0.325, z: -0.2, rz: Math.PI / 2
  });
  for (const x of [-0.085, 0.085]) {
    b.add(new THREE.BoxGeometry(0.03, 0.23, 0.024), D.rope, {
      x, y: 0.15, z: -0.3, rz: x * 0.8
    });
  }
  b.add(new THREE.TorusGeometry(0.058, 0.016, 5, 11), D.rope, {
    x: 0.175, y: 0.03, z: 0.075, ry: Math.PI / 2, rx: 0.2
  });
  b.add(new THREE.TorusGeometry(0.048, 0.014, 5, 11), D.rope, {
    x: 0.185, y: 0.028, z: 0.07, ry: Math.PI / 2, rx: 0.15
  });
  return b.build();
}

function buildDriverHeadGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.056, 0.062, 0.055, 8), D.skinShade, { y: 0.03, z: 0.005 });
  b.add(new THREE.SphereGeometry(0.131, 12, 9), D.skin, {
    y: 0.115, z: 0.012, sx: 1.05, sy: 0.98, sz: 1
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.034, 7, 5), D.skinShade, {
      x: side * 0.136, y: 0.112, z: 0.005, sx: 0.55, sy: 1, sz: 0.8
    });
    b.add(new THREE.SphereGeometry(0.038, 7, 5), D.blush, {
      x: side * 0.076, y: 0.075, z: 0.105, sx: 1, sy: 0.7, sz: 0.5
    });
  }
  b.add(new THREE.SphereGeometry(0.04, 8, 6), D.nose, {
    y: 0.095, z: 0.13, sy: 0.98, sz: 1.05
  });
  for (const side of [-1, 1]) {
    b.add(new THREE.SphereGeometry(0.029, 8, 6), D.eyeWhite, {
      x: side * 0.052, y: 0.14, z: 0.12, sy: 1.05, sz: 0.45
    });
    b.add(new THREE.SphereGeometry(0.0125, 6, 5), D.pupil, {
      x: side * 0.052, y: 0.14, z: 0.133, sz: 0.45
    });
    b.add(new THREE.BoxGeometry(0.062, 0.016, 0.02), D.beardDark, {
      x: side * 0.054, y: 0.173, z: 0.115, rz: side * -0.18
    });
    b.add(new THREE.SphereGeometry(0.044, 8, 6), D.beard, {
      x: side * 0.04, y: 0.067, z: 0.132, rz: side * 0.42, sx: 1.18, sy: 0.48, sz: 0.48
    });
  }
  // Full rust beard around the jaw, chin tuft and a dark mouth.
  b.add(new THREE.SphereGeometry(0.112, 10, 8), D.beard, {
    y: 0.055, z: 0.04, sx: 1.02, sy: 0.72, sz: 0.84
  });
  b.add(new THREE.ConeGeometry(0.052, 0.12, 5), D.beardDark, { y: -0.005, z: 0.075, rx: 0.2 });
  b.add(new THREE.SphereGeometry(0.03, 7, 5), D.mouth, { y: 0.052, z: 0.132, sx: 1.1, sy: 0.48, sz: 0.4 });
  // Dark red bandana and knot tails.
  b.add(new THREE.SphereGeometry(0.141, 12, 7, 0, Math.PI * 2, 0, 1.32), D.bandana, {
    y: 0.127, z: 0.008, sx: 1.05, sy: 0.88, sz: 1.03
  });
  b.add(new THREE.TorusGeometry(0.136, 0.021, 6, 16).rotateX(Math.PI / 2), D.bandana, {
    y: 0.162, z: 0.008, rx: -0.05
  });
  b.add(new THREE.SphereGeometry(0.044, 7, 5), D.bandanaDark, {
    x: CARRIER_LAYOUT.knotX, y: CARRIER_LAYOUT.knotY, z: CARRIER_LAYOUT.knotZ,
    sx: 0.9, sy: 0.85, sz: 0.8
  });
  return b.build();
}

function buildDriverArmGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.SphereGeometry(0.065, 8, 6), D.stripe, { y: -0.012, sy: 0.9 });
  b.add(new THREE.CylinderGeometry(0.063, 0.058, 0.09, 8), D.shirt, { y: -0.058 });
  b.add(new THREE.CylinderGeometry(0.064, 0.063, 0.03, 8), D.stripe, { y: -0.038 });
  b.add(new THREE.CylinderGeometry(0.065, 0.063, 0.03, 8), D.stripe, { y: -0.105 });
  b.add(new THREE.CylinderGeometry(0.048, 0.052, 0.085, 8), D.skin, { y: -0.155 });
  b.add(new THREE.CylinderGeometry(0.057, 0.053, 0.036, 8), D.gloveCuff, { y: -0.2 });
  b.add(new THREE.SphereGeometry(0.054, 8, 6), D.glove, { y: -0.24, sy: 0.95 });
  b.add(new THREE.SphereGeometry(0.024, 6, 5), D.glove, { x: 0.03, y: -0.232, z: 0.025 });
  return b.build();
}

function buildDriverLegGeometry(): THREE.BufferGeometry {
  const b = new UnitPartBuilder();
  b.add(new THREE.CylinderGeometry(0.062, 0.067, 0.08, 8), D.pants, { y: -0.04 });
  b.add(new THREE.CylinderGeometry(0.074, 0.074, 0.03, 8), D.bootCuff, { y: -0.082 });
  b.add(new THREE.CylinderGeometry(0.066, 0.072, 0.06, 8), D.boot, { y: -0.116 });
  b.add(new THREE.SphereGeometry(0.055, 8, 6), D.boot, {
    y: -0.132, z: 0.035, sx: 1.05, sy: 0.5, sz: 1
  });
  return b.build();
}

// --- Cargo visuals: one distinct low-poly silhouette per ResourceType. ---

function addBarrel(b: UnitPartBuilder): void {
  const profile = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.085, 0),
    new THREE.Vector2(0.108, 0.035),
    new THREE.Vector2(0.122, 0.1),
    new THREE.Vector2(0.115, 0.17),
    new THREE.Vector2(0.085, 0.21),
    new THREE.Vector2(0.001, 0.21)
  ];
  b.add(new THREE.LatheGeometry(profile, 10), P.barrelWood);
  const hoops = [
    { radius: 0.109, y: 0.035 },
    { radius: 0.122, y: 0.1 },
    { radius: 0.113, y: 0.172 }
  ];
  for (const hoop of hoops) {
    b.add(new THREE.TorusGeometry(hoop.radius, 0.011, 5, 10).rotateX(Math.PI / 2), P.ironDark, {
      y: hoop.y
    });
  }
  b.add(new THREE.CylinderGeometry(0.026, 0.026, 0.018, 8), P.barrelBung, {
    x: 0.035, y: 0.214, z: 0.015
  });
}

function buildCargoPlanks(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.34, 0.037, 0.215), 0xf1ca7a, { y: 0.0185, z: -0.006, ry: 0.03 });
  b.add(new THREE.BoxGeometry(0.34, 0.037, 0.215), 0xf7dc9a, { y: 0.0555, z: 0.004, ry: -0.025 });
  b.add(new THREE.BoxGeometry(0.34, 0.037, 0.215), 0xe8bd68, { y: 0.0925, z: -0.003, ry: 0.015 });
  for (const x of [-0.105, 0.105]) {
    b.add(new THREE.BoxGeometry(0.032, 0.118, 0.228), P.belt, { x, y: 0.056 });
  }
}

function buildCargoLogs(b: UnitPartBuilder): void {
  const logColors = [0x8b5a2b, 0x9c6635, 0x7a4b26];
  const endColors = [0xd9a86c, 0xc79a5f];
  const logs = [
    { y: 0.043, z: -0.087, color: 0 }, { y: 0.043, z: 0, color: 1 },
    { y: 0.043, z: 0.087, color: 2 }, { y: 0.117, z: -0.0435, color: 2 },
    { y: 0.117, z: 0.0435, color: 0 }
  ];
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    b.add(new THREE.CylinderGeometry(0.043, 0.043, 0.33, 8), logColors[log.color], {
      y: log.y, z: log.z, rz: Math.PI / 2
    });
    for (const side of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 8), endColors[i % 2], {
        x: side * 0.17, y: log.y, z: log.z, rz: Math.PI / 2
      });
    }
  }
  b.add(new THREE.BoxGeometry(0.028, 0.162, 0.235), P.belt, { y: 0.083 });
}

function buildCargoSugarCane(b: UnitPartBuilder): void {
  const zs = [-0.07, -0.035, 0, 0.035, 0.07];
  for (let i = 0; i < zs.length; i++) {
    const lift = i === 2 ? 0.012 : (i % 2) * 0.004;
    b.add(new THREE.CylinderGeometry(0.026, 0.028, 0.37, 6), i % 2 === 0 ? 0x65a30d : 0x7db224, {
      y: 0.034 + lift, z: zs[i], rz: Math.PI / 2
    });
  }
  const leafA = new THREE.ConeGeometry(0.035, 0.17, 4);
  leafA.scale(1, 1, 0.35);
  leafA.rotateZ(-0.85);
  b.add(leafA, 0x84cc16, { x: 0.04, y: 0.095, z: 0.02 });
  const leafB = new THREE.ConeGeometry(0.035, 0.15, 4);
  leafB.scale(1, 1, 0.35);
  leafB.rotateZ(0.75);
  leafB.rotateY(0.5);
  b.add(leafB, 0x4d7c0f, { x: -0.045, y: 0.09, z: -0.025 });
  for (const x of [-0.095, 0.095]) {
    b.add(new THREE.BoxGeometry(0.03, 0.072, 0.18), 0x7a4b26, { x, y: 0.045 });
  }
}

function buildCargoGrain(b: UnitPartBuilder): void {
  // Tied golden wheat bundle resting on a small wooden pallet.
  b.add(new THREE.BoxGeometry(0.31, 0.03, 0.21), 0x6b4423, { y: 0.015 });
  for (const z of [-0.085, 0.085]) {
    b.add(new THREE.BoxGeometry(0.326, 0.024, 0.026), 0x4a2d18, { y: 0.04, z });
  }
  const zs = [-0.06, -0.02, 0.02, 0.06];
  for (let i = 0; i < zs.length; i++) {
    const lift = (i % 2) * 0.008;
    b.add(new THREE.CylinderGeometry(0.018, 0.022, 0.3, 6), i % 2 === 0 ? 0xe7bf55 : 0xf3d77a, {
      y: 0.07 + lift, z: zs[i], rz: Math.PI / 2
    });
    b.add(new THREE.SphereGeometry(0.036, 6, 5), i % 3 === 0 ? 0xc39034 : 0xe7bf55, {
      x: 0.155, y: 0.07 + lift, z: zs[i], sx: 1.7, sy: 0.85, sz: 0.85
    });
  }
  b.add(new THREE.TorusGeometry(0.065, 0.014, 5, 10), 0xb98b2e, {
    x: -0.015, y: 0.085, rz: Math.PI / 2
  });
  b.add(new THREE.BoxGeometry(0.024, 0.085, 0.2), 0x7a4b26, { x: 0.1, y: 0.045 });
}

function buildCargoFlour(b: UnitPartBuilder): void {
  // A small pair of tied flour sacks on a low wooden tray.
  b.add(new THREE.BoxGeometry(0.3, 0.028, 0.21), 0x6b4423, { y: 0.014 });
  for (const x of [-0.075, 0.075]) {
    b.add(new THREE.SphereGeometry(0.085, 8, 6), x < 0 ? 0xf1e5cd : 0xe6d8bc, {
      x, y: 0.105, sx: 0.9, sy: 1.25, sz: 0.85
    });
    b.add(new THREE.CylinderGeometry(0.032, 0.05, 0.06, 7), 0xf1e5cd, { x, y: 0.225 });
    b.add(new THREE.TorusGeometry(0.036, 0.01, 5, 9), 0x9c6b3c, {
      x, y: 0.205, rx: Math.PI / 2
    });
  }
  b.add(new THREE.BoxGeometry(0.032, 0.024, 0.015), 0xb45309, { x: -0.075, y: 0.11, z: 0.072 });
  b.add(new THREE.BoxGeometry(0.032, 0.024, 0.015), 0xb45309, { x: 0.075, y: 0.11, z: 0.072 });
  b.add(new THREE.BoxGeometry(0.027, 0.09, 0.214), P.rope, { y: 0.065 });
}

function buildCargoRum(b: UnitPartBuilder): void {
  addBarrel(b);
}

function buildCargoCoal(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.3, 0.105, 0.21), 0x6b4423, { y: 0.0525 });
  for (const z of [-0.1, 0.1]) {
    b.add(new THREE.BoxGeometry(0.318, 0.026, 0.026), 0x4a2d18, { y: 0.105, z });
  }
  for (const x of [-0.15, 0.15]) {
    b.add(new THREE.BoxGeometry(0.026, 0.026, 0.222), 0x4a2d18, { x, y: 0.105 });
  }
  const chunks = [
    { x: -0.075, y: 0.125, z: 0.005, s: [1, 0.85, 1.05], c: 0x252b33 },
    { x: 0.015, y: 0.15, z: 0.03, s: [0.9, 0.8, 0.9], c: 0x3b4350 },
    { x: 0.085, y: 0.12, z: -0.025, s: [0.95, 0.8, 0.95], c: 0x1b2027 },
    { x: -0.01, y: 0.125, z: -0.065, s: [0.8, 0.75, 0.8], c: 0x2f3640 },
    { x: -0.035, y: 0.185, z: -0.02, s: [0.7, 0.6, 0.7], c: 0x48515e }
  ];
  for (const chunk of chunks) {
    b.add(new THREE.IcosahedronGeometry(0.07, 0), chunk.c, {
      x: chunk.x, y: chunk.y, z: chunk.z,
      sx: chunk.s[0], sy: chunk.s[1], sz: chunk.s[2]
    });
  }
}

function buildCargoIronOre(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.29, 0.035, 0.205), 0x5c3618, { y: 0.0175 });
  for (const z of [-0.098, 0.098]) {
    b.add(new THREE.BoxGeometry(0.305, 0.05, 0.022), 0x3f2410, { y: 0.036, z });
  }
  const lumps = [
    { x: -0.072, y: 0.085, z: 0.005, s: [1, 0.85, 1], c: 0xb45309 },
    { x: 0.055, y: 0.08, z: -0.035, s: [0.95, 0.8, 0.9], c: 0x7c2d12 },
    { x: 0.045, y: 0.085, z: 0.048, s: [0.85, 0.85, 0.85], c: 0x9a3412 },
    { x: -0.02, y: 0.137, z: 0.02, s: [0.85, 0.75, 0.85], c: 0xc2410c },
    { x: -0.065, y: 0.115, z: -0.04, s: [0.7, 0.65, 0.7], c: 0x8a3b12 }
  ];
  for (const lump of lumps) {
    b.add(new THREE.IcosahedronGeometry(0.065, 0), lump.c, {
      x: lump.x, y: lump.y, z: lump.z,
      sx: lump.s[0], sy: lump.s[1], sz: lump.s[2]
    });
  }
}

function buildCargoIron(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.3, 0.028, 0.22), 0x6b4423, { y: 0.014 });
  const ingots = [
    { z: -0.057, y: 0.054, c: 0x94a3b8 },
    { z: 0.057, y: 0.054, c: 0xb7c2d0 },
    { z: -0.057, y: 0.106, c: 0xcbd5e1 },
    { z: 0.057, y: 0.106, c: 0xa8b4c4 },
    { z: 0, y: 0.158, c: 0xe2e8f0 }
  ];
  for (let i = 0; i < ingots.length; i++) {
    const ingot = ingots[i];
    b.add(new RoundedBoxGeometry(0.245, 0.052, 0.102, 1, 0.012), ingot.c, {
      y: ingot.y, z: ingot.z, ry: i === 4 ? 0.05 : 0
    });
  }
  for (const x of [-0.085, 0.085]) {
    b.add(new THREE.BoxGeometry(0.022, 0.16, 0.228), P.belt, { x, y: 0.105 });
  }
}

function buildCargoCannonballs(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.31, 0.036, 0.21), 0x6b4423, { y: 0.018 });
  for (const x of [-0.15, 0.15]) {
    b.add(new THREE.BoxGeometry(0.03, 0.05, 0.222), 0x4a2d18, { x, y: 0.025 });
  }
  for (const z of [-0.1, 0.1]) {
    b.add(new THREE.BoxGeometry(0.315, 0.05, 0.026), 0x4a2d18, { y: 0.025, z });
  }
  const balls = [
    { x: -0.084, y: 0.078, c: 0x1f252d }, { x: 0, y: 0.078, c: 0x2b3440 },
    { x: 0.084, y: 0.078, c: 0x1f252d }, { x: -0.042, y: 0.151, c: 0x2b3440 },
    { x: 0.042, y: 0.151, c: 0x39424f }, { x: 0, y: 0.224, c: 0x2b3440 }
  ];
  for (const ball of balls) {
    b.add(new THREE.SphereGeometry(0.042, 10, 7), ball.c, { x: ball.x, y: ball.y });
  }
}

function buildCargoGranite(b: UnitPartBuilder): void {
  b.add(new RoundedBoxGeometry(0.145, 0.095, 0.135, 1, 0.018), 0x94a3b8, {
    x: -0.077, y: 0.0475, ry: 0.08
  });
  b.add(new RoundedBoxGeometry(0.145, 0.095, 0.135, 1, 0.018), 0x7c8ba0, {
    x: 0.077, y: 0.0475, z: 0.004, ry: -0.1
  });
  b.add(new RoundedBoxGeometry(0.17, 0.085, 0.13, 1, 0.018), 0xa8b4c2, {
    y: 0.137, z: 0.003, ry: 0.05
  });
  b.add(new THREE.BoxGeometry(0.026, 0.188, 0.202), P.rope, { y: 0.092 });
}

function addFish(
  b: UnitPartBuilder, x: number, y: number, z: number,
  bodyColor: number, tailColor: number
): void {
  b.add(new THREE.SphereGeometry(0.058, 9, 6), bodyColor, { x, y, z, sx: 1.65, sy: 0.72, sz: 0.85 });
  const tail = new THREE.ConeGeometry(0.045, 0.075, 4);
  tail.rotateZ(-Math.PI / 2);
  b.add(tail, tailColor, { x: x - 0.123, y, z });
  b.add(new THREE.SphereGeometry(0.011, 5, 4), P.pupil, { x: x + 0.072, y: y + 0.012, z: z + 0.046 });
}

function buildCargoFish(b: UnitPartBuilder): void {
  addFish(b, 0.025, 0.055, -0.054, 0x38bdf8, 0x0ea5e9);
  addFish(b, 0.02, 0.055, 0.054, 0xcbd5e1, 0x94a3b8);
  addFish(b, 0.03, 0.115, 0, 0x38bdf8, 0x0ea5e9);
  b.add(new THREE.BoxGeometry(0.026, 0.165, 0.185), P.rope, { x: 0.026, y: 0.082 });
}

function buildCargoBread(b: UnitPartBuilder): void {
  b.add(new THREE.CylinderGeometry(0.112, 0.12, 0.028, 12), 0xa16207, {
    y: 0.014, sx: 1.3, sz: 0.95
  });
  b.add(new THREE.SphereGeometry(0.115, 12, 8), 0xd6a35c, {
    y: 0.0828, sx: 1.35, sy: 0.72, sz: 0.95
  });
  const xs = [-0.06, 0, 0.06];
  for (let i = 0; i < xs.length; i++) {
    b.add(new THREE.BoxGeometry(0.024, 0.014, 0.115), i === 1 ? 0xf7dc9a : 0xf1ca7a, {
      x: xs[i], y: 0.163, ry: 0.28, rz: -xs[i] * 3.2
    });
  }
}

function addClaw(
  b: UnitPartBuilder, side: number, palmColor: number, pincerColor: number
): void {
  b.add(new THREE.SphereGeometry(0.06, 8, 6), palmColor, {
    x: side * 0.085, y: 0.083, sx: 0.95, sy: 1.05, sz: 1.1
  });
  b.add(new THREE.ConeGeometry(0.03, 0.115, 5), pincerColor, {
    x: side * 0.062, y: 0.158, z: 0.01, rz: side * 0.34
  });
  b.add(new THREE.ConeGeometry(0.021, 0.075, 5), pincerColor, {
    x: side * 0.112, y: 0.137, z: 0.005, rz: -side * 0.28
  });
}

function buildCargoCrabMeat(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.29, 0.03, 0.19), 0x6b4423, { y: 0.015 });
  b.add(new THREE.SphereGeometry(0.062, 8, 6), 0xfecdd3, { y: 0.135, sy: 0.82, sz: 0.95 });
  b.add(new THREE.SphereGeometry(0.045, 7, 5), 0xffe4e6, { x: -0.045, y: 0.105, z: 0.035 });
  b.add(new THREE.SphereGeometry(0.04, 7, 5), 0xfbc4cc, { x: 0.04, y: 0.1, z: -0.04 });
  addClaw(b, 1, 0xe04836, 0xc93227);
  addClaw(b, -1, 0xd9612e, 0xbf4a20);
}

function buildCargoDoubloons(b: UnitPartBuilder): void {
  // Small open treasure chest with a mound of stamped piastres.
  b.add(new THREE.BoxGeometry(0.3, 0.03, 0.21), 0x6b4423, { y: 0.015 });
  for (const z of [-0.1, 0.1]) {
    b.add(new THREE.BoxGeometry(0.315, 0.1, 0.026), 0x5c3618, { y: 0.066, z });
  }
  for (const x of [-0.15, 0.15]) {
    b.add(new THREE.BoxGeometry(0.026, 0.1, 0.216), 0x5c3618, { x, y: 0.066 });
  }
  const coins = [
    { x: -0.075, y: 0.1, z: 0.02, c: 0xfbbf24 },
    { x: 0, y: 0.105, z: -0.02, c: 0xf59e0b },
    { x: 0.075, y: 0.1, z: 0.025, c: 0xfde047 },
    { x: -0.04, y: 0.135, z: -0.005, c: 0xfde047 },
    { x: 0.04, y: 0.135, z: 0.01, c: 0xfbbf24 },
    { x: 0, y: 0.165, z: 0.005, c: 0xfacc15 }
  ];
  for (const coin of coins) {
    b.add(new THREE.CylinderGeometry(0.044, 0.044, 0.022, 10), coin.c, {
      x: coin.x, y: coin.y, z: coin.z, rx: 0.07
    });
  }
  b.add(new THREE.BoxGeometry(0.3, 0.026, 0.11), 0x7c4a2d, { y: 0.14, z: -0.13, rx: -0.75 });
  b.add(new THREE.BoxGeometry(0.05, 0.04, 0.02), 0xf2b705, { y: 0.11, z: 0.104 });
}

function buildCargoGold(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.29, 0.03, 0.21), 0x5c3618, { y: 0.015 });
  for (const z of [-0.1, 0.1]) {
    b.add(new THREE.BoxGeometry(0.305, 0.07, 0.026), 0x6b4423, { y: 0.052, z });
  }
  const nuggets = [
    { x: -0.07, y: 0.09, z: 0.025, s: [1, 0.8, 1], c: 0xfde047 },
    { x: 0.055, y: 0.085, z: -0.035, s: [0.95, 0.85, 0.9], c: 0xf59e0b },
    { x: 0.06, y: 0.085, z: 0.05, s: [0.85, 0.75, 0.9], c: 0xfacc15 },
    { x: -0.03, y: 0.14, z: 0.01, s: [0.9, 0.8, 0.85], c: 0xfbbf24 }
  ];
  for (const nugget of nuggets) {
    b.add(new THREE.IcosahedronGeometry(0.064, 0), nugget.c, {
      x: nugget.x, y: nugget.y, z: nugget.z,
      sx: nugget.s[0], sy: nugget.s[1], sz: nugget.s[2]
    });
  }
  b.add(new THREE.BoxGeometry(0.026, 0.055, 0.212), P.rope, { y: 0.075 });
}

function buildCargoHardtack(b: UnitPartBuilder): void {
  // A short pile of round, docked ship's biscuits tied with butcher's twine.
  const layers = [
    { x: -0.065, z: -0.035, y: 0.024, c: 0xe3b563 },
    { x: 0.068, z: 0.02, y: 0.024, c: 0xd6a151 },
    { x: 0, z: 0.048, y: 0.024, c: 0xe8bd6d },
    { x: -0.008, z: -0.004, y: 0.066, c: 0xdba856 },
    { x: 0.062, z: -0.048, y: 0.066, c: 0xe3b563 },
    { x: 0.002, z: 0.006, y: 0.108, c: 0xe8bd6d }
  ];
  for (let i = 0; i < layers.length; i++) {
    const biscuit = layers[i];
    b.add(new THREE.CylinderGeometry(0.076, 0.082, 0.038, 10), biscuit.c, {
      x: biscuit.x, y: biscuit.y, z: biscuit.z, ry: i * 0.7
    });
    b.add(new THREE.CylinderGeometry(0.06, 0.065, 0.012, 10), 0xb97732, {
      x: biscuit.x, y: biscuit.y - 0.017, z: biscuit.z
    });
  }
  for (const [x, z] of [[-0.02, 0.018], [0.025, 0.012], [0.005, -0.028], [0.052, 0.035], [-0.036, -0.025]]) {
    b.add(new THREE.CylinderGeometry(0.009, 0.01, 0.008, 6), 0x8a5424, {
      x, y: 0.129, z
    });
  }
  b.add(new THREE.BoxGeometry(0.2, 0.016, 0.018), P.rope, { y: 0.07, ry: 0.3 });
}

function buildCargoPig(b: UnitPartBuilder): void {
  // A straw-bedded plank sled with one bandana pig riding sideways.
  b.add(new THREE.BoxGeometry(0.32, 0.032, 0.215), 0x6b4423, { y: 0.016 });
  for (const z of [-0.088, 0.088]) {
    b.add(new THREE.BoxGeometry(0.336, 0.028, 0.026), 0x4a2d18, { y: 0.038, z });
  }
  for (const x of [-0.065, 0, 0.065]) {
    b.add(new THREE.BoxGeometry(0.042, 0.024, 0.205), 0xe7bf55, { x, y: 0.048, ry: x * 0.9 });
  }
  addPigToBuilder(b, PIG_SPOTTED, 0.005, 0.052, -0.002, 0.48, Math.PI * 0.52);
  b.add(new THREE.BoxGeometry(0.026, 0.15, 0.2), P.rope, { y: 0.1, rz: 0.1 });
}

function buildCargoSaltPork(b: UnitPartBuilder): void {
  // A shallow salt-dusted tub carrying two bone-in cured hams tied with twine.
  b.add(new THREE.CylinderGeometry(0.17, 0.15, 0.075, 10), 0x6b4423, { y: 0.04 });
  b.add(new THREE.TorusGeometry(0.163, 0.018, 5, 10), 0x3b2a1e, { y: 0.08, rx: Math.PI / 2 });
  b.add(new THREE.CylinderGeometry(0.145, 0.145, 0.018, 10), 0xf1e4c9, { y: 0.07 });
  const hams = [
    { x: -0.062, y: 0.145, z: 0.018, ry: 0.3, rz: 0.15, c: 0xa8433a },
    { x: 0.064, y: 0.145, z: -0.018, ry: -0.4, rz: -0.2, c: 0x933a34 }
  ];
  for (const ham of hams) {
    b.add(new THREE.SphereGeometry(0.082, 9, 7), ham.c, {
      x: ham.x, y: ham.y, z: ham.z, sx: 1.15, sy: 0.82, sz: 0.78, ry: ham.ry, rz: ham.rz
    });
    b.add(new THREE.SphereGeometry(0.055, 7, 5), 0x7a2f2a, {
      x: ham.x - 0.012, y: ham.y + 0.03, z: ham.z - 0.012, sx: 0.95, sy: 0.42, sz: 0.62, ry: ham.ry
    });
    b.add(new THREE.CylinderGeometry(0.015, 0.02, 0.09, 6), 0xf1e4c9, {
      x: ham.x + (ham.x < 0 ? -0.105 : 0.105), y: ham.y + 0.005, z: ham.z, rz: ham.x < 0 ? 0.7 : -0.7
    });
    b.add(new THREE.TorusGeometry(0.067, 0.011, 5, 8), P.rope, {
      x: ham.x, y: ham.y, z: ham.z, ry: 0.2, rz: Math.PI / 2
    });
  }
}

function buildCargoFallback(b: UnitPartBuilder): void {
  b.add(new THREE.BoxGeometry(0.29, 0.17, 0.215), 0xffffff, { y: 0.085 });
  for (const y of [0.045, 0.125]) {
    b.add(new THREE.BoxGeometry(0.302, 0.032, 0.227), 0xd8d8d8, { y });
  }
  b.add(new THREE.BoxGeometry(0.32, 0.018, 0.05), 0xe8e8e8, { y: 0.177, ry: Math.PI / 4 });
  b.add(new THREE.BoxGeometry(0.32, 0.018, 0.05), 0xe8e8e8, { y: 0.177, ry: -Math.PI / 4 });
}

const CARGO_BUILDERS: readonly {
  readonly type: ResourceType;
  readonly build: (b: UnitPartBuilder) => void;
}[] = [
  { type: ResourceType.Planks, build: buildCargoPlanks },
  { type: ResourceType.Logs, build: buildCargoLogs },
  { type: ResourceType.SugarCane, build: buildCargoSugarCane },
  { type: ResourceType.Rum, build: buildCargoRum },
  { type: ResourceType.Coal, build: buildCargoCoal },
  { type: ResourceType.IronOre, build: buildCargoIronOre },
  { type: ResourceType.Iron, build: buildCargoIron },
  { type: ResourceType.Cannonballs, build: buildCargoCannonballs },
  { type: ResourceType.Granite, build: buildCargoGranite },
  { type: ResourceType.Fish, build: buildCargoFish },
  { type: ResourceType.Bread, build: buildCargoBread },
  { type: ResourceType.CrabMeat, build: buildCargoCrabMeat },
  { type: ResourceType.Gold, build: buildCargoGold },
  { type: ResourceType.Doubloons, build: buildCargoDoubloons },
  { type: ResourceType.Grain, build: buildCargoGrain },
  { type: ResourceType.Pig, build: buildCargoPig },
  { type: ResourceType.Flour, build: buildCargoFlour },
  { type: ResourceType.Hardtack, build: buildCargoHardtack },
  { type: ResourceType.SaltPork, build: buildCargoSaltPork }
];

/** Visual carrier variants; all share CARRIER_LAYOUT so one animator drives them. */
export enum CarrierVariant {
  Classic = 0,
  Driver = 1
}

export const CARRIER_VARIANT_COUNT = 2;

export interface PirateCarrierBodySet {
  readonly torso: THREE.BufferGeometry;
  readonly head: THREE.BufferGeometry;
  readonly tails: THREE.BufferGeometry;
  readonly arm: THREE.BufferGeometry;
  readonly leg: THREE.BufferGeometry;
  dispose(): void;
}

export interface PirateCarrierCargoSet {
  readonly cargo: readonly (THREE.BufferGeometry | undefined)[];
  readonly fallbackCargo: THREE.BufferGeometry;
  dispose(): void;
}

/** Shared vertex-coloured material for every carrier variant and cargo. */
export function createCarrierMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial(VERTEX_COLOR_MATERIAL);
}

/** Builds the body geometry of one carrier look: classic striped pirate or former driver. */
export function createPirateCarrierBodySet(variant: CarrierVariant): PirateCarrierBodySet {
  const driver = variant === CarrierVariant.Driver;
  const torso = driver ? buildDriverTorsoGeometry() : buildTorsoGeometry();
  const head = driver ? buildDriverHeadGeometry() : buildHeadGeometry();
  const tails = driver
    ? buildTailsGeometry(D.bandana, D.bandanaDark)
    : buildTailsGeometry();
  const arm = driver ? buildDriverArmGeometry() : buildArmGeometry();
  const leg = driver ? buildDriverLegGeometry() : buildLegGeometry();
  return {
    torso, head, tails, arm, leg,
    dispose(): void {
      torso.dispose();
      head.dispose();
      tails.dispose();
      arm.dispose();
      leg.dispose();
    }
  };
}

/** Builds one shared cargo silhouette per resource, used by all carrier variants. */
export function createPirateCarrierCargoSet(): PirateCarrierCargoSet {
  const cargo: (THREE.BufferGeometry | undefined)[] = new Array(RESOURCE_COUNT);
  for (const entry of CARGO_BUILDERS) {
    const builder = new UnitPartBuilder();
    entry.build(builder);
    cargo[entry.type] = builder.build();
  }
  const fallbackBuilder = new UnitPartBuilder();
  buildCargoFallback(fallbackBuilder);
  const fallbackCargo = fallbackBuilder.build();
  return {
    cargo, fallbackCargo,
    dispose(): void {
      fallbackCargo.dispose();
      for (let i = 0; i < cargo.length; i++) cargo[i]?.dispose();
    }
  };
}
