import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BONE, COPPER, COPPER_DARK, GLASS_GREEN, GOLD, IRON, LEATHER, PLANK, PLANK_LIGHT,
  ROPE, RUM, SCARLET, STEAM, STONE, STONE_DARK, TUNNEL_DARK, WINDOW_LIT, WOOD, WOOD_DARK,
  WOOD_PALE, addBeam, addCrookedDeck, addCurvedTube, disableShadows, enableShadows,
  makeBarrel, makeGableRoof, part, standardMaterial
} from "./BuildingParts";
import { CanePile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.Distillery).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Distillery).outputBufferMax;
const DECK_Y = 0.09;

const BOTTLE_X = -0.26;
const BOTTLE_Y = 0.13;
const BOTTLE_Z = 0.34;
const BOTTLE_TILT_X = -0.04;
const BOTTLE_TILT_Z = -0.12;
const BOTTLE_CENTER = new THREE.Vector3(BOTTLE_X, BOTTLE_Y, BOTTLE_Z);
const BOTTLE_TILT = new THREE.Euler(BOTTLE_TILT_X, 0, BOTTLE_TILT_Z);

const PORTAL_X = -0.2;
const PORTAL_Y = 0.61;
const PORTAL_Z = 0.21;

const DOOR_X = 0.64;
const DOOR_Z = 0.215;
const BALCONY_X = 0.62;
const BALCONY_Z = 0.33;
const BALCONY_Y = 0.755;
const PIRATE_YAW = -0.18;
const PIRATE_SCALE = 0.62;
const ROPE_ANCHOR = new THREE.Vector3(0.9, 0.985, 0.49);
const ROPE_SEGMENTS = 10;
const ROPE_LENGTH = 0.9;

const SPOUT_TIP = new THREE.Vector3(0.405, 2.115, 0.155);

const BUBBLES = 10;
const RINGS = 6;
const BUBBLE_SPEED = 0.055;
const RING_SPEED = 0.042;
const BUBBLE_RISE = 0.85;
const RING_RISE = 0.72;
const STEAM_FADE_START = 0.85;

type Profile = readonly (readonly [number, number])[];

const BOTTLE_PROFILE: Profile = [
  [0.001, 0],
  [0.31, 0],
  [0.345, 0.05],
  [0.39, 0.16],
  [0.425, 0.34],
  [0.43, 0.48],
  [0.40, 0.62],
  [0.33, 0.76],
  [0.22, 0.88],
  [0.15, 0.98],
  [0.135, 1.12],
  [0.14, 1.30],
  [0.185, 1.34],
  [0.185, 1.37]
];

const RUM_PROFILE: Profile = [
  [0.001, 0.01],
  [0.255, 0.01],
  [0.29, 0.06],
  [0.33, 0.20],
  [0.355, 0.34],
  [0.36, 0.46],
  [0.335, 0.55],
  [0.001, 0.58]
];

const RUM_AMBER = RUM.clone();
RUM_AMBER.color.setHex(0x9a4a12);
RUM_AMBER.roughness = 0.42;
const RUM_STREAM = RUM.clone();
RUM_STREAM.color.setHex(0xd97718);
RUM_STREAM.roughness = 0.25;
RUM_STREAM.emissive.setHex(0x7c2d12);
RUM_STREAM.emissiveIntensity = 0.4;

// Jovial rum-soaked distiller palette (per-model materials, never shared state).
const P_SKIN = standardMaterial(0xe9a77c, 0.78, 0.02);
const P_NOSE = standardMaterial(0xd9654a, 0.72, 0.03);
const P_CHEEK = standardMaterial(0xdf8a70, 0.78, 0.02);
const P_SHIRT = standardMaterial(0xf1ead8, 0.84, 0.02);
const P_PANTS = standardMaterial(0x1f3b5c, 0.84, 0.02);
const P_BOOT = standardMaterial(0x3b2a1e, 0.86, 0.02);
const P_HAIR = standardMaterial(0x4a2d1b, 0.86, 0.02);
const P_BEARD = standardMaterial(0x6b3a1f, 0.88, 0.02);
const P_DARK = standardMaterial(0x14181f, 0.5, 0.02);
const P_BANDANA_DARK = standardMaterial(0xa12d22, 0.84, 0.02);
const P_VEST = standardMaterial(0x7c4a2d, 0.88, 0.02, true);

function toProfile(profile: Profile): THREE.Vector2[] {
  return profile.map(([radius, height]) => new THREE.Vector2(radius, height));
}

function profileRadiusAt(profile: Profile, y: number): number {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    if (y <= y1) {
      const t = THREE.MathUtils.clamp((y - y0) / Math.max(y1 - y0, 1e-4), 0, 1);
      return r0 + (r1 - r0) * t;
    }
  }
  return profile[profile.length - 1][0];
}

/** A point on the tilted bottle's local cylinder, in distillery root space. */
function onBottle(radius: number, y: number, angle: number): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
    .applyEuler(BOTTLE_TILT)
    .add(BOTTLE_CENTER);
}

// Copper tap on the bottle's front belly, pouring into a fixed receiving barrel.
const TAP_Y = 0.42;
const TAP_ANGLE = 1.0;
const TAP_SURFACE = onBottle(
  profileRadiusAt(BOTTLE_PROFILE, TAP_Y) - 0.015, TAP_Y, TAP_ANGLE
);
const TAP_MID = onBottle(
  profileRadiusAt(BOTTLE_PROFILE, TAP_Y) + 0.115, TAP_Y, TAP_ANGLE
);
const TAP_SPOUT = new THREE.Vector3(
  TAP_MID.x + 0.012, TAP_MID.y - 0.075, TAP_MID.z + 0.025
);
const DRIP_BARREL_X = 0.07;
const DRIP_BARREL_Z = 0.82;
const DRIP_BARREL_SCALE = 0.52;
const DRIP_TOP_Y = DECK_Y + 0.36 * DRIP_BARREL_SCALE;
const STREAM_START = new THREE.Vector3(
  TAP_SPOUT.x, TAP_SPOUT.y - 0.015, TAP_SPOUT.z
);
const STREAM_END = new THREE.Vector3(
  DRIP_BARREL_X, DRIP_TOP_Y + 0.008, DRIP_BARREL_Z
);
const STREAM_MID = new THREE.Vector3(
  (STREAM_START.x + STREAM_END.x) * 0.5,
  (STREAM_START.y + STREAM_END.y) * 0.5,
  (STREAM_START.z + STREAM_END.z) * 0.5 - 0.008
);

const BOTTLE_GEO = new THREE.LatheGeometry(toProfile(BOTTLE_PROFILE), 20);
const RUM_GEO = new THREE.LatheGeometry(toProfile(RUM_PROFILE), 18);
const BOTTLE_LIP_GEO = new THREE.TorusGeometry(0.175, 0.036, 8, 20);
const BOTTLE_CAP_GEO = new THREE.CylinderGeometry(0.105, 0.082, 0.12, 10);

// Big crooked timber hall: stone plinth, plank walls, sagging gable roof.
const STONE_BASE_GEO = new RoundedBoxGeometry(1.80, 0.36, 1.10, 2, 0.045);
const WALL_BODY_GEO = new RoundedBoxGeometry(1.74, 0.70, 1.04, 3, 0.055);
const FRONT_PLANK_GEO = new RoundedBoxGeometry(0.105, 0.66, 0.035, 2, 0.012);
const CORNER_POST_GEO = new RoundedBoxGeometry(0.10, 1.06, 0.10, 2, 0.02);
const EAVES_BEAM_GEO = new RoundedBoxGeometry(1.86, 0.08, 0.09, 2, 0.02);
const WALL_PATCH_GEO = new RoundedBoxGeometry(0.06, 0.44, 0.42, 2, 0.018);
const ROOF_PATCH_GEO = new RoundedBoxGeometry(0.36, 0.045, 0.42, 2, 0.015);
const CHIMNEY_GEO = new RoundedBoxGeometry(0.16, 0.52, 0.16, 2, 0.025);
const CHIMNEY_CAP_GEO = new RoundedBoxGeometry(0.22, 0.055, 0.22, 2, 0.015);
const GABLE_WINDOW_GEO = new THREE.CylinderGeometry(0.072, 0.072, 0.03, 12);
const GABLE_WINDOW_RING_GEO = new THREE.TorusGeometry(0.082, 0.022, 6, 16);

// Giant copper collar framing the bottle where it passes through the facade.
const PORTAL_RING_GEO = new THREE.TorusGeometry(0.44, 0.055, 8, 28);
const PORTAL_INNER_GEO = new THREE.TorusGeometry(0.398, 0.02, 6, 24);
const PORTAL_BOLT_GEO = new THREE.SphereGeometry(0.036, 7, 5);
const PORTAL_WEDGE_GEO = new RoundedBoxGeometry(0.16, 0.06, 0.16, 1, 0.015);

const CRADLE_SKID_GEO = new RoundedBoxGeometry(0.10, 0.085, 0.68, 2, 0.025);
const CRADLE_BOARD_GEO = new RoundedBoxGeometry(0.64, 0.065, 0.11, 2, 0.02);
const CHOCK_GEO = new RoundedBoxGeometry(0.18, 0.17, 0.42, 2, 0.035);

const DOOR_HOLE_GEO = new THREE.BoxGeometry(0.24, 0.40, 0.04);
const DOOR_POST_GEO = new THREE.BoxGeometry(0.055, 0.45, 0.075);
const DOOR_LINTEL_GEO = new THREE.BoxGeometry(0.34, 0.06, 0.085);
const DOOR_KNOCKER_GEO = new THREE.TorusGeometry(0.04, 0.012, 6, 12);
const PORCH_BOARD_GEO = new RoundedBoxGeometry(0.34, 0.055, 0.20, 2, 0.018);
const PORCH_STEP_GEO = new RoundedBoxGeometry(0.28, 0.045, 0.11, 2, 0.015);

const BALCONY_GEO = new RoundedBoxGeometry(0.62, 0.07, 0.34, 2, 0.025);
const RAIL_POST_GEO = new THREE.BoxGeometry(0.05, 0.26, 0.05);
const RAIL_BAR_GEO = new THREE.BoxGeometry(0.58, 0.045, 0.05);

const SPOUT_NOZZLE_GEO = new THREE.CylinderGeometry(0.052, 0.047, 0.13, 10);
const SPOUT_RIM_GEO = new THREE.TorusGeometry(0.052, 0.016, 6, 12);
const STEAM_BUBBLE_GEO = new THREE.SphereGeometry(0.075, 10, 8);
const STEAM_RING_GEO = new THREE.TorusGeometry(0.10, 0.018, 6, 14);
const DIPPER_HANDLE_GEO = new THREE.CylinderGeometry(0.012, 0.014, 0.11, 6);
const DIPPER_BOWL_GEO = new THREE.SphereGeometry(0.032, 8, 6);
const P_RUM_GEO = new THREE.SphereGeometry(0.022, 6, 4);

const TAP_VALVE_GEO = new RoundedBoxGeometry(0.10, 0.075, 0.10, 2, 0.02);
const TAP_STEM_GEO = new THREE.CylinderGeometry(0.014, 0.018, 0.07, 6);
const TAP_WHEEL_GEO = new THREE.TorusGeometry(0.055, 0.014, 6, 12);
const TAP_SPOKE_GEO = new THREE.BoxGeometry(0.09, 0.014, 0.014);
const TAP_NOZZLE_RING_GEO = new THREE.TorusGeometry(0.03, 0.008, 5, 10);
const TAP_HOLE_GEO = new THREE.CylinderGeometry(0.047, 0.047, 0.012, 12);
const TAP_POOL_GEO = new THREE.CylinderGeometry(0.034, 0.034, 0.01, 12);
const TAP_DROP_GEO = new THREE.SphereGeometry(0.022, 8, 6);
const TAP_RIPPLE_GEO = new THREE.TorusGeometry(0.022, 0.006, 5, 10);

// Rope hanging from the balcony: one shared unit cylinder, scaled per segment.
const ROPE_UNIT_GEO = new THREE.CylinderGeometry(1, 1, 1, 6);
const ROPE_TIE_GEO = new THREE.TorusGeometry(0.05, 0.016, 5, 10);
const ROPE_END_GEO = new THREE.SphereGeometry(0.032, 7, 5);
const ROPE_UP = new THREE.Vector3(0, 1, 0);

// Drunk pirate geometry: continuous pear-shaped body, wrap vest, bandana and grin.
const P_BODY_PROFILE: Profile = [
  [0.001, -0.02],
  [0.105, -0.02],
  [0.13, 0.015],
  [0.148, 0.06],
  [0.158, 0.11],
  [0.152, 0.155],
  [0.135, 0.195],
  [0.112, 0.225],
  [0.085, 0.25],
  [0.062, 0.27],
  [0.05, 0.285],
  [0.001, 0.29]
];
const P_VEST_PROFILE: Profile = [
  [0.138, 0.015],
  [0.158, 0.06],
  [0.169, 0.115],
  [0.163, 0.16],
  [0.146, 0.2],
  [0.124, 0.23],
  [0.108, 0.248]
];
const P_BODY_GEO = new THREE.LatheGeometry(toProfile(P_BODY_PROFILE), 16);
const P_VEST_GEO = new THREE.LatheGeometry(
  toProfile(P_VEST_PROFILE), 18, 0.9, Math.PI * 2 - 1.8
);
const P_PELVIS_GEO = new THREE.SphereGeometry(0.12, 10, 8);
const P_NECK_GEO = new THREE.CylinderGeometry(0.045, 0.056, 0.08, 8);
const P_COLLAR_GEO = new THREE.TorusGeometry(0.06, 0.018, 5, 12);
const P_BUTTON_GEO = new THREE.SphereGeometry(0.013, 6, 5);
const P_SHOULDER_GEO = new THREE.SphereGeometry(0.062, 8, 6);
const P_HEAD_GEO = new THREE.SphereGeometry(0.105, 12, 9);
const P_NOSE_GEO = new THREE.SphereGeometry(0.045, 9, 7);
const P_CHEEK_GEO = new THREE.SphereGeometry(0.034, 7, 5);
const P_EYE_GEO = new THREE.SphereGeometry(0.018, 7, 5);
const P_BROW_GEO = new THREE.BoxGeometry(0.05, 0.012, 0.014);
const P_MOUTH_GEO = new THREE.SphereGeometry(0.038, 8, 6);
const P_TEETH_GEO = new THREE.BoxGeometry(0.052, 0.012, 0.012);
const P_MUSTACHE_GEO = new THREE.SphereGeometry(0.032, 7, 5);
const P_BEARD_GEO = new THREE.SphereGeometry(0.085, 10, 7);
const P_EAR_GEO = new THREE.SphereGeometry(0.032, 7, 5);
const P_BANDANA_GEO = new THREE.SphereGeometry(
  0.112, 12, 7, 0, Math.PI * 2, 0, 1.3
);
const P_BANDANA_RING_GEO = new THREE.TorusGeometry(0.108, 0.018, 6, 16);
const P_TAIL_GEO = new THREE.ConeGeometry(0.03, 0.11, 5);
const P_EARRING_GEO = new THREE.TorusGeometry(0.02, 0.006, 5, 10);
const P_UPPER_ARM_GEO = new THREE.CylinderGeometry(0.045, 0.058, 0.12, 8);
const P_ARM_CUFF_GEO = new THREE.CylinderGeometry(0.052, 0.052, 0.025, 8);
const P_FOREARM_GEO = new THREE.CylinderGeometry(0.036, 0.044, 0.11, 8);
const P_HAND_GEO = new THREE.SphereGeometry(0.044, 8, 6);
const P_PANTS_GEO = new THREE.CylinderGeometry(0.055, 0.06, 0.085, 8);
const P_BOOT_CUFF_GEO = new THREE.CylinderGeometry(0.066, 0.066, 0.022, 8);
const P_BOOT_SHAFT_GEO = new THREE.CylinderGeometry(0.055, 0.062, 0.06, 8);
const P_BOOT_FOOT_GEO = new THREE.SphereGeometry(0.06, 8, 6);
const P_SASH_GEO = new THREE.CylinderGeometry(0.145, 0.152, 0.05, 14);
const P_SASH_KNOT_GEO = new THREE.SphereGeometry(0.038, 7, 5);
const P_SASH_TAIL_GEO = new THREE.ConeGeometry(0.025, 0.09, 4);
const P_BUCKLE_GEO = new THREE.BoxGeometry(0.05, 0.045, 0.02);
const P_TOOTH_GEO = new THREE.BoxGeometry(0.014, 0.014, 0.012);

interface DrunkPirateRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly tails: THREE.Group;
  readonly armLeft: THREE.Group;
  readonly foreLeft: THREE.Group;
  readonly armRight: THREE.Group;
  readonly foreRight: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
}

/** Builds the distillery's own jolly drunk pirate: pot belly, bandana and big red nose. */
function createDrunkPirateRig(): DrunkPirateRig {
  const root = new THREE.Group();
  root.rotation.order = "YXZ";

  const makeLeg = (side: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.065, 0.185, 0);
    root.add(leg);
    part(leg, P_PANTS_GEO, P_PANTS, 0, -0.045, 0);
    part(leg, P_BOOT_CUFF_GEO, LEATHER, 0, -0.086, 0);
    part(leg, P_BOOT_SHAFT_GEO, P_BOOT, 0, -0.125, 0);
    const foot = part(leg, P_BOOT_FOOT_GEO, P_BOOT, 0, -0.155, 0.035);
    foot.scale.set(1.05, 0.55, 1.25);
    return leg;
  };
  const legLeft = makeLeg(1);
  const legRight = makeLeg(-1);

  const pelvis = part(root, P_PELVIS_GEO, P_PANTS, 0, 0.178, 0);
  pelvis.scale.set(1.14, 0.64, 0.94);

  const torso = new THREE.Group();
  torso.position.y = 0.185;
  root.add(torso);

  // Continuous pear-shaped shirt body, with an open leather vest wrapped around it.
  const body = part(torso, P_BODY_GEO, P_SHIRT, 0, 0, 0.025);
  body.scale.set(1.04, 1, 1.12);
  const vest = part(torso, P_VEST_GEO, P_VEST, 0, 0, 0.026);
  vest.scale.set(1.02, 1, 1.13);
  part(torso, P_BUTTON_GEO, GOLD, 0, 0.118, 0.207);
  part(torso, P_BUTTON_GEO, GOLD, 0, 0.176, 0.193);
  const sash = part(torso, P_SASH_GEO, SCARLET, 0, 0.055, 0.035);
  sash.scale.set(1.0, 1, 1.1);
  part(torso, P_BUCKLE_GEO, GOLD, 0, 0.055, 0.199, 0.05, 0, 0.04);
  part(torso, P_SASH_KNOT_GEO, SCARLET, 0.15, 0.04, 0.07);
  const tailA = part(torso, P_SASH_TAIL_GEO, SCARLET, 0.17, -0.015, 0.085, 0, 0, -0.3);
  tailA.scale.set(1, 1.15, 0.5);
  const tailB = part(torso, P_SASH_TAIL_GEO, P_BANDANA_DARK, 0.13, -0.02, 0.095, 0, 0, 0.25);
  tailB.scale.set(0.85, 0.95, 0.5);

  // Neck, collar and a red neckerchief physically bridge the body and head.
  part(torso, P_NECK_GEO, P_SKIN, 0, 0.3, 0.01);
  part(torso, P_COLLAR_GEO, P_SHIRT, 0, 0.278, 0.015, Math.PI / 2, 0, 0);
  const scarf = part(torso, P_SASH_KNOT_GEO, SCARLET, 0, 0.27, 0.078);
  scarf.scale.set(1.35, 0.85, 0.6);

  const head = new THREE.Group();
  head.position.set(0, 0.33, 0);
  torso.add(head);
  const skull = part(head, P_HEAD_GEO, P_SKIN, 0, 0.095, 0);
  skull.scale.set(1.05, 1.0, 1.0);

  for (const side of [-1, 1]) {
    const ear = part(head, P_EAR_GEO, P_SKIN, side * 0.105, 0.095, 0);
    ear.scale.set(0.45, 1, 0.75);
    const cheek = part(head, P_CHEEK_GEO, P_CHEEK, side * 0.075, 0.062, 0.078);
    cheek.scale.set(1, 0.65, 0.55);
    const white = part(head, P_EYE_GEO, BONE, side * 0.045, 0.125, 0.093);
    white.scale.set(0.95, 0.65, 0.45);
    const pupil = part(head, P_EYE_GEO, P_DARK, side * 0.043, 0.125, 0.11);
    pupil.scale.set(0.45, 0.45, 0.3);
    part(
      head, P_BROW_GEO, P_HAIR, side * 0.048, side < 0 ? 0.165 : 0.155, 0.095,
      0, 0, side * 0.22
    );
    const stache = part(head, P_MUSTACHE_GEO, P_HAIR, side * 0.038, 0.06, 0.113, 0, 0, -side * 0.35);
    stache.scale.set(1.15, 0.45, 0.45);
    const curl = part(head, P_MUSTACHE_GEO, P_HAIR, side * 0.085, 0.048, 0.1, 0, 0, side * 0.7);
    curl.scale.set(0.8, 0.38, 0.4);
  }

  // Huge red nose and cheerful grin with a gold tooth.
  part(head, P_NOSE_GEO, P_NOSE, 0, 0.085, 0.115);
  const beard = part(head, P_BEARD_GEO, P_BEARD, 0, -0.01, 0.045);
  beard.scale.set(1.1, 0.7, 0.75);
  const mouth = part(head, P_MOUTH_GEO, P_DARK, 0, 0.032, 0.102);
  mouth.scale.set(1.35, 0.55, 0.35);
  part(head, P_TEETH_GEO, BONE, 0, 0.046, 0.123);
  part(head, P_TOOTH_GEO, GOLD, 0.018, 0.046, 0.128);

  // Red bandana cap, forehead band and fluttering knot tails instead of a tricorn.
  const cap = part(head, P_BANDANA_GEO, SCARLET, 0, 0.108, -0.006);
  cap.scale.set(1.05, 0.86, 1.03);
  part(head, P_BANDANA_RING_GEO, SCARLET, 0, 0.148, 0, Math.PI / 2, 0, 0);
  part(head, P_EARRING_GEO, GOLD, -0.115, 0.055, 0.005);
  const tails = new THREE.Group();
  tails.position.set(-0.065, 0.168, -0.085);
  head.add(tails);
  part(tails, P_SASH_KNOT_GEO, SCARLET, 0, 0, 0);
  const tail1 = part(tails, P_TAIL_GEO, SCARLET, -0.02, 0.015, -0.075, -1.95, 0, 0.2);
  tail1.scale.set(1, 1, 0.65);
  const tail2 = part(tails, P_TAIL_GEO, P_BANDANA_DARK, 0.03, -0.01, -0.065, -2.25, 0, -0.25);
  tail2.scale.set(0.85, 0.9, 0.65);

  const makeArm = (side: number): { upper: THREE.Group; fore: THREE.Group } => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.15, 0.225, 0);
    torso.add(upper);
    // Rounded puffed shoulder overlaps the chest so the arm reads as attached.
    const shoulder = part(upper, P_SHOULDER_GEO, P_SHIRT, 0, 0, 0);
    shoulder.scale.set(1.05, 0.95, 1.0);
    part(upper, P_UPPER_ARM_GEO, P_SHIRT, 0, -0.055, 0);
    part(upper, P_ARM_CUFF_GEO, P_SHIRT, 0, -0.112, 0);
    const fore = new THREE.Group();
    fore.position.y = -0.12;
    upper.add(fore);
    part(fore, P_FOREARM_GEO, P_SKIN, 0, -0.052, 0);
    const hand = part(fore, P_HAND_GEO, P_SKIN, 0, -0.11, 0);
    hand.scale.set(1, 0.95, 1);
    return { upper, fore };
  };
  const left = makeArm(1);
  const right = makeArm(-1);

  return {
    root, torso, head, tails,
    armLeft: left.upper, foreLeft: left.fore,
    armRight: right.upper, foreRight: right.fore,
    legLeft, legRight
  };
}

/**
 * The distillery: a large crooked stone-and-timber still house whose facade is
 * pierced by a giant tilted green-glass rum bottle in a copper portal. Copper
 * coils wrap the glass and a tall outlet pipe above the roof puffs pink-gold
 * bubbles and rings; a jolly pot-bellied drunk pirate in a red bandana sways
 * on the roomy balcony over the copper-framed door, swigging from a copper
 * dipper. Cane bundles and rum barrels in front show the input and output
 * buffers, clear of the south access lane.
 */
class DistilleryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly cane = new CanePile(INPUT_MAX);
  private readonly barrels: THREE.Group[] = [];
  private readonly steamGroup = new THREE.Group();
  private readonly bubbles: THREE.Mesh[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private readonly rumStreamGroup = new THREE.Group();
  private readonly tapDrops: THREE.Mesh[] = [];
  private readonly tapRipples: THREE.Mesh[] = [];
  private readonly ropeGroup = new THREE.Group();
  private readonly ropeSegments: THREE.Mesh[] = [];
  private readonly ropePoints: THREE.Vector3[] = [];
  private readonly ropeDir = new THREE.Vector3();
  private readonly ropeEnd = new THREE.Mesh(ROPE_END_GEO, ROPE);
  private readonly pirate = createDrunkPirateRig();
  private readonly bottleGroup = new THREE.Group();

  public constructor() {
    addCrookedDeck(this.root, 7, WOOD_DARK, WOOD, 1.9, 1.9, true);
    const gableMaterial = standardMaterial(0x6b4423, 0.84, 0.02, true, true);
    this.addHall(gableMaterial);
    this.addBottle();
    this.addPortal();
    this.addDoorAndBalcony();
    this.addRope();
    this.addPirate();
    this.addTapAndRum();
    this.addBuffers();
    this.addSteamPool();

    enableShadows(this.root);
    // Glass, steam, rum stream, rope, pirate and stock indicators stay out of shadows.
    disableShadows(this.bottleGroup);
    disableShadows(this.steamGroup);
    disableShadows(this.rumStreamGroup);
    disableShadows(this.ropeGroup);
    disableShadows(this.pirate.root);
    disableShadows(this.cane.root);
    for (const barrel of this.barrels) disableShadows(barrel);
  }

  private addHall(gableMaterial: THREE.Material): void {
    // Stone plinth and leaning timber upper storey.
    part(this.root, STONE_BASE_GEO, STONE_DARK, 0, DECK_Y + 0.18, -0.35, 0, 0.01, 0.012);
    part(
      this.root, WALL_BODY_GEO, WOOD_DARK,
      0, DECK_Y + 0.36 + 0.35, -0.35, -0.008, -0.012, 0.015
    );

    // Crooked vertical cladding planks across the front wall.
    for (let i = 0; i < 9; i++) {
      const x = -0.80 + i * 0.20;
      part(
        this.root, FRONT_PLANK_GEO,
        i % 3 === 0 ? WOOD_DARK : i % 3 === 1 ? WOOD : WOOD_PALE,
        x, DECK_Y + 0.36 + 0.33 + (i % 2) * 0.015, 0.182,
        -0.012, 0.015 * ((i % 3) - 1), ((i % 3) - 1) * 0.022
      );
    }

    // Corner posts, belt beam and eave fascia.
    part(this.root, CORNER_POST_GEO, WOOD_DARK, -0.85, DECK_Y + 0.53, 0.15, 0, 0.03, 0.035);
    part(this.root, CORNER_POST_GEO, WOOD_DARK, 0.84, DECK_Y + 0.52, 0.15, 0, -0.03, -0.04);
    part(this.root, EAVES_BEAM_GEO, WOOD_DARK, 0, 1.13, 0.15, 0, 0.01, 0.03);

    // Patchwork repairs on the side and back walls.
    part(this.root, WALL_PATCH_GEO, WOOD_PALE, 0.872, 0.86, -0.34, 0.04, 0, 0.08);
    part(this.root, WALL_PATCH_GEO, PLANK, -0.872, 0.74, -0.50, -0.05, 0, -0.10);
    part(
      this.root, new RoundedBoxGeometry(0.42, 0.40, 0.05, 2, 0.015), WOOD_PALE,
      0.18, 0.78, -0.875, 0.06, 0.12, 0.08
    );
    part(
      this.root, new RoundedBoxGeometry(0.30, 0.30, 0.05, 2, 0.015), WOOD,
      -0.46, 0.62, -0.875, -0.04, -0.08, -0.12
    );

    // Large sagging gable roof, turned so the gable faces the south door.
    const roof = makeGableRoof(1.08, 1.86, 0.58, 0.085, WOOD_DARK, gableMaterial, WOOD);
    roof.position.set(0, 1.13, -0.38);
    roof.rotation.set(0, Math.PI / 2, 0.035);
    this.root.add(roof);

    // Mismatched patches nailed over the roof slope.
    part(this.root, ROOF_PATCH_GEO, PLANK, 0.48, 1.45, -0.08, 0, 0.1, -0.558);
    part(this.root, ROOF_PATCH_GEO, WOOD_PALE, -0.55, 1.42, -0.66, 0, -0.14, 0.558);
    part(this.root, ROOF_PATCH_GEO, COPPER_DARK, 0.58, 1.50, -0.64, 0, 0.06, -0.558)
      .scale.set(0.55, 0.7, 0.6);

    // Crooked stone chimney with a copper cap at the rear right.
    part(this.root, CHIMNEY_GEO, STONE_DARK, 0.48, 1.62, -0.60, 0.05, 0, 0.08);
    part(this.root, CHIMNEY_CAP_GEO, COPPER_DARK, 0.505, 1.90, -0.61, 0.05, 0, 0.08);

    // Warm round gable window and its copper rim.
    part(this.root, GABLE_WINDOW_GEO, WINDOW_LIT, 0.52, 1.29, 0.205, Math.PI / 2, 0, 0);
    part(this.root, GABLE_WINDOW_RING_GEO, COPPER, 0.52, 1.29, 0.225);

    // Copper downspout running down the front right corner.
    addCurvedTube(
      this.root,
      [
        new THREE.Vector3(0.86, 1.16, 0.14),
        new THREE.Vector3(0.90, 0.92, 0.20),
        new THREE.Vector3(0.85, 0.62, 0.24),
        new THREE.Vector3(0.84, 0.30, 0.27)
      ],
      0.028, COPPER_DARK, 18, 6
    );
  }

  private addBottle(): void {
    const bottle = this.bottleGroup;
    bottle.position.copy(BOTTLE_CENTER);
    bottle.rotation.copy(BOTTLE_TILT);
    const glass = part(bottle, BOTTLE_GEO, GLASS_GREEN, 0, 0, 0);
    glass.renderOrder = 1;
    const lip = part(bottle, BOTTLE_LIP_GEO, GLASS_GREEN, 0, 1.37, 0, Math.PI / 2);
    lip.renderOrder = 1;
    const rum = part(bottle, RUM_GEO, RUM_AMBER, 0, 0, 0);
    rum.renderOrder = 0;
    this.root.add(bottle);

    // Crooked wooden/stone cradle under the protruding bottle base.
    part(this.root, CRADLE_SKID_GEO, WOOD_DARK, -0.47, DECK_Y + 0.035, 0.34, 0, 0.03, 0.06);
    part(this.root, CRADLE_SKID_GEO, WOOD, -0.05, DECK_Y + 0.03, 0.34, 0, -0.04, -0.08);
    part(this.root, CRADLE_BOARD_GEO, WOOD_PALE, -0.27, DECK_Y + 0.04, 0.57, 0, 0.04, 0.04);
    part(this.root, CRADLE_BOARD_GEO, WOOD_PALE, -0.27, DECK_Y + 0.04, 0.10, 0, -0.05, -0.03);
    part(this.root, CHOCK_GEO, STONE_DARK, -0.61, DECK_Y + 0.07, 0.34, 0, 0.05, 0.20);
    const rightChock = part(
      this.root, CHOCK_GEO, STONE, 0.10, DECK_Y + 0.01, 0.34, 0, -0.06, -0.17
    );
    rightChock.scale.set(0.65, 0.55, 0.85);

    // Copper belly and neck coils wrapped outside the glass, plus bridges.
    const bellyTurns = 3;
    const bellySamples = bellyTurns * 14;
    const bellyPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= bellySamples; i++) {
      const k = i / bellySamples;
      const y = 0.14 + k * 0.60;
      const angle = k * Math.PI * 2 * bellyTurns + 0.6;
      const radius = profileRadiusAt(BOTTLE_PROFILE, y) + 0.072;
      bellyPoints.push(onBottle(radius, y, angle));
    }
    addCurvedTube(this.root, bellyPoints, 0.036, COPPER, 68, 8);

    const neckTurns = 2;
    const neckSamples = neckTurns * 12;
    const neckPoints: THREE.Vector3[] = [];
    for (let i = 0; i <= neckSamples; i++) {
      const k = i / neckSamples;
      const y = 0.99 + k * 0.31;
      const angle = -k * Math.PI * 2 * neckTurns + 2.4;
      const radius = profileRadiusAt(BOTTLE_PROFILE, y) + 0.07;
      neckPoints.push(onBottle(radius, y, angle));
    }
    addCurvedTube(this.root, neckPoints, 0.027, COPPER_DARK, 44, 7);

    const lastBelly = bellyPoints[bellyPoints.length - 1];
    const firstNeck = neckPoints[0];
    addCurvedTube(
      this.root,
      [
        lastBelly.clone(),
        onBottle(profileRadiusAt(BOTTLE_PROFILE, 0.83) + 0.075, 0.83, 0.7),
        onBottle(profileRadiusAt(BOTTLE_PROFILE, 0.91) + 0.075, 0.91, 1.5),
        firstNeck.clone()
      ],
      0.03, COPPER, 16, 7
    );
    addCurvedTube(
      this.root,
      [
        onBottle(profileRadiusAt(BOTTLE_PROFILE, 0.64) + 0.075, 0.64, 3.6),
        onBottle(profileRadiusAt(BOTTLE_PROFILE, 0.85) + 0.075, 0.85, 3.9),
        onBottle(profileRadiusAt(BOTTLE_PROFILE, 1.03) + 0.07, 1.03, 4.4)
      ],
      0.026, COPPER_DARK, 16, 6
    );

    // Copper stopper in the bottle mouth and the tall curved outlet pipe above it.
    const capPosition = onBottle(0, 1.39, 0);
    part(
      this.root, BOTTLE_CAP_GEO, COPPER_DARK,
      capPosition.x, capPosition.y, capPosition.z,
      BOTTLE_TILT_X, 0, BOTTLE_TILT_Z
    );
    addCurvedTube(
      this.root,
      [
        onBottle(0.02, 1.38, 0),
        onBottle(0.13, 1.58, 0),
        new THREE.Vector3(0.04, 1.90, 0.25),
        new THREE.Vector3(0.20, 2.03, 0.20),
        new THREE.Vector3(0.33, 2.04, 0.17),
        new THREE.Vector3(0.37, 2.055, 0.155)
      ],
      0.046, COPPER, 36, 8
    );
    part(this.root, SPOUT_NOZZLE_GEO, COPPER_DARK, 0.375, 2.06, 0.155, 0, 0, -0.55);
    part(this.root, SPOUT_RIM_GEO, COPPER_DARK, 0.405, 2.115, 0.155, Math.PI / 2, 0, -0.55);
  }

  private addPortal(): void {
    // Big copper collar mounted on the facade around the bottle belly.
    part(this.root, PORTAL_RING_GEO, COPPER, PORTAL_X, PORTAL_Y, PORTAL_Z);
    part(this.root, PORTAL_INNER_GEO, COPPER_DARK, PORTAL_X, PORTAL_Y, PORTAL_Z + 0.035);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      part(
        this.root, PORTAL_BOLT_GEO, IRON,
        PORTAL_X + Math.cos(angle) * 0.44,
        PORTAL_Y + Math.sin(angle) * 0.44,
        PORTAL_Z + 0.045
      );
    }
    // Four wooden wedges bracing the collar against the facade.
    const wedges: readonly (readonly [number, number, number])[] = [
      [-0.44, 0, 0.0], [0.44, 0, 0.0], [0, 0.44, 0.0], [0, -0.44, 0.0]
    ];
    for (const [dx, dy, rz] of wedges) {
      part(
        this.root, PORTAL_WEDGE_GEO, WOOD_DARK,
        PORTAL_X + dx * 0.78, PORTAL_Y + dy * 0.78, PORTAL_Z - 0.03,
        0, 0.2, Math.atan2(dy, dx) + rz
      );
    }
  }

  private addDoorAndBalcony(): void {
    // Copper-framed doorway on the front right with porch and clear lane.
    part(this.root, DOOR_HOLE_GEO, TUNNEL_DARK, DOOR_X, DECK_Y + 0.21, DOOR_Z, 0, 0.02, 0);
    for (const side of [-1, 1]) {
      part(
        this.root, DOOR_POST_GEO, COPPER,
        DOOR_X + side * 0.145, DECK_Y + 0.225, DOOR_Z + 0.01, 0, 0.02, side * 0.02
      );
    }
    part(this.root, DOOR_LINTEL_GEO, COPPER_DARK, DOOR_X, DECK_Y + 0.47, DOOR_Z + 0.01, 0, 0.02, 0.02);
    part(this.root, DOOR_KNOCKER_GEO, IRON, DOOR_X - 0.07, DECK_Y + 0.22, DOOR_Z + 0.035);
    part(this.root, PORCH_BOARD_GEO, PLANK, DOOR_X, DECK_Y - 0.02, 0.33, 0, 0.02, -0.02);
    part(this.root, PORCH_STEP_GEO, PLANK_LIGHT, DOOR_X, 0.035, 0.45, 0, -0.02, 0.02);

    // Roomy crooked balcony over the door for the distiller, with braces and rail.
    part(this.root, BALCONY_GEO, WOOD_DARK, BALCONY_X, 0.72, BALCONY_Z, 0.02, 0, 0.02);
    addBeam(
      this.root, new THREE.Vector3(0.37, 0.57, 0.18), new THREE.Vector3(0.37, 0.715, 0.45),
      0.05, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.87, 0.57, 0.18), new THREE.Vector3(0.87, 0.715, 0.45),
      0.05, WOOD_DARK
    );
    for (const x of [0.34, 0.90]) {
      part(this.root, RAIL_POST_GEO, WOOD, x, 0.89, 0.49, 0, 0, (x - BALCONY_X) * 0.2);
    }
    part(this.root, RAIL_BAR_GEO, PLANK, BALCONY_X, 1.0, 0.49, 0, 0, 0.03);
    for (const x of [0.34, 0.90]) {
      const sideRail = part(
        this.root, RAIL_BAR_GEO, WOOD_DARK, x, 0.88, 0.33, 0, Math.PI / 2, 0
      );
      sideRail.scale.set(0.58, 1, 1);
    }
  }

  private addRope(): void {
    // Rope tied around the right end of the balcony rail with two visible wraps.
    const wrapA = part(this.root, ROPE_TIE_GEO, ROPE, 0.886, 1.0, 0.49, 0, Math.PI / 2, 0);
    wrapA.scale.set(1.15, 1.15, 1);
    const wrapB = part(this.root, ROPE_TIE_GEO, ROPE, 0.906, 1.0, 0.49, 0, Math.PI / 2, 0);
    wrapB.scale.set(1.15, 1.15, 1);
    part(this.root, ROPE_END_GEO, ROPE, ROPE_ANCHOR.x, ROPE_ANCHOR.y + 0.01, ROPE_ANCHOR.z)
      .scale.setScalar(1.15);

    this.root.add(this.ropeGroup);
    for (let i = 0; i <= ROPE_SEGMENTS; i++) {
      this.ropePoints.push(new THREE.Vector3());
    }
    for (let i = 0; i < ROPE_SEGMENTS; i++) {
      const segment = new THREE.Mesh(ROPE_UNIT_GEO, ROPE);
      this.ropeGroup.add(segment);
      this.ropeSegments.push(segment);
    }
    this.ropeGroup.add(this.ropeEnd);
    this.animateRope(0);
  }

  private animateRope(timeTicks: number): void {
    const windA = Math.sin(timeTicks * 0.07) * 0.55 + Math.sin(timeTicks * 0.13 + 1.7) * 0.22;
    const windB = Math.cos(timeTicks * 0.055 + 0.6) * 0.35 + Math.sin(timeTicks * 0.11) * 0.15;
    for (let i = 0; i <= ROPE_SEGMENTS; i++) {
      const u = i / ROPE_SEGMENTS;
      const bend = u * u;
      const flutter = Math.sin(timeTicks * 0.14 + u * 4.2) * 0.018 * u;
      this.ropePoints[i].set(
        ROPE_ANCHOR.x + windA * 0.14 * bend + flutter,
        ROPE_ANCHOR.y - ROPE_LENGTH * u,
        ROPE_ANCHOR.z + 0.04 * bend + windB * 0.1 * bend
          + Math.cos(timeTicks * 0.12 + u * 3.5) * 0.014 * u
      );
    }
    for (let i = 0; i < ROPE_SEGMENTS; i++) {
      const a = this.ropePoints[i];
      const b = this.ropePoints[i + 1];
      const segment = this.ropeSegments[i];
      this.ropeDir.copy(b).sub(a);
      const length = this.ropeDir.length();
      segment.position.copy(a).addScaledVector(this.ropeDir, 0.5);
      this.ropeDir.divideScalar(Math.max(length, 1e-4));
      segment.quaternion.setFromUnitVectors(ROPE_UP, this.ropeDir);
      const radius = i === 2 || i === 6 ? 0.022 : 0.016;
      segment.scale.set(radius, length, radius);
    }
    this.ropeEnd.position.copy(this.ropePoints[ROPE_SEGMENTS]);
    this.ropeEnd.scale.setScalar(1.05);
  }

  private addPirate(): void {
    const rig = this.pirate;
    rig.root.name = "distiller-pirate";
    rig.root.position.set(BALCONY_X, BALCONY_Y, BALCONY_Z);
    rig.root.rotation.y = PIRATE_YAW;
    rig.root.scale.setScalar(PIRATE_SCALE);
    this.root.add(rig.root);

    // Copper tasting dipper with a drop of rum, carried in the right hand.
    const dipper = new THREE.Group();
    dipper.position.set(0, -0.11, 0.015);
    part(dipper, DIPPER_HANDLE_GEO, COPPER, 0, -0.035, 0.02, 0.45, 0, 0);
    const bowl = part(dipper, DIPPER_BOWL_GEO, COPPER_DARK, 0, -0.09, 0.05);
    bowl.scale.set(0.9, 0.55, 0.9);
    const drop = part(dipper, P_RUM_GEO, RUM_AMBER, 0, -0.083, 0.05);
    drop.scale.set(0.85, 0.35, 0.85);
    rig.foreRight.add(dipper);
    this.animatePirate(0, false);
  }

  private addTapAndRum(): void {
    // Copper pipe emerging from the bottle belly into a chunky valve block.
    addCurvedTube(
      this.root,
      [
        TAP_SURFACE,
        onBottle(profileRadiusAt(BOTTLE_PROFILE, TAP_Y) + 0.045, TAP_Y, TAP_ANGLE),
        TAP_MID
      ],
      0.03, COPPER, 14, 8
    );
    part(this.root, TAP_VALVE_GEO, COPPER_DARK, TAP_MID.x, TAP_MID.y, TAP_MID.z, 0, 0.45, 0);
    part(this.root, TAP_STEM_GEO, COPPER, TAP_MID.x, TAP_MID.y + 0.07, TAP_MID.z);
    part(this.root, TAP_WHEEL_GEO, COPPER, TAP_MID.x, TAP_MID.y + 0.105, TAP_MID.z, Math.PI / 2, 0, 0);
    part(this.root, TAP_SPOKE_GEO, COPPER_DARK, TAP_MID.x, TAP_MID.y + 0.105, TAP_MID.z, 0, 0.35, 0.15);
    part(this.root, TAP_SPOKE_GEO, COPPER_DARK, TAP_MID.x, TAP_MID.y + 0.105, TAP_MID.z, 0, 0.35 + Math.PI / 2, 0.15);

    // Bent downspout.
    addCurvedTube(
      this.root,
      [
        TAP_MID,
        new THREE.Vector3(TAP_MID.x + 0.01, TAP_MID.y + 0.005, TAP_MID.z + 0.03),
        TAP_SPOUT
      ],
      0.026, COPPER_DARK, 10, 7
    );
    part(
      this.root, TAP_NOZZLE_RING_GEO, COPPER_DARK,
      TAP_SPOUT.x, TAP_SPOUT.y + 0.004, TAP_SPOUT.z, Math.PI / 2, 0, 0
    );

    // Open rum receiving barrel below the spout, with a dark bung hole and amber pool.
    const receiver = makeBarrel(false);
    receiver.position.set(DRIP_BARREL_X, DECK_Y, DRIP_BARREL_Z);
    receiver.scale.setScalar(DRIP_BARREL_SCALE);
    receiver.rotation.y = 0.4;
    this.root.add(receiver);
    part(
      this.root, TAP_HOLE_GEO, TUNNEL_DARK,
      DRIP_BARREL_X, DRIP_TOP_Y + 0.002, DRIP_BARREL_Z, 0, 0.4, 0
    );
    part(
      this.root, TAP_POOL_GEO, RUM_STREAM,
      DRIP_BARREL_X, DRIP_TOP_Y + 0.009, DRIP_BARREL_Z, 0, 0.4, 0
    );

    // Animated stream, drops and ripples, hidden when the still is idle.
    this.rumStreamGroup.visible = false;
    this.root.add(this.rumStreamGroup);
    addCurvedTube(
      this.rumStreamGroup, [STREAM_START, STREAM_MID, STREAM_END],
      0.016, RUM_STREAM, 12, 6
    );
    for (let i = 0; i < 4; i++) {
      const drop = new THREE.Mesh(TAP_DROP_GEO, RUM_STREAM);
      drop.visible = false;
      this.rumStreamGroup.add(drop);
      this.tapDrops.push(drop);
    }
    for (let i = 0; i < 2; i++) {
      const ripple = new THREE.Mesh(TAP_RIPPLE_GEO, RUM_STREAM);
      ripple.rotation.x = Math.PI / 2;
      ripple.position.set(DRIP_BARREL_X, DRIP_TOP_Y + 0.015, DRIP_BARREL_Z);
      ripple.visible = false;
      this.rumStreamGroup.add(ripple);
      this.tapRipples.push(ripple);
    }
  }

  private addBuffers(): void {
    // Input buffer: cane bundles in the front-left corner, outside the door lane.
    this.cane.root.position.set(-0.82, DECK_Y, 0.73);
    this.cane.root.scale.setScalar(0.48);
    this.root.add(this.cane.root);

    // Output buffer: rum barrels between the portal and the door lane.
    for (let i = 0; i < OUTPUT_MAX; i++) {
      const barrel = makeBarrel(true);
      barrel.scale.setScalar(0.4);
      const column = i % 2;
      const row = Math.floor(i / 2);
      barrel.position.set(0.23 + column * 0.15, DECK_Y, 0.44 + row * 0.16);
      barrel.rotation.y = ((i % 3) - 1) * 0.15;
      barrel.visible = false;
      this.root.add(barrel);
      this.barrels.push(barrel);
    }
  }

  private addSteamPool(): void {
    const bubbleMaterial = STEAM.clone();
    const ringMaterial = STEAM.clone();
    this.steamGroup.position.copy(SPOUT_TIP);
    this.steamGroup.visible = false;
    this.root.add(this.steamGroup);
    for (let i = 0; i < BUBBLES; i++) {
      const bubble = new THREE.Mesh(STEAM_BUBBLE_GEO, bubbleMaterial);
      bubble.visible = false;
      this.steamGroup.add(bubble);
      this.bubbles.push(bubble);
    }
    for (let i = 0; i < RINGS; i++) {
      const ring = new THREE.Mesh(STEAM_RING_GEO, ringMaterial);
      ring.visible = false;
      this.steamGroup.add(ring);
      this.rings.push(ring);
    }
  }

  private animatePirate(timeTicks: number, working: boolean): void {
    const rig = this.pirate;
    const sway = Math.sin(timeTicks * 0.11);
    const rock = Math.sin(timeTicks * 0.21);
    const swig = working ? Math.max(0, Math.sin(timeTicks * 0.09)) : 0;
    const swigEase = swig * swig * (3 - 2 * swig);

    // Whole-body drunken rock around the heels, with a happy hiccup bob.
    rig.root.position.y = BALCONY_Y + Math.abs(rock) * 0.003 + swigEase * 0.002;
    rig.root.rotation.set(
      swigEase * -0.05,
      PIRATE_YAW + sway * 0.12,
      sway * 0.1
    );

    rig.torso.position.y = 0.185 + Math.abs(rock) * 0.004;
    rig.torso.rotation.set(
      0.06 + swigEase * 0.12 + (working ? rock * 0.03 : 0),
      sway * 0.08,
      sway * 0.07 + swigEase * 0.05
    );

    // Whole torso squashes gently with each hiccup and sip.
    const jiggle = Math.abs(rock) * 0.012 + swigEase * 0.01;
    rig.torso.scale.set(1 + jiggle, 1 - jiggle * 0.7, 1 + jiggle * 0.8);

    rig.head.position.y = 0.33 + (working ? rock * 0.004 : 0);
    rig.head.rotation.set(
      -0.06 - swigEase * 0.38 + Math.sin(timeTicks * 0.06) * (working ? 0.04 : 0.02),
      Math.sin(timeTicks * 0.04) * 0.18 + swigEase * 0.08,
      -sway * 0.14 - swigEase * 0.08
    );
    rig.tails.rotation.set(
      0.05 + Math.abs(rock) * (working ? 0.22 : 0.12),
      sway * 0.18,
      sway * 0.28
    );

    rig.legLeft.rotation.set(0, 0, -0.1 - sway * 0.03);
    rig.legRight.rotation.set(0, 0, 0.1 - sway * 0.03);

    // Left hand pats the pot belly; right hand raises the dipper for a swig.
    rig.armLeft.rotation.set(-0.35 + rock * 0.08, 0, -0.55 + sway * 0.04);
    rig.foreLeft.rotation.x = -0.95 + Math.abs(rock) * 0.12;
    rig.armRight.rotation.set(
      0.25 - swigEase * 1.55 + (working ? rock * 0.04 : 0),
      0,
      -0.28 + swigEase * 0.62
    );
    rig.foreRight.rotation.x = -0.45 - swigEase * 1.25 + (working ? rock * 0.06 : 0);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    this.cane.setCount(inputs);
    const outputs = Math.round(building.getOutputFill() * OUTPUT_MAX);
    for (let i = 0; i < this.barrels.length; i++) {
      this.barrels[i].visible = i < outputs;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    this.steamGroup.visible = working;
    for (const bubble of this.bubbles) bubble.visible = working;
    for (const ring of this.rings) ring.visible = working;
    this.rumStreamGroup.visible = working;
    for (const drop of this.tapDrops) drop.visible = working;
    for (const ripple of this.tapRipples) ripple.visible = working;
    this.animatePirate(timeTicks, working);
    this.animateRope(timeTicks);
    if (!working) return;

    // Falling rum droplets and growing ripples in the receiving barrel.
    for (let i = 0; i < this.tapDrops.length; i++) {
      const drop = this.tapDrops[i];
      const t = (timeTicks * 0.11 + i / this.tapDrops.length) % 1;
      const a = 1 - t;
      const wobble = Math.sin(t * 6 + i * 2.3) * 0.004 * a;
      drop.position.set(
        a * a * STREAM_START.x + 2 * a * t * STREAM_MID.x + t * t * STREAM_END.x + wobble,
        a * a * STREAM_START.y + 2 * a * t * STREAM_MID.y + t * t * STREAM_END.y,
        a * a * STREAM_START.z + 2 * a * t * STREAM_MID.z + t * t * STREAM_END.z
      );
      const bulge = 0.8 + Math.sin(t * Math.PI) * 0.45;
      drop.scale.set(0.75 * bulge, 1.45 * bulge, 0.75 * bulge);
    }
    for (let i = 0; i < this.tapRipples.length; i++) {
      const ripple = this.tapRipples[i];
      const phase = (timeTicks * 0.075 + i / this.tapRipples.length) % 1;
      const visible = phase < 0.82;
      ripple.visible = visible;
      if (!visible) continue;
      ripple.scale.setScalar(0.45 + phase * 2.2);
    }

    for (let i = 0; i < this.bubbles.length; i++) {
      const bubble = this.bubbles[i];
      const t = (timeTicks * BUBBLE_SPEED + i / BUBBLES) % 1;
      bubble.position.set(
        Math.sin(t * Math.PI * 3 + i * 1.9) * 0.10 * t,
        t * BUBBLE_RISE,
        Math.cos(t * Math.PI * 2.4 + i * 1.4) * 0.07 * t
      );
      const fade = Math.min(1, (1 - t) / (1 - STEAM_FADE_START));
      bubble.scale.setScalar((0.35 + t * 0.95) * fade);
    }

    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i];
      const t = (timeTicks * RING_SPEED + i / RINGS) % 1;
      ring.position.set(
        Math.sin(t * Math.PI * 2.7 + i * 2.1) * 0.09 * t,
        t * RING_RISE,
        Math.cos(t * Math.PI * 2.2 + i * 1.6) * 0.06 * t
      );
      ring.rotation.set(
        Math.PI / 2 + Math.sin(t * 4 + i) * 0.35,
        timeTicks * 0.06 + i * 1.3,
        Math.cos(t * 3 + i) * 0.3
      );
      const fade = Math.min(1, (1 - t) / (1 - STEAM_FADE_START));
      ring.scale.setScalar((0.45 + t * 1.05) * fade);
    }
  }
}

export function createDistilleryModel(): BuildingModel {
  return new DistilleryModel();
}
