import * as THREE from "three";
import { RUM, STEEL, UNIT_BOX_GEO, part } from "./BuildingParts";

/** Headgear available to the tavern's low-poly pirate crowd. */
export type PirateHat = "tricorn" | "bandana" | "cap" | "bucket" | "bald";
export type PirateBeard = "none" | "stubble" | "full";

/** One pirate's look: palette, silhouette quirks and build. */
export interface PirateLook {
  readonly skin: number;
  readonly shirt: number;
  readonly pants: number;
  readonly vest: number | null;
  readonly sash: number;
  readonly hair: number;
  readonly hat: PirateHat;
  readonly hatColor: number;
  readonly beard: PirateBeard;
  readonly eyepatch: boolean;
  readonly pegLeg: boolean;
  readonly hook: boolean;
  readonly withMug: boolean;
  readonly girth: number;
  readonly scale: number;
}

export interface TavernPirateRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeft: THREE.Group;
  readonly foreLeft: THREE.Group;
  readonly armRight: THREE.Group;
  readonly foreRight: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
  readonly shinLeft: THREE.Group;
  readonly shinRight: THREE.Group;
  readonly mug: THREE.Group | null;
}

const HIP_Y = 0.25;
const THIGH_LEN = 0.105;
const SHIN_LEN = 0.105;
const SHOULDER_Y = 0.17;
const UPPER_ARM_LEN = 0.095;

const BODY_GEO = new THREE.SphereGeometry(1, 8, 6);
const HEAD_GEO = new THREE.SphereGeometry(0.082, 9, 7);
const NOSE_GEO = new THREE.SphereGeometry(0.024, 6, 4);
const EYE_GEO = new THREE.SphereGeometry(0.011, 5, 4);
const HAND_GEO = new THREE.SphereGeometry(0.028, 6, 5);
const TUFT_GEO = new THREE.SphereGeometry(0.03, 5, 4);
const LIMB_GEO = new THREE.CylinderGeometry(0.86, 1, 1, 6);
LIMB_GEO.translate(0, -0.5, 0);
const BOOT_GEO = new THREE.BoxGeometry(0.08, 0.05, 0.13);
const UNIT_CYL_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);
const MUG_GEO = new THREE.CylinderGeometry(0.038, 0.032, 0.075, 8);
const MUG_HANDLE_GEO = new THREE.TorusGeometry(0.026, 0.008, 5, 8, Math.PI * 1.5);
const MUG_RUM_GEO = new THREE.CylinderGeometry(0.033, 0.033, 0.008, 8);
const BEARD_GEO = new THREE.SphereGeometry(1, 7, 5);
const TRICORN_BRIM_GEO = new THREE.CylinderGeometry(0.146, 0.146, 0.026, 3);
const TRICORN_CROWN_GEO = new THREE.CylinderGeometry(0.072, 0.088, 0.08, 6);
const BANDANA_GEO = new THREE.SphereGeometry(0.088, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
const CAP_GEO = new THREE.CylinderGeometry(0.08, 0.092, 0.062, 7);
const CAP_BRIM_GEO = new THREE.BoxGeometry(0.135, 0.02, 0.085);
const BUCKET_GEO = new THREE.CylinderGeometry(0.088, 0.112, 0.075, 7);
const KNOT_GEO = new THREE.SphereGeometry(0.024, 5, 4);
const TAIL_GEO = new THREE.ConeGeometry(0.02, 0.085, 4);
TAIL_GEO.translate(0, 0.042, 0);
const HOOK_GEO = new THREE.TorusGeometry(0.032, 0.012, 5, 8, Math.PI * 1.35);
const PEG_TIP_GEO = new THREE.CylinderGeometry(0.012, 0.03, 0.03, 6);

const materialCache = new Map<number, THREE.MeshStandardMaterial>();

function flat(hex: number): THREE.MeshStandardMaterial {
  let material = materialCache.get(hex);
  if (material === undefined) {
    material = new THREE.MeshStandardMaterial({
      color: hex, roughness: 0.86, metalness: 0.02, flatShading: true
    });
    materialCache.set(hex, material);
  }
  return material;
}

function shade(hex: number, factor: number): number {
  const r = Math.round(((hex >> 16) & 0xff) * factor);
  const g = Math.round(((hex >> 8) & 0xff) * factor);
  const b = Math.round((hex & 0xff) * factor);
  return (r << 16) | (g << 8) | b;
}

/** A wooden rum mug with an iron band and its origin at the cup's centre. */
function createMug(): THREE.Group {
  const mug = new THREE.Group();
  const wood = flat(0xa87a48);
  part(mug, MUG_GEO, wood, 0, 0, 0);
  const band = part(mug, UNIT_CYL_GEO, STEEL, 0, 0.012, 0);
  band.scale.set(0.0395, 0.014, 0.0395);
  part(mug, MUG_RUM_GEO, RUM, 0, 0.034, 0);
  const handle = part(mug, MUG_HANDLE_GEO, wood, 0.043, 0, 0, 0, 0, -0.7);
  handle.scale.setScalar(1.05);
  return mug;
}

/** A standalone rum mug resting on y = 0, for counter and table tops. */
export function makeRumMug(): THREE.Group {
  const group = new THREE.Group();
  const mug = createMug();
  mug.position.y = 0.0375;
  group.add(mug);
  return group;
}

/** Builds a low-poly pirate rig. `sit` folds the legs forward for barrel seats. */
export function createTavernPirateRig(look: PirateLook, pose: "stand" | "sit"): TavernPirateRig {
  const root = new THREE.Group();
  root.rotation.order = "YXZ";
  root.scale.setScalar(look.scale);

  const skin = flat(look.skin);
  const skinShade = flat(shade(look.skin, 0.74));
  const shirt = flat(look.shirt);
  const pants = flat(look.pants);
  const hair = flat(look.hair);
  const boot = flat(0x35251a);
  const dark = flat(0x241a12);
  const girth = look.girth;

  // Torso: a pot-bellied shirt ellipsoid with sash, belt, buckle and optional vest.
  const torso = new THREE.Group();
  torso.position.y = HIP_Y;
  root.add(torso);
  const body = part(torso, BODY_GEO, shirt, 0, 0.1, 0.004);
  body.scale.set(0.185 * girth, 0.15 + (girth - 1) * 0.03, 0.145 * girth);

  const belt = part(torso, UNIT_CYL_GEO, dark, 0, 0.018, 0.004);
  belt.scale.set(0.163 * girth, 0.04, 0.138 * girth);
  const buckle = part(torso, UNIT_BOX_GEO, flat(0xe0a93a), 0, 0.018, 0.144 * girth);
  buckle.scale.set(0.05, 0.045, 0.022);
  const sash = part(torso, UNIT_CYL_GEO, flat(look.sash), 0, 0.062, 0.004);
  sash.scale.set(0.168 * girth, 0.03, 0.142 * girth);
  const sashTail = part(torso, UNIT_BOX_GEO, flat(look.sash), 0.148 * girth, -0.02, 0.06, 0, 0, 0.2);
  sashTail.scale.set(0.036, 0.13, 0.022);

  if (look.vest !== null) {
    const vest = flat(look.vest);
    for (const side of [-1, 1]) {
      const panel = part(torso, UNIT_BOX_GEO, vest, side * 0.058 * girth, 0.135, 0.126 * girth, 0.02, 0, 0);
      panel.scale.set(0.075 * girth, 0.17, 0.028);
      panel.rotation.y = -side * 0.22;
    }
  }
  const kerchief = part(torso, UNIT_BOX_GEO, flat(look.sash), 0, 0.222, 0.052, 0.28, 0, 0);
  kerchief.scale.set(0.088, 0.03, 0.055);
  const neck = part(torso, UNIT_CYL_GEO, skinShade, 0, 0.225, 0.008);
  neck.scale.set(0.045, 0.05, 0.045);

  // Head: skull, nose, eyes, beard, eyepatch and a silhouette-defining hat.
  const head = new THREE.Group();
  head.position.set(0, 0.23, 0.012);
  torso.add(head);
  const skull = part(head, HEAD_GEO, skin, 0, 0.072, 0);
  skull.scale.set(1.04, 0.98, 0.96);
  const nose = part(head, NOSE_GEO, skinShade, 0, 0.062, 0.079);
  nose.scale.set(0.9, 0.95, 1.15);
  for (const side of [-1, 1]) {
    if (look.eyepatch && side === -1) continue;
    const eye = part(head, EYE_GEO, dark, side * 0.031, 0.088, 0.073);
    eye.scale.set(1, 1, 0.7);
  }
  if (look.beard === "full") {
    const beard = part(head, BEARD_GEO, hair, 0, 0.03, 0.05);
    beard.scale.set(0.072, 0.066, 0.052);
    for (const side of [-1, 1]) {
      const stache = part(head, UNIT_BOX_GEO, hair, side * 0.026, 0.052, 0.08, 0, 0, -side * 0.2);
      stache.scale.set(0.042, 0.013, 0.018);
    }
  } else if (look.beard === "stubble") {
    const stubble = part(head, BEARD_GEO, skinShade, 0, 0.036, 0.042);
    stubble.scale.set(0.079, 0.056, 0.05);
  }
  if (look.eyepatch) {
    const patch = part(head, UNIT_BOX_GEO, dark, -0.031, 0.086, 0.077);
    patch.scale.set(0.058, 0.05, 0.016);
    const strap = part(head, UNIT_BOX_GEO, dark, 0, 0.1, 0.066, 0, 0, 0.34);
    strap.scale.set(0.168, 0.013, 0.024);
  }
  const hatMat = flat(look.hatColor);
  if (look.hat === "tricorn") {
    const brim = part(head, TRICORN_BRIM_GEO, hatMat, 0, 0.132, 0.004, -0.04, 0, 0.05);
    brim.scale.set(1, 1, 1);
    part(head, TRICORN_CROWN_GEO, hatMat, 0, 0.16, 0.002, -0.04, 0, 0.05);
    const trim = part(head, UNIT_BOX_GEO, flat(0xe0a93a), 0.035, 0.195, 0.03, 0, 0.6, 0.1);
    trim.scale.set(0.055, 0.016, 0.016);
  } else if (look.hat === "bandana") {
    const cap = part(head, BANDANA_GEO, hatMat, 0, 0.076, 0);
    cap.scale.set(1.04, 0.9, 1.0);
    part(head, KNOT_GEO, hatMat, 0.02, 0.078, -0.085);
    for (const side of [-1, 1]) {
      const tail = part(head, TAIL_GEO, hatMat, 0.02 + side * 0.022, 0.07, -0.092, -1.0, 0, side * 0.5);
      tail.scale.set(0.9, 0.95, 0.7);
    }
  } else if (look.hat === "cap") {
    part(head, CAP_GEO, hatMat, 0, 0.146, -0.004, -0.05, 0, 0.04);
    part(head, CAP_BRIM_GEO, hatMat, 0, 0.119, 0.088, 0.12, 0, 0.04);
  } else if (look.hat === "bucket") {
    part(head, BUCKET_GEO, hatMat, 0, 0.148, -0.002, -0.04, 0, 0.05);
  } else {
    for (const side of [-1, 1]) {
      const tuft = part(head, TUFT_GEO, hair, side * 0.068, 0.082, -0.02);
      tuft.scale.set(0.75, 1.25, 1.5);
    }
  }

  // Arms: pivot at the shoulder, forearm hangs from the elbow; right hand can hold a mug or hook.
  const shoulderX = 0.165 * Math.max(girth, 0.9) + 0.012;
  const makeArm = (side: 1 | -1): { upper: THREE.Group; fore: THREE.Group } => {
    const upper = new THREE.Group();
    upper.position.set(side * shoulderX, SHOULDER_Y, 0.006);
    torso.add(upper);
    const sleeve = part(upper, LIMB_GEO, shirt, 0, 0, 0);
    sleeve.scale.set(0.04, UPPER_ARM_LEN, 0.04);
    const fore = new THREE.Group();
    fore.position.y = -UPPER_ARM_LEN;
    upper.add(fore);
    const arm = part(fore, LIMB_GEO, skin, 0, 0, 0);
    arm.scale.set(0.029, 0.085, 0.029);
    if (side === -1 && look.hook) {
      const hook = part(fore, HOOK_GEO, flat(0x94a3b8), 0, -0.11, 0.022, 0, 0, -0.6);
      hook.scale.setScalar(1.1);
    } else {
      const hand = part(fore, HAND_GEO, skin, 0, -0.092, 0.004);
      hand.scale.set(0.95, 1.05, 0.95);
    }
    return { upper, fore };
  };
  const left = makeArm(1);
  const right = makeArm(-1);

  let mug: THREE.Group | null = null;
  const rightHoldsMug = look.withMug && !look.hook;
  if (look.withMug) {
    // A stolen mug still hangs from the hook arm; it just rides lower on the forearm.
    mug = createMug();
    mug.position.set(0.012, -0.098, 0.042);
    right.fore.add(mug);
  }

  if (pose === "sit") {
    left.upper.rotation.set(-0.5, 0, 0.26);
    left.fore.rotation.x = -0.95;
    right.upper.rotation.set(-0.55, 0, -0.28);
    right.fore.rotation.x = -1.15;
  } else {
    left.upper.rotation.set(0.03, 0, 0.17);
    left.fore.rotation.x = -0.14;
    if (rightHoldsMug) {
      right.upper.rotation.set(-0.55, 0, -0.28);
      right.fore.rotation.x = -1.15;
    } else {
      right.upper.rotation.set(0.03, 0, -0.17);
      right.fore.rotation.x = -0.14;
    }
  }
  if (mug !== null) {
    const upperX = right.upper.rotation.x;
    mug.rotation.x = -(upperX + right.fore.rotation.x);
  }

  // Legs: hip-pivoted thigh, knee-pivoted shin and a chunky boot; one may be a peg.
  const makeLeg = (side: 1 | -1): { leg: THREE.Group; shin: THREE.Group } => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.066 * Math.min(girth, 1.15), HIP_Y, 0);
    root.add(leg);
    const shin = new THREE.Group();
    shin.position.y = -THIGH_LEN;
    leg.add(shin);
    if (look.pegLeg && side === -1) {
      const peg = part(leg, LIMB_GEO, flat(0x6b4423), 0, 0, 0);
      peg.scale.set(0.032, 0.225, 0.032);
      part(leg, PEG_TIP_GEO, dark, 0, -0.232, 0);
    } else {
      const thigh = part(leg, LIMB_GEO, pants, 0, 0, 0);
      thigh.scale.set(0.058, THIGH_LEN, 0.058);
      const calf = part(shin, LIMB_GEO, pants, 0, 0, 0);
      calf.scale.set(0.048, SHIN_LEN, 0.048);
      part(shin, BOOT_GEO, boot, 0, -0.125, 0.032);
    }
    return { leg, shin };
  };
  const legLeft = makeLeg(1);
  const legRight = makeLeg(-1);

  if (pose === "sit") {
    legLeft.leg.rotation.x = -1.42;
    legLeft.shin.rotation.x = 1.42;
    legRight.leg.rotation.x = -1.42;
    legRight.shin.rotation.x = 1.42;
    torso.rotation.x = 0.04;
  }

  return {
    root, torso, head,
    armLeft: left.upper, foreLeft: left.fore,
    armRight: right.upper, foreRight: right.fore,
    legLeft: legLeft.leg, legRight: legRight.leg,
    shinLeft: legLeft.shin, shinRight: legRight.shin,
    mug
  };
}

function look(
  required: Pick<PirateLook, "skin" | "shirt" | "pants" | "hat" | "hatColor">,
  extra: Partial<PirateLook> = {}
): PirateLook {
  return {
    vest: null, sash: 0xc93b2b, hair: 0x3a2416, beard: "none",
    eyepatch: false, pegLeg: false, hook: false, withMug: false,
    girth: 1, scale: 0.66, ...required, ...extra
  };
}

/** Deterministic crowd of distinct corsairs: queue, table drinkers, bar staff and gallery. */
export const PIRATE_LOOKS: readonly PirateLook[] = [
  // 0-5: hiring queue outside the door.
  look({ skin: 0xe0a47a, shirt: 0x7a2e2a, pants: 0x2c3540, hat: "tricorn", hatColor: 0x1f2430 }, {
    vest: 0x3f2a1c, sash: 0xd4a13a, hair: 0xb8b0a0, beard: "full",
    eyepatch: true, girth: 1.1, scale: 0.72
  }),
  look({ skin: 0xd99a6c, shirt: 0x2a7f83, pants: 0x40342a, hat: "bandana", hatColor: 0xb53024 }, {
    sash: 0xd97718, pegLeg: true, hook: true, girth: 0.95, scale: 0.64, beard: "stubble"
  }),
  look({ skin: 0xc98a5e, shirt: 0xd9c9a3, pants: 0x4a3b2e, hat: "bucket", hatColor: 0xc9a24a }, {
    vest: 0x6e4a2f, hair: 0x4a2d1b, beard: "full", girth: 1.22, scale: 0.66
  }),
  look({ skin: 0x8d5a3b, shirt: 0x4a6b3a, pants: 0x2f3440, hat: "tricorn", hatColor: 0x2f2a25 }, {
    sash: 0xe0a93a, withMug: true, girth: 1.0, scale: 0.7, beard: "stubble"
  }),
  look({ skin: 0xf0b58a, shirt: 0x6b4a6e, pants: 0x3b3026, hat: "cap", hatColor: 0x8a3b2a }, {
    sash: 0x2a7f83, girth: 0.88, scale: 0.62
  }),
  look({ skin: 0xb87a52, shirt: 0xc9b089, pants: 0x384a5a, hat: "bandana", hatColor: 0x2f7f6f }, {
    sash: 0x8a3b2a, hair: 0x2a1c12, beard: "full", girth: 1.05, scale: 0.68, hook: true
  }),
  // 6-11: yard drinkers seated on barrels around the two tables.
  look({ skin: 0xe0a47a, shirt: 0xb84a2f, pants: 0x2f3a44, hat: "tricorn", hatColor: 0x2a2118 }, {
    vest: 0x4a3324, sash: 0xd4a13a, hair: 0xb8b0a0, beard: "full",
    withMug: true, girth: 1.15, scale: 0.66
  }),
  look({ skin: 0x9a6642, shirt: 0x3f7f8a, pants: 0x40332a, hat: "bandana", hatColor: 0xd9a13a }, {
    sash: 0xb53024, eyepatch: true, withMug: true, girth: 0.92, scale: 0.62
  }),
  look({ skin: 0xd69870, shirt: 0x8a8a5a, pants: 0x3a2f28, hat: "bucket", hatColor: 0x8a6a3f }, {
    vest: 0x5a3a24, sash: 0xc93b2b, hair: 0x3a2416, beard: "stubble",
    withMug: true, girth: 1.25, scale: 0.68
  }),
  look({ skin: 0xf1c29a, shirt: 0xd0b78c, pants: 0x2e3d4f, hat: "cap", hatColor: 0xa53a2a }, {
    sash: 0x2a7f83, vest: 0x4a5a3a, withMug: true, girth: 0.95, scale: 0.64
  }),
  look({ skin: 0xc68a5e, shirt: 0x5b7a3f, pants: 0x46352a, hat: "tricorn", hatColor: 0x3a2e22 }, {
    vest: 0x2f3b4a, sash: 0xe0a93a, hair: 0x6b3a1f, beard: "full",
    withMug: true, girth: 1.1, scale: 0.7
  }),
  look({ skin: 0x7a4c31, shirt: 0xe0cfa8, pants: 0x3f4650, hat: "bandana", hatColor: 0xb53024 }, {
    sash: 0xd97718, eyepatch: true, withMug: true, girth: 1.3, scale: 0.65
  }),
  // 12-15: bar counter and serving hatch.
  look({ skin: 0xe3aa80, shirt: 0xc9b089, pants: 0x33404d, hat: "bandana", hatColor: 0x2f7f6f }, {
    sash: 0xc93b2b, withMug: true, girth: 1.0, scale: 0.64
  }),
  look({ skin: 0xa56b45, shirt: 0x9a3b3b, pants: 0x2e2a36, hat: "tricorn", hatColor: 0x221c18 }, {
    vest: 0x3f2a1c, sash: 0xd4a13a, beard: "full", withMug: true, girth: 1.15, scale: 0.68
  }),
  look({ skin: 0xf0b98f, shirt: 0xd9c48f, pants: 0x3a2e26, hat: "cap", hatColor: 0x4a5a6a }, {
    sash: 0x8a3b2a, eyepatch: true, withMug: true, girth: 0.95, scale: 0.62
  }),
  look({ skin: 0xd99a6c, shirt: 0xe6dcc4, pants: 0x2f3a4a, hat: "bald", hatColor: 0x000000 }, {
    vest: 0x7a4527, sash: 0x2f7f6f, hair: 0xb8b0a0, beard: "full",
    withMug: true, girth: 1.35, scale: 0.7
  }),
  // 16-18: upper gallery drinkers behind the railing.
  look({ skin: 0xcf9066, shirt: 0x6a3f66, pants: 0x2f3a44, hat: "tricorn", hatColor: 0x2a2118 }, {
    vest: 0x3a2c3f, sash: 0xe0a93a, withMug: true, girth: 1.05, scale: 0.66, beard: "stubble"
  }),
  look({ skin: 0xeab48c, shirt: 0xc98a2e, pants: 0x3d3229, hat: "bucket", hatColor: 0x7a5a36 }, {
    sash: 0x8a3b2a, withMug: true, girth: 0.96, scale: 0.62
  }),
  look({ skin: 0x8a5738, shirt: 0x3f6f6a, pants: 0x3a3029, hat: "bandana", hatColor: 0xd9a13a }, {
    sash: 0xb53024, withMug: true, girth: 1.12, scale: 0.66, beard: "full", hair: 0x2a1c12
  }),
  // 19: standing toastmaster on the gallery.
  look({ skin: 0xe0a47a, shirt: 0xa83b2f, pants: 0x26303c, hat: "tricorn", hatColor: 0x1c1714 }, {
    vest: 0x3f2a1c, sash: 0xe0a93a, hair: 0x4a2d1b, beard: "full",
    withMug: true, girth: 1.0, scale: 0.68
  }),
  // 20-21: spare looks for extra crowd variety.
  look({ skin: 0xf0c19b, shirt: 0x4e6a8a, pants: 0x40342a, hat: "bandana", hatColor: 0x7a2e2a }, {
    sash: 0xd4a13a, girth: 0.9, scale: 0.64, withMug: true
  }),
  look({ skin: 0xb07a52, shirt: 0x8a7a3f, pants: 0x2e2a30, hat: "cap", hatColor: 0x3a3f4a }, {
    sash: 0xc93b2b, vest: 0x4a3324, beard: "stubble", girth: 1.18, scale: 0.7, pegLeg: true
  })
];
