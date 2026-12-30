import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BallPile, CHARCOAL, CHARCOAL_LIGHT, GOLD, IRON, RUST, SLATE_DARK, SLATE_LIGHT,
  STONE, STONE_DARK, TUNNEL_DARK, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, addCurvedTube, addRope, disableShadows, enableShadows,
  makeBarrel, makeCrate, part, standardMaterial
} from "./BuildingParts";

const INPUT_MAX = getBuildingDef(BuildingType.PowderMill).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.PowderMill).outputBufferMax;
const DECK_Y = 0.09;

// Local model-only palette; shared BuildingParts materials stay immutable.
const POWDER_RED = standardMaterial(0xdc2626, 0.82, 0.04, false, true);
const POWDER_RED_DARK = standardMaterial(0xb91c1c, 0.86, 0.04, false, true);
// The sagging awning is a thin double-sided red tarp/board roof.
const CANOPY_RED = standardMaterial(0xef4444, 0.86, 0.02, true, true);
const CANOPY_RED_DARK = standardMaterial(0xdc2626, 0.88, 0.02, true, true);
const CANOPY_RED_LIGHT = standardMaterial(0xf87171, 0.84, 0.02, true, true);
const FUSE_CORD = standardMaterial(0x292524, 0.95, 0.02, false, true);

// Shed shell and doorway.
const SHACK_X = -0.18;
const SHACK_Z = -0.47;
const SHACK_HALF_W = 0.42;
const SHACK_HALF_D = 0.30;
const SHACK_FRONT_Z = SHACK_Z + SHACK_HALF_D + 0.02;
const DOOR_X = -0.16;
const DOOR_WIDTH = 0.24;
const DOOR_HEIGHT = 0.53;
const ROOF_SLOPE = 0.125;
const ROOF_Y = 0.88;
const ROOF_Z = -0.46;

const SHACK_CORE_GEO = new RoundedBoxGeometry(0.74, 0.70, 0.54, 2, 0.035);
const FRONT_PLANK_GEO = new RoundedBoxGeometry(0.105, 1, 0.04, 2, 0.01);
const SIDE_PLANK_GEO = new RoundedBoxGeometry(0.04, 1, 0.105, 2, 0.01);
const ROOF_PLANK_GEO = new RoundedBoxGeometry(0.11, 0.04, 0.72, 2, 0.012);
const DOOR_DARK_GEO = new THREE.BoxGeometry(DOOR_WIDTH, DOOR_HEIGHT, 0.04);
const DOOR_POST_GEO = new RoundedBoxGeometry(0.065, 0.58, 0.065, 2, 0.018);
const DOOR_LINTEL_GEO = new RoundedBoxGeometry(0.36, 0.075, 0.08, 2, 0.02);
const DOOR_STEP_GEO = new RoundedBoxGeometry(0.32, 0.035, 0.16, 2, 0.012);
const WINDOW_GEO = new THREE.BoxGeometry(0.095, 0.11, 0.025);
const WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.12, 0.026, 0.04);
const WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.026, 0.145, 0.04);
const PATCH_WIDE_GEO = new RoundedBoxGeometry(0.19, 0.09, 0.028, 2, 0.01);
const PATCH_TALL_GEO = new RoundedBoxGeometry(0.085, 0.19, 0.028, 2, 0.01);
const PIPE_GEO = new THREE.CylinderGeometry(0.04, 0.048, 0.30, 8);
const PIPE_CAP_GEO = new THREE.CylinderGeometry(0.068, 0.05, 0.04, 8);
const PIPE_COLLAR_GEO = new THREE.TorusGeometry(0.052, 0.014, 5, 10);
PIPE_COLLAR_GEO.rotateX(Math.PI / 2);

// Bright red sagging awning stretched from the shed eave to two crooked poles.
const CANOPY_X0 = -0.40;
const CANOPY_X1 = 0.48;
const CANOPY_STRIPS = 7;
const CANOPY_Z = 0.06;
const CANOPY_DEPTH = 0.44;
const CANOPY_BASE_Y = 0.82;
const CANOPY_SAG = 0.07;
const CANOPY_SKEW = 0.06;
const CANOPY_PITCH = 0.26;
const CANOPY_BOARD_GEO = new RoundedBoxGeometry(1, 0.036, 1, 2, 0.012);
const CANOPY_PATCH_GEO = new RoundedBoxGeometry(0.17, 0.02, 0.19, 2, 0.008);
const CANOPY_FLAP_GEO = new RoundedBoxGeometry(0.095, 0.022, 0.13, 2, 0.008);

// Grinding wheel on a crooked timber frame at the left flank.
const WHEEL_X = -0.62;
const WHEEL_Y = 0.50;
const WHEEL_Z = 0.12;
const WHEEL_STONE_GEO = new THREE.CylinderGeometry(0.27, 0.27, 0.11, 18);
const WHEEL_RIM_GEO = new THREE.TorusGeometry(0.19, 0.02, 5, 18);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 10);
const WHEEL_SPOKE_GEO = new THREE.BoxGeometry(0.045, 0.48, 0.03);
const WHEEL_AXLE_GEO = new THREE.CylinderGeometry(0.025, 0.025, 0.30, 8);
const CRANK_ARM_GEO = new THREE.BoxGeometry(0.035, 0.18, 0.03);
CRANK_ARM_GEO.translate(0, 0.09, 0);
const CRANK_PEG_GEO = new THREE.CylinderGeometry(0.022, 0.022, 0.09, 8);
CRANK_PEG_GEO.rotateX(Math.PI / 2);
const TROUGH_GEO = new RoundedBoxGeometry(0.48, 0.08, 0.24, 2, 0.02);
const TROUGH_INNER_GEO = new THREE.BoxGeometry(0.40, 0.02, 0.16);

// Gunpowder kegs: red staves with gold hoops, varied sizes and leans.
interface KegSpec {
  readonly x: number;
  readonly z: number;
  readonly scale: number;
  readonly rx: number;
  readonly rz: number;
  readonly yaw: number;
  readonly fuse: boolean;
  readonly lying: boolean;
  readonly body: THREE.Material;
}

const KEGS: readonly KegSpec[] = [
  { x: 0.55, z: -0.47, scale: 2.05, rx: 0.03, rz: -0.045, yaw: 0.35, fuse: true, lying: false, body: POWDER_RED },
  { x: 0.80, z: -0.02, scale: 1.22, rx: 0.05, rz: -0.19, yaw: -0.6, fuse: true, lying: false, body: POWDER_RED },
  { x: 0.48, z: 0.24, scale: 0.92, rx: -0.04, rz: 0.22, yaw: 1.1, fuse: true, lying: false, body: POWDER_RED },
  { x: 0.82, z: 0.28, scale: 0.80, rx: 0.03, rz: -0.30, yaw: 0.2, fuse: false, lying: false, body: POWDER_RED_DARK },
  { x: -0.60, z: -0.62, scale: 0.90, rx: 0.0, rz: 0.0, yaw: 0.0, fuse: false, lying: true, body: POWDER_RED_DARK }
];

// Fuses and sparks.
const FUSE_CORD_RADIUS = 0.013;
const FUSE_TIP_GEO = new THREE.SphereGeometry(0.03, 8, 6);
const SPARK_GEO = new THREE.SphereGeometry(0.02, 6, 5);
const SPARKS = 7;
const WHEEL_SPEED = 0.24;
const FUSE_PULSE_SPEED = 5.5;
const FUSE_IDLE_GLOW = 0.32;
const FUSE_WORK_GLOW = 0.72;
const FUSE_PULSE_GLOW = 0.85;

/**
 * Powder mill: a lopsided plank shed with charred patches under a bright red
 * sagging awning, ringed by red gunpowder barrels with gold hoops. Key barrels
 * carry dark cords with glowing ember tips, a giant stone grinding wheel turns
 * on a crooked timber frame, and entrance crates and a cannonball pile show the
 * input and output buffers. The wheel and fuse sparks run only while working.
 */
class PowderMillModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly balls = new BallPile(OUTPUT_MAX);
  private readonly wheel = new THREE.Group();
  private readonly sparkGroup = new THREE.Group();
  private readonly sparks: THREE.Mesh[] = [];
  private readonly fuseTips: THREE.Mesh[] = [];
  private readonly fuseRigs: THREE.Group[] = [];
  private readonly fuseAnchors: number[] = [];
  private readonly fuseTipMaterial = standardMaterial(0xff4d2e, 0.5, 0.02, false, true);
  private readonly sparkMaterial = standardMaterial(0xffc56e, 0.4, 0.02, false, true);
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.fuseTipMaterial.emissive.setHex(0xef4444);
    this.fuseTipMaterial.emissiveIntensity = FUSE_IDLE_GLOW;
    this.sparkMaterial.emissive.setHex(0xff4a1f);
    this.sparkMaterial.emissiveIntensity = 2.2;

    addCrookedDeck(this.root, 6, WOOD_DARK, WOOD);
    this.addShack();
    this.addCanopy();
    this.addKegs();
    this.addGrindingWheel();
    this.addBuffers();
    this.addSparks();

    enableShadows(this.root);
    // Indicators and every animated part stay out of the cached shadow map.
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.balls.root);
    disableShadows(this.wheel);
    disableShadows(this.sparkGroup);
    for (const rig of this.fuseRigs) disableShadows(rig);
  }

  private addShack(): void {
    // Dark core closes gaps between uneven cladding boards.
    part(
      this.root, SHACK_CORE_GEO, TUNNEL_DARK,
      SHACK_X, DECK_Y + 0.35, SHACK_Z, -0.015, 0.035, 0.02
    );

    // Front wall split around the dark doorway, with leaning boards of mixed timber.
    const doorLeft = DOOR_X - DOOR_WIDTH * 0.5;
    const doorRight = DOOR_X + DOOR_WIDTH * 0.5;
    const frontLeftX0 = SHACK_X - SHACK_HALF_W;
    const frontRightX1 = SHACK_X + SHACK_HALF_W;
    for (let i = 0; i < 3; i++) {
      const width = (doorLeft - frontLeftX0) / 3;
      const height = 0.75 + ((i * 2) % 3) * 0.025;
      const material = i === 1 ? WOOD : i === 0 ? WOOD_PALE : WOOD_DARK;
      const plank = part(
        this.root, FRONT_PLANK_GEO, material,
        frontLeftX0 + width * (i + 0.5), DECK_Y + height * 0.5,
        SHACK_FRONT_Z + (i % 2) * 0.008,
        0.02 * ((i % 2) * 2 - 1), 0.015, ((i % 3) - 1) * 0.035
      );
      plank.scale.set(1, height, 1);
    }
    for (let i = 0; i < 3; i++) {
      const width = (frontRightX1 - doorRight) / 3;
      const height = 0.74 + ((i * 5) % 3) * 0.025;
      const material = i === 2 ? CHARCOAL_LIGHT : i === 0 ? WOOD : WOOD_PALE;
      const plank = part(
        this.root, FRONT_PLANK_GEO, material,
        doorRight + width * (i + 0.5), DECK_Y + height * 0.5,
        SHACK_FRONT_Z + ((i + 1) % 2) * 0.008,
        -0.018 * ((i % 2) * 2 - 1), -0.012, ((i % 3) - 1) * 0.03 + 0.015
      );
      plank.scale.set(1, height, 1);
    }
    // Header and a short transom board above the doorway.
    const header = part(
      this.root, FRONT_PLANK_GEO, WOOD_DARK,
      DOOR_X, DECK_Y + DOOR_HEIGHT + 0.05, SHACK_FRONT_Z - 0.004,
      0.02, 0.01, 0.02
    );
    header.scale.set(2.7, 0.11, 1.05);
    const transom = part(
      this.root, FRONT_PLANK_GEO, WOOD_PALE,
      DOOR_X + 0.006, DECK_Y + DOOR_HEIGHT + 0.145, SHACK_FRONT_Z - 0.002,
      -0.015, -0.012, -0.025
    );
    transom.scale.set(2.75, 0.10, 1.02);

    // Back wall seen from behind.
    for (let i = 0; i < 7; i++) {
      const x = SHACK_X - SHACK_HALF_W + 0.06 + i * 0.112;
      const height = 0.73 + ((i * 3) % 4) * 0.024;
      const material = i % 3 === 0 ? WOOD_DARK : i % 3 === 1 ? CHARCOAL_LIGHT : WOOD;
      const plank = part(
        this.root, FRONT_PLANK_GEO, material,
        x, DECK_Y + height * 0.5, SHACK_Z - SHACK_HALF_D - 0.017 - (i % 2) * 0.008,
        0.02 * ((i % 2) * 2 - 1), Math.PI + 0.02 * ((i % 3) - 1), ((i % 3) - 1) * 0.025
      );
      plank.scale.set(1, height, 1);
    }

    // Both side walls, splayed slightly outward.
    for (const side of [-1, 1]) {
      const wallX = SHACK_X + side * (SHACK_HALF_W + 0.015);
      for (let i = 0; i < 5; i++) {
        const z = SHACK_Z - SHACK_HALF_D + 0.055 + i * 0.11;
        const height = 0.72 + ((i * 5) % 4) * 0.025;
        const material = (i + (side < 0 ? 1 : 0)) % 3 === 0
          ? CHARCOAL_LIGHT : i % 2 === 0 ? WOOD_DARK : WOOD;
        const plank = part(
          this.root, SIDE_PLANK_GEO, material,
          wallX + side * (i % 2) * 0.01, DECK_Y + height * 0.5, z,
          0.025 * ((i % 2) * 2 - 1), 0, side * (0.035 + ((i % 3) - 1) * 0.02)
        );
        plank.scale.set(1, height, 1);
      }
    }

    // Crooked corner posts and kinked top plates.
    addBeam(this.root, new THREE.Vector3(-0.61, DECK_Y, -0.14), new THREE.Vector3(-0.66, DECK_Y + 0.78, -0.13), 0.06, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.24, DECK_Y, -0.14), new THREE.Vector3(0.28, DECK_Y + 0.76, -0.13), 0.06, CHARCOAL);
    addBeam(this.root, new THREE.Vector3(-0.61, DECK_Y, -0.80), new THREE.Vector3(-0.66, DECK_Y + 0.80, -0.82), 0.06, CHARCOAL);
    addBeam(this.root, new THREE.Vector3(0.24, DECK_Y, -0.80), new THREE.Vector3(0.28, DECK_Y + 0.78, -0.82), 0.06, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.66, DECK_Y + 0.77, -0.13), new THREE.Vector3(-0.17, DECK_Y + 0.74, -0.14), 0.055, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.18, DECK_Y + 0.75, -0.14), new THREE.Vector3(0.29, DECK_Y + 0.80, -0.13), 0.055, WOOD);
    addBeam(this.root, new THREE.Vector3(-0.66, DECK_Y + 0.80, -0.82), new THREE.Vector3(0.29, DECK_Y + 0.78, -0.82), 0.055, CHARCOAL);

    // Nailed-on patches: soot around the corners, a warm board and a window.
    part(this.root, PATCH_WIDE_GEO, CHARCOAL, -0.47, DECK_Y + 0.50, SHACK_FRONT_Z + 0.025, 0.04, 0.05, -0.12);
    part(this.root, PATCH_TALL_GEO, CHARCOAL_LIGHT, 0.12, DECK_Y + 0.24, SHACK_FRONT_Z + 0.025, -0.02, -0.04, 0.08);
    part(this.root, PATCH_WIDE_GEO, WOOD, 0.245, DECK_Y + 0.42, -0.48, 0.06, Math.PI / 2, 0);
    part(this.root, PATCH_WIDE_GEO, CHARCOAL, -0.61, DECK_Y + 0.30, -0.34, 0.02, -Math.PI / 2, 0.1);

    // Doorway: dark recess, warped plank frame and worn threshold.
    part(this.root, DOOR_DARK_GEO, TUNNEL_DARK, DOOR_X, DECK_Y + DOOR_HEIGHT * 0.5, SHACK_FRONT_Z - 0.012);
    const leftPost = part(
      this.root, DOOR_POST_GEO, WOOD_PALE,
      DOOR_X - DOOR_WIDTH * 0.5 - 0.035, DECK_Y + 0.29, SHACK_FRONT_Z + 0.02, 0, 0, 0.035
    );
    leftPost.scale.y = 1.05;
    const rightPost = part(
      this.root, DOOR_POST_GEO, WOOD,
      DOOR_X + DOOR_WIDTH * 0.5 + 0.035, DECK_Y + 0.28, SHACK_FRONT_Z + 0.02, 0, 0, -0.03
    );
    rightPost.scale.y = 1.0;
    part(this.root, DOOR_LINTEL_GEO, WOOD_DARK, DOOR_X, DECK_Y + DOOR_HEIGHT + 0.015, SHACK_FRONT_Z + 0.025, 0, 0.02, -0.04);
    part(this.root, DOOR_STEP_GEO, WOOD_PALE, DOOR_X, DECK_Y + 0.015, SHACK_FRONT_Z + 0.10, 0, -0.04, 0.02);

    // Small warm window left of the door, framed in dark charred wood.
    part(this.root, WINDOW_GEO, WINDOW_LIT, -0.455, DECK_Y + 0.39, SHACK_FRONT_Z + 0.022);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, -0.455, DECK_Y + 0.455, SHACK_FRONT_Z + 0.035, 0, 0, 0.04);
    part(this.root, WINDOW_FRAME_X_GEO, WOOD_DARK, -0.455, DECK_Y + 0.325, SHACK_FRONT_Z + 0.035, 0, 0, -0.03);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, -0.515, DECK_Y + 0.39, SHACK_FRONT_Z + 0.035, 0, 0, 0.03);
    part(this.root, WINDOW_FRAME_Z_GEO, WOOD_DARK, -0.395, DECK_Y + 0.39, SHACK_FRONT_Z + 0.035, 0, 0, -0.025);

    // Sagging dark plank roof with overhanging uneven boards.
    for (let i = 0; i < 7; i++) {
      const x = SHACK_X - SHACK_HALF_W + 0.03 + i * 0.115;
      const material = i % 3 === 0 ? WOOD_DARK : i % 3 === 1 ? WOOD : CHARCOAL_LIGHT;
      const board = part(
        this.root, ROOF_PLANK_GEO, material,
        x, ROOF_Y + ((i * 2) % 3 - 1) * 0.008, ROOF_Z + ((i % 3) - 1) * 0.012,
        ROOF_SLOPE + 0.02 * ((i % 2) * 2 - 1), 0.015 * ((i % 3) - 1), (i - 3) * 0.02
      );
      board.scale.z = 0.96 + (i % 3) * 0.035;
    }
    addBeam(
      this.root, new THREE.Vector3(-0.60, 0.865, ROOF_Z),
      new THREE.Vector3(0.24, 0.895, ROOF_Z + 0.02), 0.055, WOOD_DARK
    );
    part(this.root, PATCH_WIDE_GEO, CHARCOAL, -0.24, 0.925, -0.58, 0.1, 0.15, 0.04);

    // Crooked stovepipe poking out of the back roof.
    part(this.root, PIPE_GEO, CHARCOAL_LIGHT, -0.43, DECK_Y + 0.98, -0.64, -0.08, 0, 0.12);
    part(this.root, PIPE_CAP_GEO, RUST, -0.447, DECK_Y + 1.13, -0.643, -0.08, 0, 0.12);
    part(this.root, PIPE_COLLAR_GEO, IRON, -0.42, DECK_Y + 0.86, -0.64, Math.PI / 2, 0, 0.12);
  }

  private addCanopy(): void {
    // Strips follow a sagging curve across x, tilted forward and drooping right.
    const span = CANOPY_X1 - CANOPY_X0;
    const stripWidth = (span / CANOPY_STRIPS) * 1.14;
    for (let i = 0; i < CANOPY_STRIPS; i++) {
      const x = CANOPY_X0 + ((i + 0.5) / CANOPY_STRIPS) * span;
      const u = (x - CANOPY_X0) / span;
      const y = CANOPY_BASE_Y - Math.sin(u * Math.PI) * CANOPY_SAG - u * CANOPY_SKEW;
      const slope = -(Math.cos(u * Math.PI) * Math.PI * CANOPY_SAG) / span - CANOPY_SKEW / span;
      const material = i === 2 ? CANOPY_RED_DARK : i === 5 ? CANOPY_RED_LIGHT : CANOPY_RED;
      const board = part(
        this.root, CANOPY_BOARD_GEO, material,
        x, y + ((i % 2) * 2 - 1) * 0.006, CANOPY_Z + ((i % 3) - 1) * 0.008,
        CANOPY_PITCH + 0.025 * ((i % 2) * 2 - 1), 0.02 * ((i % 3) - 1), Math.atan(slope)
      );
      board.scale.set(stripWidth, 1, CANOPY_DEPTH + (i % 2) * 0.035);
    }
    // Sewn-on red patches and torn hanging flaps along the drooping front edge.
    part(
      this.root, CANOPY_PATCH_GEO, CANOPY_RED_LIGHT,
      -0.16, CANOPY_BASE_Y - 0.068, CANOPY_Z + 0.02, CANOPY_PITCH + 0.03, 0.08, -0.14
    );
    part(
      this.root, CANOPY_PATCH_GEO, CANOPY_RED_DARK,
      0.25, CANOPY_BASE_Y - 0.098, CANOPY_Z - 0.02, CANOPY_PITCH + 0.01, -0.06, 0.17
    );
    part(this.root, CANOPY_FLAP_GEO, CANOPY_RED, -0.20, 0.645, CANOPY_Z + 0.21, 0.55, 0.06, -0.08);
    part(this.root, CANOPY_FLAP_GEO, CANOPY_RED_DARK, 0.12, 0.62, CANOPY_Z + 0.22, 0.62, -0.08, 0.1);
    part(this.root, CANOPY_FLAP_GEO, CANOPY_RED, 0.31, 0.615, CANOPY_Z + 0.21, 0.58, 0.04, 0.14);

    // Crooked front poles, cross brace and rope lashings.
    addBeam(this.root, new THREE.Vector3(-0.35, DECK_Y, 0.20), new THREE.Vector3(-0.30, 0.75, 0.17), 0.055, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.43, DECK_Y, 0.22), new THREE.Vector3(0.38, 0.70, 0.19), 0.055, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.33, 0.56, 0.19), new THREE.Vector3(0.40, 0.50, 0.21), 0.04, WOOD_PALE);
    addRope(this.root, new THREE.Vector3(-0.355, DECK_Y, 0.20), new THREE.Vector3(-0.34, 0.30, 0.19), 0.016);
    addRope(this.root, new THREE.Vector3(-0.30, 0.75, 0.17), new THREE.Vector3(-0.20, 0.72, 0.27), 0.014);
    addRope(this.root, new THREE.Vector3(0.38, 0.70, 0.19), new THREE.Vector3(0.33, 0.69, 0.27), 0.014);
    addRope(this.root, new THREE.Vector3(0.38, 0.70, 0.19), new THREE.Vector3(0.44, DECK_Y, 0.22), 0.014);
  }

  private addKegs(): void {
    for (const spec of KEGS) {
      const keg = new THREE.Group();
      if (spec.lying) {
        // Resting on its side: barrel extends from x toward -x, lifted by its radius.
        keg.position.set(spec.x, DECK_Y + 0.155 * spec.scale, spec.z);
        keg.rotation.set(0.06, 0, Math.PI / 2 + 0.02);
      } else {
        const lift = Math.abs(Math.sin(spec.rx)) * 0.08 * spec.scale
          + Math.abs(Math.sin(spec.rz)) * 0.08 * spec.scale;
        keg.position.set(spec.x, DECK_Y + lift, spec.z);
        keg.rotation.set(spec.rx, spec.yaw, spec.rz);
      }
      keg.scale.setScalar(spec.scale);
      const barrel = makeBarrel(false, spec.body, GOLD);
      keg.add(barrel);
      if (spec.fuse) this.addFuse(keg, spec);
      this.root.add(keg);
    }
  }

  private addFuse(keg: THREE.Group, spec: KegSpec): void {
    const rig = new THREE.Group();
    rig.position.set(0.025, 0.355, 0.01);
    rig.rotation.y = spec.yaw * 0.5;
    keg.add(rig);
    addCurvedTube(
      rig,
      [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.022, 0.055, 0.008),
        new THREE.Vector3(0.05, 0.10, 0.014)
      ],
      FUSE_CORD_RADIUS, FUSE_CORD, 8, 5
    );
    const tip = part(rig, FUSE_TIP_GEO, this.fuseTipMaterial, 0.058, 0.112, 0.015);
    tip.scale.setScalar(1.05);
    this.fuseTips.push(tip);
    this.fuseRigs.push(rig);

    // Record the world-space fuse tip so sparks can orbit it without allocations.
    const anchor = new THREE.Vector3();
    tip.getWorldPosition(anchor);
    this.fuseAnchors.push(anchor.x, anchor.y, anchor.z);
  }

  private addGrindingWheel(): void {
    // Crooked timber trestle at the left flank.
    addBeam(this.root, new THREE.Vector3(-0.82, DECK_Y, 0.03), new THREE.Vector3(-0.77, DECK_Y + 0.62, 0.04), 0.065, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.42, DECK_Y, 0.03), new THREE.Vector3(-0.47, DECK_Y + 0.59, 0.04), 0.065, WOOD);
    addBeam(this.root, new THREE.Vector3(-0.80, DECK_Y + 0.635, 0.04), new THREE.Vector3(-0.44, DECK_Y + 0.605, 0.04), 0.075, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.78, DECK_Y + 0.16, 0.03), new THREE.Vector3(-0.49, DECK_Y + 0.58, 0.04), 0.04, WOOD_PALE);
    addBeam(this.root, new THREE.Vector3(-0.80, DECK_Y + 0.02, -0.12), new THREE.Vector3(-0.78, DECK_Y + 0.02, 0.20), 0.055, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.44, DECK_Y + 0.02, -0.12), new THREE.Vector3(-0.46, DECK_Y + 0.02, 0.20), 0.055, WOOD_DARK);
    part(this.root, TROUGH_GEO, WOOD_DARK, WHEEL_X, DECK_Y + 0.045, WHEEL_Z + 0.02);
    part(this.root, TROUGH_INNER_GEO, TUNNEL_DARK, WHEEL_X, DECK_Y + 0.08, WHEEL_Z + 0.02);
    part(this.root, WHEEL_AXLE_GEO, IRON, WHEEL_X, WHEEL_Y, WHEEL_Z - 0.06, Math.PI / 2, 0, 0);

    // Rotating wheel: stone disc, iron hub, crossed spokes and a crank peg.
    this.wheel.position.set(WHEEL_X, WHEEL_Y, WHEEL_Z);
    this.root.add(this.wheel);
    part(this.wheel, WHEEL_STONE_GEO, STONE_DARK, 0, 0, 0, Math.PI / 2, 0, 0);
    part(this.wheel, WHEEL_RIM_GEO, STONE, 0, 0, 0.058);
    part(this.wheel, WHEEL_RIM_GEO, STONE, 0, 0, -0.058);
    part(this.wheel, WHEEL_HUB_GEO, IRON, 0, 0, 0, Math.PI / 2, 0, 0);
    part(this.wheel, WHEEL_SPOKE_GEO, WOOD_PALE, 0, 0, 0.07, 0, 0, 0.18);
    part(this.wheel, WHEEL_SPOKE_GEO, WOOD_PALE, 0, 0, -0.07, 0, 0, -0.18);
    part(this.wheel, CRANK_ARM_GEO, IRON, 0, 0, 0.105, 0, 0, 0.35);
    part(this.wheel, CRANK_PEG_GEO, WOOD_PALE, -0.06, 0.17, 0.11, 0, 0, 0.35);
  }

  private addBuffers(): void {
    // Input crates at the front left: alternating granite and coal crates.
    const columns = Math.max(1, Math.min(2, INPUT_MAX));
    for (let i = 0; i < INPUT_MAX; i++) {
      const column = i % columns;
      const row = Math.floor(i / columns);
      const crate = column === 0
        ? makeCrate(SLATE_LIGHT, SLATE_DARK)
        : makeCrate(CHARCOAL_LIGHT, WOOD_DARK);
      crate.scale.setScalar(0.48);
      crate.position.set(-0.74 + column * 0.21, DECK_Y, 0.53 + row * 0.21);
      crate.rotation.y = column === 0 ? 0.08 : -0.06;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Output cannonballs on a tray at the front right.
    this.balls.root.position.set(0.56, DECK_Y, 0.58);
    this.balls.root.scale.setScalar(0.72);
    this.balls.root.rotation.y = -0.08;
    this.root.add(this.balls.root);
  }

  private addSparks(): void {
    this.root.add(this.sparkGroup);
    for (let i = 0; i < SPARKS; i++) {
      const spark = new THREE.Mesh(SPARK_GEO, this.sparkMaterial);
      spark.visible = false;
      this.sparkGroup.add(spark);
      this.sparks.push(spark);
    }
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    const outputs = Math.round(building.getOutputFill() * OUTPUT_MAX);
    this.balls.setCount(outputs);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * WHEEL_SPEED;
    this.wheel.rotation.z = -this.phase;

    // Fuses glow steadily at rest and pulse only while the batch runs.
    const pulse = working ? (Math.sin(this.phase * FUSE_PULSE_SPEED) + 1) * 0.5 : 0;
    this.fuseTipMaterial.emissiveIntensity = working
      ? FUSE_WORK_GLOW + pulse * FUSE_PULSE_GLOW
      : FUSE_IDLE_GLOW;
    for (let i = 0; i < this.fuseTips.length; i++) {
      const tipPulse = working
        ? (Math.sin(this.phase * FUSE_PULSE_SPEED + i * 1.7) + 1) * 0.5
        : 0;
      this.fuseTips[i].scale.setScalar(1.05 + tipPulse * 0.22);
    }

    const anchorCount = this.fuseAnchors.length / 3;
    this.sparkGroup.visible = working;
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      spark.visible = working;
      if (!working || anchorCount === 0) continue;
      const angle = this.phase * 8.2 + i * 1.7;
      const anchor = (i % anchorCount) * 3;
      const spread = 0.045 + (i % 3) * 0.02;
      spark.position.set(
        this.fuseAnchors[anchor] + Math.cos(angle) * spread,
        this.fuseAnchors[anchor + 1] + Math.abs(Math.sin(angle * 1.6)) * 0.085,
        this.fuseAnchors[anchor + 2] + Math.sin(angle) * spread
      );
      spark.scale.setScalar(0.45 + Math.abs(Math.sin(angle * 2.1)) * 0.65);
    }
  }
}

export function createPowderMillModel(): BuildingModel {
  return new PowderMillModel();
}
