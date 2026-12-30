import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { clamp01 } from "../../utils/workerMotion";
import { QUARRYMAN_LAYOUT, createQuarrymanGeometrySet } from "../units/QuarrymanModel";
import { BuildingModel } from "./BuildingModel";
import {
  CHARCOAL, CHARCOAL_LIGHT, COPPER, IRON, IRON_LIGHT, LEATHER, RUST, SLATE_DARK, SMOKE_DARK,
  TUNNEL_DARK, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck, addCurvedTube,
  disableShadows, enableShadows, makeCrate, part, standardMaterial
} from "./BuildingParts";
import { CoalPile } from "./ResourceProps";

const INPUT_MAX = getBuildingDef(BuildingType.CoalMine).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.CoalMine).outputBufferMax;
const DECK_Y = 0.095;
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

// Local model-only palette (shared BuildingParts materials stay immutable).
const DARK_LEATHER = standardMaterial(0x4a2a18, 0.92, 0.02);
const GAUGE_FACE = standardMaterial(0xe9dcc0, 0.82, 0.02);
// Shared miner rig geometry set, built once at module scope like the other parts.
const MINER = createQuarrymanGeometrySet();

// Rock chunks, tunnel mouth and charred timber frame (back left).
const ROCK_A_GEO = new RoundedBoxGeometry(0.46, 0.96, 0.58, 2, 0.10);
const ROCK_B_GEO = new RoundedBoxGeometry(0.44, 0.90, 0.48, 2, 0.10);
const ROCK_C_GEO = new RoundedBoxGeometry(0.26, 0.56, 0.34, 2, 0.07);
const ROCK_D_GEO = new RoundedBoxGeometry(0.24, 0.50, 0.34, 2, 0.07);
const ROCK_CAP_GEO = new RoundedBoxGeometry(0.54, 0.34, 0.46, 2, 0.09);
const ROCK_CHIP_GEO = new RoundedBoxGeometry(0.18, 0.20, 0.20, 2, 0.05);
const TUNNEL_HOLE_GEO = new THREE.BoxGeometry(0.40, 0.56, 0.12);
const TUNNEL_POST_GEO = new THREE.BoxGeometry(0.075, 0.62, 0.09);
const TUNNEL_LINTEL_GEO = new THREE.BoxGeometry(0.56, 0.085, 0.11);

// Rails run from the tunnel mouth to the front edge, slightly skewed right.
const RAIL_LENGTH = 1.04;
const RAIL_DX = 0.18;
const RAIL_DZ = 1.04;
const RAIL_YAW = Math.atan2(RAIL_DX, RAIL_DZ);
const RAIL_CENTER_X = -0.39;
const RAIL_CENTER_Z = 0.36;
const SLEEPER_GEO = new THREE.BoxGeometry(0.30, 0.026, 0.07);
const RAIL_GEO = new THREE.BoxGeometry(0.032, 0.03, RAIL_LENGTH);
const RAIL_JOINT_GEO = new THREE.BoxGeometry(0.045, 0.036, 0.07);

// Mine cart and its shuttling / unloading cycle along the rails.
const CART_DEEP_Z = -0.86;
const CART_OUT_Z = 0.12;
const CART_HIDE_Z = -0.60;
const CART_PUSH_OFFSET = 0.32;
const MINER_HIDE_Z = -0.44;
const WHEEL_RADIUS = 0.056;
const PICK_STAND_X = RAIL_CENTER_X + Math.sin(RAIL_YAW) * CART_OUT_Z
  + Math.cos(RAIL_YAW) * 0.27;
const PICK_STAND_Z = RAIL_CENTER_Z + Math.cos(RAIL_YAW) * CART_OUT_Z
  - Math.sin(RAIL_YAW) * 0.27;
const DROP_STAND_X = 0.37;
const DROP_STAND_Z = 0.58;
const PILE_X = 0.62;
const PILE_Z = 0.58;
const PICK_HEADING = Math.atan2(
  RAIL_CENTER_X + Math.sin(RAIL_YAW) * CART_OUT_Z - PICK_STAND_X,
  RAIL_CENTER_Z + Math.cos(RAIL_YAW) * CART_OUT_Z - PICK_STAND_Z
);
const DROP_HEADING = Math.atan2(PILE_X - DROP_STAND_X, PILE_Z - DROP_STAND_Z);
const MINER_SCALE = 0.82;
const MINER_PHASE_SPEED = 1.2;
const POSE_PUSH = 0;
const POSE_WALK_EMPTY = 1;
const POSE_WALK_CARRY = 2;
const POSE_PICK = 3;
const POSE_DEPOSIT = 4;

// Miner cycle timings, in 10 Hz simulation ticks (118 ticks = 11.8 s).
const EMERGE_TICKS = 18;
const APPROACH_TICKS = 8;
const CHUNK_CYCLE_TICKS = 22;
const PICK_TICKS = 4;
const CARRY_WALK_TICKS = 7;
const DROP_TICKS = 5;
const RETURN_WALK_TICKS = 6;
const PICK_REVEAL_TICKS = 1.6;
const DROP_RELEASE = 0.72;
const UNLOAD_TICKS = CHUNK_CYCLE_TICKS * 3;
const UNLOAD_END = EMERGE_TICKS + APPROACH_TICKS + UNLOAD_TICKS;
const TO_PUSH_TICKS = 8;
const RETURN_CART_TICKS = 18;
const MINER_CYCLE_TICKS = UNLOAD_END + TO_PUSH_TICKS + RETURN_CART_TICKS;
const CHUNK_COUNT = 3;

function railPointX(lx: number, lz: number): number {
  return RAIL_CENTER_X + Math.cos(RAIL_YAW) * lx + Math.sin(RAIL_YAW) * lz;
}

function railPointZ(lx: number, lz: number): number {
  return RAIL_CENTER_Z - Math.sin(RAIL_YAW) * lx + Math.cos(RAIL_YAW) * lz;
}

function smoothStep(t: number): number {
  const p = clamp01(t);
  return p * p * (3 - 2 * p);
}

const WHEEL_GEO = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.034, 10);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.021, 0.021, 0.046, 8);
const AXLE_GEO = new THREE.CylinderGeometry(0.015, 0.015, 0.30, 6);
const CART_FLOOR_GEO = new THREE.BoxGeometry(0.24, 0.03, 0.28);
const CART_SIDE_GEO = new THREE.BoxGeometry(0.03, 0.075, 0.28);
const CART_END_GEO = new THREE.BoxGeometry(0.25, 0.075, 0.03);
const CART_POST_GEO = new THREE.BoxGeometry(0.035, 0.17, 0.035);
const CART_STRAP_X_GEO = new THREE.BoxGeometry(0.27, 0.022, 0.032);
const CART_STRAP_Z_GEO = new THREE.BoxGeometry(0.032, 0.022, 0.30);
const COAL_CHUNK_GEO = new RoundedBoxGeometry(0.11, 0.075, 0.10, 2, 0.03);
const MINER_LAMP_GEO = new THREE.BoxGeometry(0.05, 0.045, 0.028);
const MINER_LAMP_BRACKET_GEO = new THREE.BoxGeometry(0.065, 0.055, 0.02);

// Charred plank shack, skewed roof and furnace mouth (back right).
const SHACK_X = 0.48;
const SHACK_Z = -0.50;
const FORGE_X = 0.33;
const SHACK_CORE_GEO = new RoundedBoxGeometry(0.62, 0.64, 0.62, 2, 0.04);
const SHACK_FRONT_PLANK_GEO = new THREE.BoxGeometry(0.105, 1, 0.036);
const SHACK_SIDE_PLANK_GEO = new THREE.BoxGeometry(0.036, 1, 0.105);
const SHACK_PATCH_WIDE_GEO = new THREE.BoxGeometry(0.26, 0.11, 0.03);
const SHACK_PATCH_TALL_GEO = new THREE.BoxGeometry(0.13, 0.26, 0.03);
const SHACK_ROOF_BOARD_GEO = new RoundedBoxGeometry(0.105, 0.038, 0.94, 2, 0.012);
const ROOF_BATTEN_GEO = new THREE.BoxGeometry(0.90, 0.03, 0.065);
const ROOF_PATCH_GEO = new THREE.BoxGeometry(0.34, 0.03, 0.28);
const FORGE_HOLE_GEO = new THREE.BoxGeometry(0.31, 0.43, 0.05);
const FORGE_GLOW_GEO = new THREE.BoxGeometry(0.21, 0.28, 0.03);
const FORGE_POST_GEO = new THREE.BoxGeometry(0.07, 0.50, 0.075);
const FORGE_LINTEL_GEO = new THREE.BoxGeometry(0.42, 0.075, 0.08);
const FORGE_BAR_GEO = new THREE.BoxGeometry(0.024, 0.32, 0.024);
const SACK_GEO = new THREE.SphereGeometry(0.095, 8, 6);
const SACK_NECK_GEO = new THREE.CylinderGeometry(0.03, 0.048, 0.06, 6);

// Giant leather bellows on the roof: fixed lower board and hinged upper board.
const BELLOWS_Y = 0.98;
const HINGE_Y = 0.105;
const HINGE_Z = -0.255;
const BELLOWS_CLOSED_ANGLE = 0.07;
const BELLOWS_OPEN_STROKE = 0.30;
const BELLOWS_BAG_MIN = 0.37;
const BELLOWS_BAG_MAX = 0.90;
const BELLOWS_SPEED = 0.26;
const BELLOWS_LOWER_GEO = new RoundedBoxGeometry(0.98, 0.07, 0.56, 2, 0.025);
const BELLOWS_TOP_GEO = new RoundedBoxGeometry(1.0, 0.065, 0.58, 2, 0.022);
const BELLOWS_TOP_PLANK_GEO = new THREE.BoxGeometry(0.94, 0.018, 0.075);
const BELLOWS_STRAP_GEO = new THREE.BoxGeometry(0.065, 0.085, 0.60);
const BELLOWS_BAG_GEO = new RoundedBoxGeometry(0.82, 0.042, 0.42, 2, 0.018);
const BELLOWS_RIB_GEO = new RoundedBoxGeometry(0.86, 0.02, 0.44, 2, 0.01);
const BELLOWS_FRAME_GEO = new THREE.BoxGeometry(0.05, 0.15, 0.44);
const BELLOWS_HINGE_GEO = new THREE.CylinderGeometry(0.036, 0.036, 0.66, 8);
const BELLOWS_KNUCKLE_GEO = new THREE.CylinderGeometry(0.052, 0.052, 0.06, 8);
const BELLOWS_HANDLE_POST_GEO = new THREE.CylinderGeometry(0.022, 0.028, 0.12, 6);
const BELLOWS_HANDLE_BAR_GEO = new THREE.CylinderGeometry(0.028, 0.028, 0.50, 6);
const BELLOWS_NOZZLE_GEO = new THREE.CylinderGeometry(0.045, 0.075, 0.24, 8);
const BELLOWS_NOZZLE_RIM_GEO = new THREE.TorusGeometry(0.05, 0.015, 5, 10);
const BELLOWS_NOZZLE_COLLAR_GEO = new THREE.TorusGeometry(0.078, 0.02, 5, 10);
const BELLOWS_CHOCK_GEO = new RoundedBoxGeometry(0.12, 0.08, 0.14, 1, 0.015);

// Self-driving bellows mechanism: toothed flywheel, meshed pinion, ratchet pawl,
// crank and pitman rod, flyball governor, pressure gauge, valve and oil can.
const MECH_WHEEL_X = 0.60;
const MECH_WHEEL_Y = 0.12;
const MECH_WHEEL_Z = 0.10;
const MECH_CRANK_RADIUS = 0.09;
const MECH_CRANK_PIN_X = -0.045;
const MECH_TEETH = 16;
const MECH_SMALL_TEETH = 8;
const MECH_SMALL_GEAR_X = MECH_WHEEL_X;
const MECH_SMALL_GEAR_Y = MECH_WHEEL_Y;
const MECH_SMALL_GEAR_Z = MECH_WHEEL_Z - 0.295;
const MECH_PAWL_X = MECH_WHEEL_X;
const MECH_PAWL_Y = 0.315;
const MECH_PAWL_Z = -0.03;
const MECH_PAWL_BASE = -0.59;
const MECH_GAUGE_X = 0.40;
const MECH_GAUGE_Y = 0.06;
const MECH_GAUGE_Z = 0.305;
const HANDLE_ANCHOR_X = 0.20;
const HANDLE_ANCHOR_Y = 0.155;
const HANDLE_ANCHOR_Z = 0.46;
const MECH_RIM_GEO = new THREE.TorusGeometry(0.16, 0.022, 6, 16);
const MECH_HUB_GEO = new THREE.CylinderGeometry(0.038, 0.038, 0.072, 8);
const MECH_SPOKE_GEO = new THREE.BoxGeometry(0.022, 0.145, 0.03);
const MECH_TOOTH_GEO = new THREE.BoxGeometry(0.04, 0.04, 0.034);
const MECH_CRANK_PIN_GEO = new THREE.CylinderGeometry(0.017, 0.017, 0.08, 6);
const MECH_CRANK_WEB_GEO = new RoundedBoxGeometry(0.04, 0.115, 0.055, 1, 0.012);
const MECH_COUNTERWEIGHT_GEO = new RoundedBoxGeometry(0.05, 0.085, 0.10, 1, 0.012);
const MECH_JOINT_GEO = new THREE.SphereGeometry(0.032, 7, 5);
const MECH_ROD_GEO = new THREE.CylinderGeometry(0.018, 0.022, 1, 6);
const MECH_SMALL_RIM_GEO = new THREE.TorusGeometry(0.06, 0.015, 6, 12);
const MECH_SMALL_HUB_GEO = new THREE.CylinderGeometry(0.024, 0.024, 0.06, 8);
const MECH_SMALL_SPOKE_GEO = new THREE.BoxGeometry(0.02, 0.058, 0.024);
const MECH_SMALL_TOOTH_GEO = new THREE.BoxGeometry(0.034, 0.026, 0.026);
const MECH_BOLT_GEO = new THREE.SphereGeometry(0.016, 6, 4);
const MECH_PAWL_GEO = new THREE.BoxGeometry(0.026, 0.05, 0.028);
const MECH_PAWL_TAIL_GEO = new THREE.BoxGeometry(0.03, 0.03, 0.036);
const MECH_PAWL_PIVOT_GEO = new THREE.CylinderGeometry(0.02, 0.02, 0.055, 6);
const MECH_SPRING_GEO = new THREE.TorusGeometry(0.018, 0.005, 4, 8);
const MECH_GOV_SPINDLE_GEO = new THREE.CylinderGeometry(0.013, 0.018, 0.12, 6);
const MECH_GOV_COLLAR_GEO = new THREE.CylinderGeometry(0.028, 0.028, 0.022, 8);
const MECH_GOV_BALL_GEO = new THREE.SphereGeometry(0.028, 7, 5);
const MECH_GAUGE_BODY_GEO = new THREE.CylinderGeometry(0.052, 0.052, 0.032, 12);
const MECH_GAUGE_BEZEL_GEO = new THREE.TorusGeometry(0.052, 0.013, 5, 12);
const MECH_GAUGE_FACE_GEO = new THREE.CylinderGeometry(0.045, 0.045, 0.012, 12);
const MECH_GAUGE_HUB_GEO = new THREE.SphereGeometry(0.009, 5, 4);
const MECH_NEEDLE_GEO = new THREE.BoxGeometry(0.009, 0.046, 0.008);
MECH_NEEDLE_GEO.translate(0, 0.018, 0);
const MECH_VALVE_STEM_GEO = new THREE.CylinderGeometry(0.014, 0.016, 0.06, 6);
const MECH_VALVE_WHEEL_GEO = new THREE.TorusGeometry(0.043, 0.011, 5, 10);
const MECH_VALVE_SPOKE_GEO = new THREE.BoxGeometry(0.082, 0.012, 0.014);
const MECH_OIL_BODY_GEO = new THREE.CylinderGeometry(0.032, 0.042, 0.08, 8);
const MECH_OIL_SPOUT_GEO = new THREE.ConeGeometry(0.014, 0.07, 5);
const MECH_OIL_HANDLE_GEO = new THREE.TorusGeometry(0.03, 0.007, 4, 8);

// Crooked chimney and pooled smoke rings.
const PIPE_BAND_GEO = new THREE.TorusGeometry(0.062, 0.016, 5, 10);
const PIPE_MOUTH_GEO = new THREE.TorusGeometry(0.066, 0.018, 6, 12);
const FLUE_COLLAR_GEO = new THREE.CylinderGeometry(0.085, 0.10, 0.10, 8);
const PIPE_BORE_GEO = new THREE.CylinderGeometry(0.048, 0.048, 0.012, 10);
const SMOKE_RING_GEO = new THREE.TorusGeometry(0.10, 0.024, 6, 12);
const SMOKE_COUNT = 6;
const SMOKE_RISE = 0.95;
const SMOKE_DRIFT = 0.12;
const SMOKE_SCALE_MIN = 0.5;
const SMOKE_SCALE_MAX = 2.15;
const SMOKE_BASE_OPACITY = 0.62;
const SMOKE_FADE_IN = 0.12;
const SMOKE_FADE_OUT = 0.45;
const EMBER_IDLE = 0.35;
const EMBER_BASE_WORK = 0.7;
const EMBER_PEAK = 1.35;

/**
 * Coal mine: a charred crooked plank shack beside a black rock tunnel with skewed
 * rails and a jittering mine cart, crowned by giant pulsing leather bellows, a
 * kinked smoking chimney and a pulsing orange forge mouth. Input crates and a coal
 * pile out front show the buffers.
 */
class CoalMineModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly coal = new CoalPile(OUTPUT_MAX);
  private readonly cart = new THREE.Group();
  private readonly cartWheels: THREE.Mesh[] = [];
  private readonly cartChunks: THREE.Mesh[] = [];
  private readonly bellows = new THREE.Group();
  private readonly bellowsTop = new THREE.Group();
  private readonly bellowsBag = new THREE.Group();
  private readonly mechanismWheel = new THREE.Group();
  private readonly mechanismSmallGear = new THREE.Group();
  private readonly mechanismPawl = new THREE.Group();
  private readonly mechanismGovernor = new THREE.Group();
  private readonly mechanismNeedle = new THREE.Mesh(MECH_NEEDLE_GEO, RUST);
  private readonly mechanismRod = new THREE.Mesh(MECH_ROD_GEO, WOOD);
  private readonly rodDir = new THREE.Vector3();
  private readonly miner = new THREE.Group();
  private readonly minerTorso = new THREE.Group();
  private readonly minerTorsoMesh = new THREE.Mesh(MINER.torso, MINER.material);
  private readonly minerHead = new THREE.Mesh(MINER.head, MINER.material);
  private readonly minerArmLeft = new THREE.Mesh(MINER.arm, MINER.material);
  private readonly minerArmRight = new THREE.Mesh(MINER.arm, MINER.material);
  private readonly minerLegLeft = new THREE.Mesh(MINER.leg, MINER.material);
  private readonly minerLegRight = new THREE.Mesh(MINER.leg, MINER.material);
  private readonly carriedChunk = new THREE.Mesh(COAL_CHUNK_GEO, CHARCOAL_LIGHT);
  private readonly smokeGroup = new THREE.Group();
  private readonly smokeRings: THREE.Mesh[] = [];
  private readonly smokeMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly emberMaterial = standardMaterial(0xf97316, 0.55);
  private readonly emberMesh: THREE.Mesh;
  private phase = 0;
  private minerTime = 0;
  private minerPhase = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.emberMaterial.emissive.setHex(0xea580c);
    this.emberMaterial.emissiveIntensity = EMBER_IDLE;
    addCrookedDeck(this.root, 5, WOOD_DARK, CHARCOAL_LIGHT);
    this.addRockAndTunnel();
    this.addRailsAndCart();
    this.emberMesh = this.addShack();
    this.addBellows();
    this.addChimneyAndSmoke();
    this.addMiner();
    this.addBuffers();

    enableShadows(this.root);
    // Indicators and every animated part stay out of the cached shadow map.
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.coal.root);
    disableShadows(this.cart);
    disableShadows(this.bellows);
    disableShadows(this.miner);
    disableShadows(this.smokeGroup);
    disableShadows(this.emberMesh);
  }

  private addRockAndTunnel(): void {
    // Solid black-rock outcrop built from several tilted slabs, never one clean box.
    part(this.root, ROCK_A_GEO, SLATE_DARK, -0.70, 0.58, -0.58, 0.05, 0.16, -0.07);
    part(this.root, ROCK_B_GEO, CHARCOAL, -0.46, 0.55, -0.66, -0.06, -0.12, 0.08);
    part(this.root, ROCK_C_GEO, CHARCOAL_LIGHT, -0.82, 0.36, -0.34, 0.04, 0.28, 0.10);
    part(this.root, ROCK_D_GEO, SLATE_DARK, -0.14, 0.36, -0.42, -0.04, -0.22, -0.12);
    part(this.root, ROCK_CAP_GEO, SLATE_DARK, -0.56, 0.99, -0.56, 0.08, 0.20, 0.12);
    part(this.root, ROCK_CHIP_GEO, CHARCOAL_LIGHT, -0.86, 0.19, -0.10, 0.12, 0.40, 0.10);
    part(this.root, ROCK_CHIP_GEO, CHARCOAL, -0.20, 0.16, -0.20, -0.10, 0.90, 0.20);

    // Black tunnel mouth with charred, leaning timber posts and lintel.
    part(this.root, TUNNEL_HOLE_GEO, TUNNEL_DARK, -0.48, 0.38, -0.14);
    part(this.root, TUNNEL_POST_GEO, CHARCOAL, -0.675, 0.40, -0.075, 0, 0, 0.06);
    part(this.root, TUNNEL_POST_GEO, WOOD_DARK, -0.285, 0.40, -0.075, 0, 0, -0.05);
    part(this.root, TUNNEL_LINTEL_GEO, CHARCOAL_LIGHT, -0.48, 0.71, -0.07, 0, 0.02, -0.045);
    addBeam(
      this.root, new THREE.Vector3(-0.74, 0.61, -0.09),
      new THREE.Vector3(-0.83, 0.80, -0.23), 0.05, WOOD_DARK
    );
  }

  private addRailsAndCart(): void {
    const rails = new THREE.Group();
    rails.position.set(RAIL_CENTER_X, DECK_Y, RAIL_CENTER_Z);
    rails.rotation.y = RAIL_YAW;
    this.root.add(rails);

    for (let i = 0; i < 8; i++) {
      part(
        rails, SLEEPER_GEO, WOOD_DARK, 0, 0.013, -0.46 + i * 0.13,
        0, 0.04 * ((i % 3) - 1), 0.02 * ((i % 2) * 2 - 1)
      );
    }
    for (const dx of [-0.095, 0.095]) {
      part(rails, RAIL_GEO, IRON, dx, 0.041, 0);
      part(rails, RAIL_JOINT_GEO, RUST, dx, 0.042, -0.16, 0, 0, 0.02);
      part(rails, RAIL_JOINT_GEO, RUST, dx, 0.042, 0.26, 0, 0, -0.02);
    }

    this.cart.position.set(0, 0, CART_DEEP_Z);
    this.cart.visible = false;
    rails.add(this.cart);
    for (const dx of [-0.135, 0.135]) {
      for (const dz of [-0.095, 0.095]) {
        this.cartWheels.push(
          part(this.cart, WHEEL_GEO, IRON, dx, 0.112, dz, 0, 0, Math.PI / 2)
        );
        this.cartWheels.push(
          part(this.cart, WHEEL_HUB_GEO, RUST, dx, 0.112, dz, 0, 0, Math.PI / 2)
        );
      }
    }
    for (const dz of [-0.095, 0.095]) {
      part(this.cart, AXLE_GEO, IRON_LIGHT, 0, 0.112, dz, 0, 0, Math.PI / 2);
    }

    // Plank floor and two rows of skewed, charred side boards.
    part(this.cart, CART_FLOOR_GEO, WOOD_DARK, 0, 0.168, 0, 0.02, 0.02, -0.02);
    for (const side of [-1, 1]) {
      part(
        this.cart, CART_SIDE_GEO, side < 0 ? CHARCOAL : CHARCOAL_LIGHT,
        side * 0.135, 0.205, 0, 0.02, 0, side * 0.03
      );
      part(
        this.cart, CART_SIDE_GEO, side < 0 ? CHARCOAL_LIGHT : CHARCOAL,
        side * 0.14, 0.285, 0, -0.02, 0, side * 0.04
      );
      part(this.cart, CART_END_GEO, CHARCOAL, 0, 0.205, side * 0.15, 0, 0, side * 0.02);
      part(this.cart, CART_END_GEO, CHARCOAL_LIGHT, 0, 0.285, side * 0.155, 0, 0, side * 0.025);
      part(this.cart, CART_STRAP_X_GEO, side < 0 ? RUST : IRON, 0, 0.33, side * 0.155);
      for (const postSide of [-1, 1]) {
        part(
          this.cart, CART_POST_GEO, WOOD_DARK,
          postSide * 0.135, 0.25, side * 0.145, 0, 0, postSide * 0.04
        );
      }
    }
    for (const side of [-1, 1]) {
      part(this.cart, CART_STRAP_Z_GEO, side < 0 ? IRON : RUST, side * 0.15, 0.33, 0);
    }
    const coalLow = part(
      this.cart, COAL_CHUNK_GEO, CHARCOAL_LIGHT, -0.06, 0.265, 0.02, 0.1, 0.4, -0.1
    );
    coalLow.scale.set(1, 1, 1);
    const coalMid = part(
      this.cart, COAL_CHUNK_GEO, CHARCOAL, 0.055, 0.275, -0.03, -0.1, -0.5, 0.15
    );
    coalMid.scale.set(1, 1, 1);
    const coalTop = part(
      this.cart, COAL_CHUNK_GEO, CHARCOAL_LIGHT, 0.01, 0.34, 0.03, 0.15, 0.9, 0.1
    );
    coalTop.scale.set(1.15, 1.1, 1.15);
    this.cartChunks.push(coalLow, coalMid, coalTop);
  }

  private addShack(): THREE.Mesh {
    // Dark core closes the gaps between crooked cladding boards.
    part(this.root, SHACK_CORE_GEO, TUNNEL_DARK, SHACK_X, DECK_Y + 0.32, SHACK_Z, -0.02, 0.04, 0.03);

    // Front wall: individual leaning boards of uneven height, split around the forge.
    for (let i = 0; i < 7; i++) {
      const x = 0.135 + i * 0.115;
      const height = 0.66 + ((i * 3) % 4) * 0.025;
      const material = i % 3 === 0 ? CHARCOAL_LIGHT : i % 3 === 1 ? CHARCOAL : WOOD_DARK;
      const plank = part(
        this.root, SHACK_FRONT_PLANK_GEO, material,
        x, DECK_Y + height * 0.5, -0.125 + (i % 2) * 0.012,
        0.035 + ((i % 3) - 1) * 0.012, 0, ((i % 3) - 1) * 0.03 + (i - 3) * 0.006
      );
      plank.scale.y = height;
    }

    // Back wall boards.
    for (let i = 0; i < 6; i++) {
      const x = 0.17 + i * 0.125;
      const height = 0.64 + ((i * 5) % 4) * 0.025;
      const material = i % 2 === 0 ? CHARCOAL : WOOD_DARK;
      const plank = part(
        this.root, SHACK_FRONT_PLANK_GEO, material,
        x, DECK_Y + height * 0.5, -0.865 - (i % 2) * 0.01,
        -0.025, 0, ((i - 2.5) * 0.01) + ((i % 2) * 2 - 1) * 0.02
      );
      plank.scale.y = height;
    }

    // Side walls, splayed outward like a trapezoid with uneven tops.
    for (const side of [-1, 1]) {
      const wallX = side < 0 ? 0.105 : 0.86;
      for (let i = 0; i < 6; i++) {
        const z = -0.82 + i * 0.12;
        const height = 0.64 + ((i * 5) % 4) * 0.03;
        const material = (i + (side < 0 ? 1 : 0)) % 3 === 0
          ? WOOD_DARK : (i % 2 === 0 ? CHARCOAL_LIGHT : CHARCOAL);
        const plank = part(
          this.root, SHACK_SIDE_PLANK_GEO, material,
          wallX + side * (i % 2) * 0.008, DECK_Y + height * 0.5, z,
          ((i % 2) * 2 - 1) * 0.025, 0,
          side * (0.04 + ((i % 3) - 1) * 0.025)
        );
        plank.scale.y = height;
      }
    }

    // Splayed corner posts and skewed top plates.
    addBeam(
      this.root, new THREE.Vector3(0.12, DECK_Y, -0.13),
      new THREE.Vector3(0.085, DECK_Y + 0.72, -0.08), 0.062, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.84, DECK_Y, -0.13),
      new THREE.Vector3(0.875, DECK_Y + 0.75, -0.075), 0.062, CHARCOAL
    );
    addBeam(
      this.root, new THREE.Vector3(0.12, DECK_Y, -0.86),
      new THREE.Vector3(0.08, DECK_Y + 0.74, -0.90), 0.062, CHARCOAL
    );
    addBeam(
      this.root, new THREE.Vector3(0.84, DECK_Y, -0.86),
      new THREE.Vector3(0.875, DECK_Y + 0.70, -0.91), 0.062, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.09, DECK_Y + 0.70, -0.085),
      new THREE.Vector3(0.89, DECK_Y + 0.74, -0.07), 0.055, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.09, DECK_Y + 0.72, -0.895),
      new THREE.Vector3(0.88, DECK_Y + 0.68, -0.875), 0.055, CHARCOAL
    );

    // Nailed-on patches: one warm board stands out among the soot.
    part(this.root, SHACK_PATCH_WIDE_GEO, WOOD_DARK, 0.67, DECK_Y + 0.54, -0.078, 0.03, 0.10, -0.14);
    part(this.root, SHACK_PATCH_TALL_GEO, CHARCOAL_LIGHT, 0.17, DECK_Y + 0.22, -0.082, -0.02, -0.06, 0.10);
    part(this.root, SHACK_PATCH_WIDE_GEO, WOOD, 0.886, DECK_Y + 0.43, -0.48, 0.08, Math.PI / 2, 0);

    // Sagging, skewed roof assembled from overlapping boards with overhangs.
    for (let i = 0; i < 9; i++) {
      const x = 0.08 + i * 0.105;
      const sag = Math.sin(((i + 0.5) / 9) * Math.PI);
      const y = 0.895 - sag * 0.055 + (i - 4) * 0.006;
      const material = i % 3 === 0 ? WOOD_DARK : i % 3 === 1 ? CHARCOAL_LIGHT : CHARCOAL;
      const board = part(
        this.root, SHACK_ROOF_BOARD_GEO, material,
        x, y, -0.48 + ((i % 3) - 1) * 0.012,
        0.025 * ((i % 2) * 2 - 1), 0.03 * (((i * 2) % 3) - 1), (i - 4) * 0.025 + 0.02
      );
      board.scale.z = 0.94 + (i % 3) * 0.04;
    }
    part(this.root, ROOF_BATTEN_GEO, WOOD_DARK, 0.49, 0.875, -0.26, 0, 0.02, 0.02);
    part(this.root, ROOF_BATTEN_GEO, CHARCOAL, 0.50, 0.87, -0.70, 0, -0.02, -0.025);
    part(this.root, ROOF_PATCH_GEO, WOOD_DARK, 0.70, 0.855, -0.56, 0.05, -0.22, 0.12);

    // Furnace mouth with dark recess, glowing ember panel and iron grate.
    part(this.root, FORGE_HOLE_GEO, TUNNEL_DARK, FORGE_X, 0.33, -0.075, 0, 0.01, 0);
    const ember = part(this.root, FORGE_GLOW_GEO, this.emberMaterial, FORGE_X, 0.31, -0.048, 0, 0.01, 0.02);
    part(this.root, FORGE_POST_GEO, CHARCOAL, FORGE_X - 0.185, 0.33, -0.045, 0, 0, 0.05);
    part(this.root, FORGE_POST_GEO, WOOD_DARK, FORGE_X + 0.185, 0.33, -0.045, 0, 0, -0.04);
    part(this.root, FORGE_LINTEL_GEO, CHARCOAL_LIGHT, FORGE_X, 0.585, -0.04, 0, 0, -0.05);
    for (const dx of [-0.07, 0, 0.07]) {
      part(this.root, FORGE_BAR_GEO, IRON, FORGE_X + dx, 0.31, -0.022, 0, 0, dx * 0.4);
    }

    // Coal sacks and a small crate tucked against the shack front.
    const sackA = part(this.root, SACK_GEO, CHARCOAL, 0.78, DECK_Y + 0.105, 0.01, 0.10, 0.50, 0.08);
    sackA.scale.set(1.0, 1.12, 0.85);
    part(this.root, SACK_NECK_GEO, WOOD_DARK, 0.80, DECK_Y + 0.208, 0.02, 0.15, 0, 0.30);
    const sackB = part(this.root, SACK_GEO, CHARCOAL_LIGHT, 0.65, DECK_Y + 0.085, 0.04, -0.08, 1.10, 0.26);
    sackB.scale.set(0.85, 0.95, 0.75);
    part(this.root, SACK_NECK_GEO, CHARCOAL, 0.605, DECK_Y + 0.166, 0.05, 0, 0, 0.42);
    const sackCrate = makeCrate(CHARCOAL_LIGHT, WOOD_DARK);
    sackCrate.scale.setScalar(0.42);
    sackCrate.position.set(0.80, DECK_Y, 0.19);
    sackCrate.rotation.y = -0.16;
    this.root.add(sackCrate);
    return ember;
  }

  private addBellows(): void {
    this.bellows.position.set(0.30, BELLOWS_Y, -0.47);
    this.bellows.rotation.y = -0.08;
    this.root.add(this.bellows);

    // Wooden chocks wedged between the sagging roof and the heavy lower board.
    for (const x of [-0.22, 0.30]) {
      for (const z of [-0.17, 0.17]) {
        part(this.bellows, BELLOWS_CHOCK_GEO, CHARCOAL, x, -0.075, z, 0.05, 0.2, -0.04);
      }
    }

    // Massive fixed lower board with rusted and iron straps.
    part(this.bellows, BELLOWS_LOWER_GEO, WOOD_DARK, 0, 0, 0);
    part(this.bellows, BELLOWS_STRAP_GEO, RUST, -0.32, 0.01, 0);
    part(this.bellows, BELLOWS_STRAP_GEO, IRON, 0.32, 0.01, 0);

    // Iron hinge along the back edge of the boards.
    part(this.bellows, BELLOWS_HINGE_GEO, IRON, 0, 0.085, HINGE_Z, 0, 0, Math.PI / 2);
    for (const x of [-0.24, 0, 0.24]) {
      part(this.bellows, BELLOWS_KNUCKLE_GEO, RUST, x, 0.085, HINGE_Z, 0, 0, Math.PI / 2);
    }

    // Accordion leather bag, anchored at its base so scale.y inflates it upward.
    this.bellowsBag.position.set(0, 0.035, 0.015);
    this.bellowsBag.scale.y = BELLOWS_BAG_MAX;
    this.bellows.add(this.bellowsBag);
    part(this.bellowsBag, BELLOWS_BAG_GEO, LEATHER, 0, 0.018, 0);
    part(this.bellowsBag, BELLOWS_RIB_GEO, DARK_LEATHER, 0, 0.049, 0);
    part(this.bellowsBag, BELLOWS_BAG_GEO, LEATHER, 0, 0.078, 0).scale.set(0.97, 1, 0.95);
    part(this.bellowsBag, BELLOWS_RIB_GEO, DARK_LEATHER, 0, 0.108, 0).scale.set(0.98, 1, 0.96);
    part(this.bellowsBag, BELLOWS_BAG_GEO, LEATHER, 0, 0.132, 0).scale.set(0.93, 1, 0.9);
    part(this.bellowsBag, BELLOWS_FRAME_GEO, WOOD_DARK, -0.415, 0.075, 0);
    part(this.bellowsBag, BELLOWS_FRAME_GEO, WOOD_DARK, 0.415, 0.075, 0);

    // Hinged upper board with battens, straps and a big pale wooden handle.
    this.bellowsTop.position.set(0, HINGE_Y, HINGE_Z);
    this.bellowsTop.rotation.x = -(BELLOWS_CLOSED_ANGLE + BELLOWS_OPEN_STROKE);
    this.bellows.add(this.bellowsTop);
    part(this.bellowsTop, BELLOWS_TOP_GEO, WOOD_DARK, 0, 0, 0.275);
    part(this.bellowsTop, BELLOWS_TOP_PLANK_GEO, CHARCOAL_LIGHT, 0, 0.041, 0.14, 0, 0, 0.008);
    part(this.bellowsTop, BELLOWS_TOP_PLANK_GEO, CHARCOAL_LIGHT, 0, 0.041, 0.29, 0, 0, -0.006);
    part(this.bellowsTop, BELLOWS_STRAP_GEO, RUST, -0.30, 0.005, 0.275);
    part(this.bellowsTop, BELLOWS_STRAP_GEO, IRON, 0.30, 0.005, 0.275);
    for (const side of [-1, 1]) {
      part(
        this.bellowsTop, BELLOWS_HANDLE_POST_GEO, WOOD_DARK,
        side * 0.19, 0.095, 0.46, 0, 0, side * 0.05
      );
    }
    part(this.bellowsTop, BELLOWS_HANDLE_BAR_GEO, WOOD_PALE, 0, 0.155, 0.46, 0, 0, Math.PI / 2);
    part(this.bellowsTop, MECH_JOINT_GEO, IRON_LIGHT, HANDLE_ANCHOR_X, HANDLE_ANCHOR_Y, HANDLE_ANCHOR_Z);

    // Iron nozzle pointing forward and down toward the forge, with collar and rim.
    part(this.bellows, BELLOWS_NOZZLE_GEO, IRON, -0.12, 0.095, 0.34, Math.PI / 2 + 0.22, 0, 0);
    part(this.bellows, BELLOWS_NOZZLE_COLLAR_GEO, RUST, -0.12, 0.105, 0.25, 0.22, 0, 0);
    part(this.bellows, BELLOWS_NOZZLE_RIM_GEO, IRON_LIGHT, -0.12, 0.069, 0.457, 0.22, 0, 0);

    this.addBellowsMechanism();
  }

  private addBellowsMechanism(): void {
    // Tall timber A-frame bolted to the roof right of the bellows, holding the axle.
    addBeam(
      this.bellows, new THREE.Vector3(0.555, -0.13, -0.09),
      new THREE.Vector3(0.575, 0.32, -0.09), 0.06, WOOD_DARK
    );
    addBeam(
      this.bellows, new THREE.Vector3(0.49, -0.12, -0.10),
      new THREE.Vector3(0.56, 0.03, -0.09), 0.045, WOOD
    );
    addBeam(
      this.bellows, new THREE.Vector3(0.475, 0.0, -0.02),
      new THREE.Vector3(0.56, 0.09, -0.085), 0.045, WOOD_DARK
    );
    addBeam(
      this.bellows, new THREE.Vector3(0.575, MECH_WHEEL_Y, -0.085),
      new THREE.Vector3(MECH_WHEEL_X, MECH_WHEEL_Y, 0.06), 0.04, IRON
    );
    addBeam(
      this.bellows, new THREE.Vector3(0.575, MECH_WHEEL_Y, -0.12),
      new THREE.Vector3(MECH_SMALL_GEAR_X, MECH_SMALL_GEAR_Y, MECH_SMALL_GEAR_Z + 0.01),
      0.036, IRON
    );
    addBeam(
      this.bellows, new THREE.Vector3(0.575, MECH_PAWL_Y, -0.09),
      new THREE.Vector3(MECH_PAWL_X, MECH_PAWL_Y, MECH_PAWL_Z), 0.036, WOOD_DARK
    );
    part(this.bellows, MECH_BOLT_GEO, IRON_LIGHT, 0.577, MECH_PAWL_Y - 0.004, -0.085);
    part(this.bellows, MECH_BOLT_GEO, RUST, 0.568, 0.0, -0.088);
    part(this.bellows, MECH_BOLT_GEO, IRON_LIGHT, 0.552, MECH_PAWL_Y, -0.05);

    // Toothed flywheel with crank web, counterweight, hub bolts and riveted rim.
    this.mechanismWheel.position.set(MECH_WHEEL_X, MECH_WHEEL_Y, MECH_WHEEL_Z);
    this.bellows.add(this.mechanismWheel);
    part(this.mechanismWheel, MECH_RIM_GEO, IRON, 0, 0, 0, 0, Math.PI / 2, 0);
    part(this.mechanismWheel, MECH_HUB_GEO, RUST, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU;
      part(
        this.mechanismWheel, MECH_SPOKE_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
        0, Math.cos(angle) * 0.085, Math.sin(angle) * 0.085, angle, 0, 0
      );
    }
    for (let i = 0; i < MECH_TEETH; i++) {
      const angle = (i / MECH_TEETH) * TAU;
      part(
        this.mechanismWheel, MECH_TOOTH_GEO, RUST,
        0, Math.cos(angle) * 0.19, Math.sin(angle) * 0.19, angle, 0, 0
      );
    }
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU + Math.PI * 0.25;
      part(
        this.mechanismWheel, MECH_BOLT_GEO, IRON_LIGHT,
        MECH_CRANK_PIN_X, Math.cos(angle) * 0.024, Math.sin(angle) * 0.024
      );
    }
    part(this.mechanismWheel, MECH_CRANK_WEB_GEO, RUST, MECH_CRANK_PIN_X, 0.05, 0);
    part(this.mechanismWheel, MECH_COUNTERWEIGHT_GEO, IRON, -0.02, -0.102, 0);
    part(
      this.mechanismWheel, MECH_CRANK_PIN_GEO, IRON_LIGHT,
      MECH_CRANK_PIN_X, MECH_CRANK_RADIUS, 0, 0, 0, Math.PI / 2
    );
    part(this.mechanismWheel, MECH_JOINT_GEO, RUST, MECH_CRANK_PIN_X, MECH_CRANK_RADIUS, 0);
    part(this.mechanismWheel, MECH_BOLT_GEO, IRON_LIGHT, -0.045, -0.102, 0);

    // Smaller meshed pinion gear behind the flywheel, spinning the other way.
    this.mechanismSmallGear.position.set(
      MECH_SMALL_GEAR_X, MECH_SMALL_GEAR_Y, MECH_SMALL_GEAR_Z
    );
    this.bellows.add(this.mechanismSmallGear);
    part(this.mechanismSmallGear, MECH_SMALL_RIM_GEO, IRON, 0, 0, 0, 0, Math.PI / 2, 0);
    part(this.mechanismSmallGear, MECH_SMALL_HUB_GEO, RUST, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU + Math.PI * 0.25;
      part(
        this.mechanismSmallGear, MECH_SMALL_SPOKE_GEO, WOOD_DARK,
        0, Math.cos(angle) * 0.031, Math.sin(angle) * 0.031, angle, 0, 0
      );
    }
    for (let i = 0; i < MECH_SMALL_TEETH; i++) {
      const angle = (i / MECH_SMALL_TEETH) * TAU;
      part(
        this.mechanismSmallGear, MECH_SMALL_TOOTH_GEO, RUST,
        0, Math.cos(angle) * 0.086, Math.sin(angle) * 0.086, angle, 0, 0
      );
    }

    // Spring-loaded ratchet pawl clicking over the flywheel teeth.
    this.mechanismPawl.position.set(MECH_PAWL_X, MECH_PAWL_Y, MECH_PAWL_Z);
    this.mechanismPawl.rotation.x = MECH_PAWL_BASE;
    this.bellows.add(this.mechanismPawl);
    part(this.mechanismPawl, MECH_PAWL_GEO, IRON_LIGHT, 0, -0.025, 0);
    part(this.mechanismPawl, MECH_PAWL_TAIL_GEO, RUST, 0, 0.025, 0);
    part(
      this.bellows, MECH_PAWL_PIVOT_GEO, RUST,
      MECH_PAWL_X, MECH_PAWL_Y, MECH_PAWL_Z, 0, 0, Math.PI / 2
    );
    for (let i = 0; i < 3; i++) {
      part(
        this.bellows, MECH_SPRING_GEO, RUST,
        0.552, 0.258 + i * 0.014, -0.055, Math.PI / 2, 0, 0
      );
    }

    // Flyball governor on top of the frame post.
    this.mechanismGovernor.position.set(0.575, 0.32, -0.09);
    this.bellows.add(this.mechanismGovernor);
    part(this.mechanismGovernor, MECH_GOV_SPINDLE_GEO, IRON_LIGHT, 0, 0.05, 0);
    part(this.mechanismGovernor, MECH_GOV_COLLAR_GEO, RUST, 0, 0.02, 0);
    const govCap = part(this.mechanismGovernor, MECH_JOINT_GEO, RUST, 0, 0.114, 0);
    govCap.scale.set(0.7, 0.55, 0.7);
    for (const side of [-1, 1]) {
      addBeam(
        this.mechanismGovernor, new THREE.Vector3(0, 0.105, 0),
        new THREE.Vector3(side * 0.072, 0.042, 0), 0.014, RUST
      );
      part(this.mechanismGovernor, MECH_GOV_BALL_GEO, IRON_LIGHT, side * 0.076, 0.038, 0);
    }

    // Pressure gauge bolted to the front edge of the lower bellows board.
    const gauge = new THREE.Group();
    gauge.position.set(MECH_GAUGE_X, MECH_GAUGE_Y, MECH_GAUGE_Z);
    this.bellows.add(gauge);
    part(gauge, MECH_GAUGE_BODY_GEO, IRON, 0, 0, -0.008, Math.PI / 2, 0, 0);
    part(gauge, MECH_GAUGE_FACE_GEO, GAUGE_FACE, 0, 0, 0.006, Math.PI / 2, 0, 0);
    part(gauge, MECH_GAUGE_BEZEL_GEO, RUST, 0, 0, 0.014);
    this.mechanismNeedle.position.set(0, 0, 0.022);
    this.mechanismNeedle.rotation.z = 0.55;
    gauge.add(this.mechanismNeedle);
    part(gauge, MECH_GAUGE_HUB_GEO, IRON, 0, 0, 0.026);
    addBeam(
      this.bellows, new THREE.Vector3(0.40, -0.015, 0.25),
      new THREE.Vector3(0.40, 0.005, 0.295), 0.032, WOOD_DARK
    );
    addCurvedTube(
      this.bellows,
      [
        new THREE.Vector3(0.40, 0.012, 0.30),
        new THREE.Vector3(0.29, 0.005, 0.305),
        new THREE.Vector3(0.05, 0.02, 0.30),
        new THREE.Vector3(-0.08, 0.12, 0.27)
      ],
      0.011, COPPER, 18, 5
    );

    // Brass valve wheel on the air nozzle plus a copper lubricator line and oil can.
    part(this.bellows, MECH_VALVE_STEM_GEO, IRON_LIGHT, -0.12, 0.19, 0.25);
    part(this.bellows, MECH_VALVE_WHEEL_GEO, RUST, -0.12, 0.222, 0.25, Math.PI / 2, 0, 0);
    part(this.bellows, MECH_VALVE_SPOKE_GEO, RUST, -0.12, 0.222, 0.25, 0, 0.4, 0);
    part(
      this.bellows, MECH_VALVE_SPOKE_GEO, RUST, -0.12, 0.222, 0.25,
      0, 0.4 + Math.PI / 2, 0
    );

    const oilCan = new THREE.Group();
    oilCan.position.set(0.50, -0.105, 0.18);
    oilCan.rotation.y = -0.35;
    oilCan.scale.setScalar(1.1);
    this.bellows.add(oilCan);
    part(oilCan, MECH_OIL_BODY_GEO, COPPER, 0, 0.04, 0);
    part(oilCan, MECH_OIL_SPOUT_GEO, COPPER, 0.025, 0.092, 0, 0, 0, -0.55);
    part(oilCan, MECH_OIL_HANDLE_GEO, RUST, -0.035, 0.08, 0, 0, Math.PI / 2, 0);
    addCurvedTube(
      this.bellows,
      [
        new THREE.Vector3(0.535, -0.025, 0.18),
        new THREE.Vector3(0.55, 0.035, 0.155),
        new THREE.Vector3(0.57, 0.085, 0.11),
        new THREE.Vector3(0.585, 0.115, 0.075)
      ],
      0.008, COPPER, 14, 5
    );

    this.bellows.add(this.mechanismRod);
  }

  private addChimneyAndSmoke(): void {
    part(this.root, FLUE_COLLAR_GEO, CHARCOAL_LIGHT, 0.82, 0.89, -0.80, 0.12, 0, -0.08);
    addCurvedTube(
      this.root,
      [
        new THREE.Vector3(0.82, 0.84, -0.80),
        new THREE.Vector3(0.87, 1.02, -0.86),
        new THREE.Vector3(0.77, 1.22, -0.80),
        new THREE.Vector3(0.87, 1.41, -0.84),
        new THREE.Vector3(0.83, 1.58, -0.81)
      ],
      0.052, CHARCOAL_LIGHT, 28, 7
    );
    part(this.root, PIPE_BAND_GEO, RUST, 0.845, 1.00, -0.845, Math.PI / 2 + 0.20, 0, -0.40);
    part(this.root, PIPE_BAND_GEO, IRON, 0.775, 1.21, -0.80, Math.PI / 2 - 0.25, 0, 0.50);
    part(this.root, PIPE_MOUTH_GEO, IRON, 0.832, 1.565, -0.812, Math.PI / 2 + 0.10, 0, -0.22);
    part(this.root, PIPE_BORE_GEO, TUNNEL_DARK, 0.832, 1.558, -0.812, 0.12, 0, -0.20);

    this.smokeGroup.position.set(0.832, 1.58, -0.812);
    this.root.add(this.smokeGroup);
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const material = SMOKE_DARK.clone();
      material.opacity = SMOKE_BASE_OPACITY;
      const ring = new THREE.Mesh(SMOKE_RING_GEO, material);
      ring.visible = false;
      this.smokeGroup.add(ring);
      this.smokeRings.push(ring);
      this.smokeMaterials.push(material);
    }
  }

  private addMiner(): void {
    const L = QUARRYMAN_LAYOUT;
    this.miner.scale.setScalar(MINER_SCALE);
    this.miner.rotation.order = "YXZ";
    this.miner.visible = false;
    this.root.add(this.miner);

    this.minerTorso.position.y = L.hipY;
    this.miner.add(this.minerTorso);
    this.minerTorso.add(this.minerTorsoMesh);

    this.minerHead.position.set(0, L.headY, 0.005);
    this.minerTorso.add(this.minerHead);
    part(this.minerHead, MINER_LAMP_BRACKET_GEO, IRON_LIGHT, 0, 0.176, 0.116, 0.2, 0, 0);
    part(this.minerHead, MINER_LAMP_GEO, this.emberMaterial, 0, 0.176, 0.136, 0.2, 0, 0);

    this.minerArmLeft.position.set(L.armX, L.armY, 0);
    this.minerArmLeft.rotation.z = 0.12;
    this.minerTorso.add(this.minerArmLeft);
    this.minerArmRight.position.set(-L.armX, L.armY, 0);
    this.minerArmRight.rotation.z = -0.12;
    this.minerTorso.add(this.minerArmRight);

    this.carriedChunk.position.set(0, 0.075, 0.205);
    this.carriedChunk.rotation.set(0.2, 0.4, 0.15);
    this.carriedChunk.scale.setScalar(0.82);
    this.carriedChunk.visible = false;
    this.minerTorso.add(this.carriedChunk);

    this.minerLegLeft.position.set(L.legX, L.hipY, 0);
    this.miner.add(this.minerLegLeft);
    this.minerLegRight.position.set(-L.legX, L.hipY, 0);
    this.miner.add(this.minerLegRight);
  }

  private addBuffers(): void {
    // Input crates: two columns by two rows in the front-left corner, clear of the rails.
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.55);
      const column = i % 2;
      const row = Math.floor(i / 2);
      crate.position.set(-0.80 + column * 0.195, DECK_Y, 0.55 + row * 0.195);
      crate.rotation.y = (i - 1.5) * 0.06;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Coal output pile in the front-right corner.
    this.coal.root.position.set(0.62, DECK_Y, 0.58);
    this.coal.root.scale.setScalar(0.62);
    this.root.add(this.coal.root);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    this.coal.setCount(building.getOutputFill() * OUTPUT_MAX);
  }

  private animateMechanism(working: boolean): void {
    // The crank is phased so its pin drops as the bellows board closes.
    const wheelAngle = working ? this.phase + Math.PI * 0.5 : 0;
    this.mechanismWheel.rotation.x = wheelAngle;
    this.mechanismSmallGear.rotation.x = -wheelAngle * 2 + 0.2;
    this.mechanismPawl.rotation.x = MECH_PAWL_BASE
      + Math.max(0, Math.sin(wheelAngle * MECH_TEETH)) * 0.16;
    this.mechanismGovernor.rotation.y = working ? this.phase * 1.5 : 0;
    this.mechanismNeedle.rotation.z = working
      ? 0.6 + Math.sin(this.phase) * 0.85 + Math.sin(this.phase * 2.3) * 0.12
      : 0.55;

    const pinX = MECH_WHEEL_X + MECH_CRANK_PIN_X;
    const pinY = MECH_WHEEL_Y + MECH_CRANK_RADIUS * Math.cos(wheelAngle);
    const pinZ = MECH_WHEEL_Z + MECH_CRANK_RADIUS * Math.sin(wheelAngle);

    const topAngle = this.bellowsTop.rotation.x;
    const cosT = Math.cos(topAngle);
    const sinT = Math.sin(topAngle);
    const anchorX = HANDLE_ANCHOR_X;
    const anchorY = HINGE_Y + HANDLE_ANCHOR_Y * cosT - HANDLE_ANCHOR_Z * sinT;
    const anchorZ = HINGE_Z + HANDLE_ANCHOR_Y * sinT + HANDLE_ANCHOR_Z * cosT;

    this.rodDir.set(anchorX - pinX, anchorY - pinY, anchorZ - pinZ);
    const length = this.rodDir.length();
    this.mechanismRod.position.set(
      (pinX + anchorX) * 0.5,
      (pinY + anchorY) * 0.5,
      (pinZ + anchorZ) * 0.5
    );
    this.rodDir.divideScalar(Math.max(length, 1e-4));
    this.mechanismRod.quaternion.setFromUnitVectors(UP, this.rodDir);
    this.mechanismRod.scale.set(1, length, 1);
  }

  private animateMiner(elapsed: number, working: boolean): void {
    if (!working) {
      this.minerTime = 0;
      this.minerPhase = 0;
      this.miner.visible = false;
      this.cart.visible = false;
      this.cart.position.set(0, 0, CART_DEEP_Z);
      this.cart.rotation.set(0, 0, 0);
      this.carriedChunk.visible = false;
      for (let i = 0; i < this.cartWheels.length; i++) {
        this.cartWheels[i].rotation.set(0, 0, Math.PI / 2);
      }
      for (let i = 0; i < this.cartChunks.length; i++) this.cartChunks[i].visible = true;
      return;
    }

    this.minerTime += elapsed;
    this.minerPhase += elapsed * MINER_PHASE_SPEED;
    const t = this.minerTime % MINER_CYCLE_TICKS;

    let cartZ = CART_OUT_Z;
    let cartMoving = false;
    let minerX = PICK_STAND_X;
    let minerZ = PICK_STAND_Z;
    let heading = PICK_HEADING;
    let minerVisible = true;
    let pose = POSE_WALK_EMPTY;
    let poseParam = 0;
    let carriedVisible = false;

    if (t < EMERGE_TICKS) {
      cartZ = CART_DEEP_Z + (CART_OUT_Z - CART_DEEP_Z) * smoothStep(t / EMERGE_TICKS);
      cartMoving = true;
      const railZ = cartZ - CART_PUSH_OFFSET;
      minerX = railPointX(0, railZ);
      minerZ = railPointZ(0, railZ);
      heading = RAIL_YAW;
      minerVisible = railZ > MINER_HIDE_Z;
      pose = POSE_PUSH;
    } else if (t < EMERGE_TICKS + APPROACH_TICKS) {
      const p = smoothStep((t - EMERGE_TICKS) / APPROACH_TICKS);
      const startX = railPointX(0, CART_OUT_Z - CART_PUSH_OFFSET);
      const startZ = railPointZ(0, CART_OUT_Z - CART_PUSH_OFFSET);
      minerX = startX + (PICK_STAND_X - startX) * p;
      minerZ = startZ + (PICK_STAND_Z - startZ) * p;
      heading = Math.atan2(PICK_STAND_X - startX, PICK_STAND_Z - startZ);
      pose = POSE_WALK_EMPTY;
    } else if (t < UNLOAD_END) {
      const ut = t - EMERGE_TICKS - APPROACH_TICKS;
      const chunk = Math.min(CHUNK_COUNT - 1, Math.floor(ut / CHUNK_CYCLE_TICKS));
      const sub = ut - chunk * CHUNK_CYCLE_TICKS;
      if (sub < PICK_TICKS) {
        minerX = PICK_STAND_X;
        minerZ = PICK_STAND_Z;
        heading = PICK_HEADING;
        pose = POSE_PICK;
        poseParam = sub / PICK_TICKS;
        carriedVisible = sub >= PICK_REVEAL_TICKS;
      } else if (sub < PICK_TICKS + CARRY_WALK_TICKS) {
        const p = (sub - PICK_TICKS) / CARRY_WALK_TICKS;
        minerX = PICK_STAND_X + (DROP_STAND_X - PICK_STAND_X) * p;
        minerZ = PICK_STAND_Z + (DROP_STAND_Z - PICK_STAND_Z) * p;
        heading = Math.atan2(DROP_STAND_X - PICK_STAND_X, DROP_STAND_Z - PICK_STAND_Z);
        pose = POSE_WALK_CARRY;
        carriedVisible = true;
      } else if (sub < PICK_TICKS + CARRY_WALK_TICKS + DROP_TICKS) {
        const p = (sub - PICK_TICKS - CARRY_WALK_TICKS) / DROP_TICKS;
        minerX = DROP_STAND_X;
        minerZ = DROP_STAND_Z;
        heading = DROP_HEADING;
        pose = POSE_DEPOSIT;
        poseParam = p;
        carriedVisible = p < DROP_RELEASE;
      } else {
        const p = (sub - PICK_TICKS - CARRY_WALK_TICKS - DROP_TICKS) / RETURN_WALK_TICKS;
        minerX = DROP_STAND_X + (PICK_STAND_X - DROP_STAND_X) * p;
        minerZ = DROP_STAND_Z + (PICK_STAND_Z - DROP_STAND_Z) * p;
        heading = Math.atan2(PICK_STAND_X - DROP_STAND_X, PICK_STAND_Z - DROP_STAND_Z);
        pose = POSE_WALK_EMPTY;
      }
    } else if (t < UNLOAD_END + TO_PUSH_TICKS) {
      const p = smoothStep((t - UNLOAD_END) / TO_PUSH_TICKS);
      const endX = railPointX(0, CART_OUT_Z + CART_PUSH_OFFSET);
      const endZ = railPointZ(0, CART_OUT_Z + CART_PUSH_OFFSET);
      minerX = PICK_STAND_X + (endX - PICK_STAND_X) * p;
      minerZ = PICK_STAND_Z + (endZ - PICK_STAND_Z) * p;
      heading = Math.atan2(endX - PICK_STAND_X, endZ - PICK_STAND_Z);
      pose = POSE_WALK_EMPTY;
    } else {
      const rt = t - UNLOAD_END - TO_PUSH_TICKS;
      cartZ = CART_OUT_Z + (CART_DEEP_Z - CART_OUT_Z) * smoothStep(rt / RETURN_CART_TICKS);
      cartMoving = true;
      const railZ = cartZ + CART_PUSH_OFFSET;
      minerX = railPointX(0, railZ);
      minerZ = railPointZ(0, railZ);
      heading = RAIL_YAW + Math.PI;
      minerVisible = railZ > MINER_HIDE_Z;
      pose = POSE_PUSH;
    }

    this.cart.visible = cartZ > CART_HIDE_Z;
    this.cart.position.set(0, 0, cartZ);
    this.cart.rotation.set(
      0,
      cartMoving ? Math.sin(t * 2.4) * 0.008 : 0,
      cartMoving ? Math.sin(t * 3.1) * 0.014 : 0
    );
    const spin = cartZ / WHEEL_RADIUS;
    for (let i = 0; i < this.cartWheels.length; i++) {
      this.cartWheels[i].rotation.set(spin, 0, Math.PI / 2);
    }
    for (let i = 0; i < this.cartChunks.length; i++) {
      const pickTime = EMERGE_TICKS + APPROACH_TICKS + i * CHUNK_CYCLE_TICKS + PICK_REVEAL_TICKS;
      this.cartChunks[i].visible = t < pickTime;
    }

    this.miner.visible = minerVisible;
    this.miner.position.set(minerX, DECK_Y + 0.004, minerZ);
    this.miner.rotation.set(0, heading, 0);

    this.resetMinerPose();
    this.carriedChunk.position.set(0, 0.075, 0.205);
    if (pose === POSE_PICK) {
      this.poseMinerPick(poseParam, carriedVisible);
    } else if (pose === POSE_DEPOSIT) {
      this.poseMinerDeposit(poseParam);
    } else {
      this.poseMinerWalk(pose);
    }
    this.carriedChunk.visible = carriedVisible;
  }

  private resetMinerPose(): void {
    const L = QUARRYMAN_LAYOUT;
    this.minerTorso.position.set(0, L.hipY, 0);
    this.minerTorso.rotation.set(0, 0, 0);
    this.minerTorso.scale.set(1, 1, 1);
    this.minerHead.rotation.set(0, 0, 0);
    this.minerArmLeft.rotation.set(0, 0, 0.12);
    this.minerArmRight.rotation.set(0, 0, -0.12);
    this.minerLegLeft.rotation.set(0, 0, 0);
    this.minerLegRight.rotation.set(0, 0, 0);
  }

  private poseMinerWalk(pose: number): void {
    const L = QUARRYMAN_LAYOUT;
    const s = Math.sin(this.minerPhase);
    if (pose === POSE_PUSH) {
      this.minerLegLeft.rotation.x = s * 0.5;
      this.minerLegRight.rotation.x = -s * 0.5;
      this.minerTorso.position.y = L.hipY + Math.abs(s) * 0.012;
      this.minerTorso.rotation.x = 0.26;
      this.minerTorso.rotation.z = s * 0.07;
      this.minerHead.rotation.x = -0.08;
      this.minerArmLeft.rotation.set(-1.2, 0, 0.24);
      this.minerArmRight.rotation.set(-1.2, 0, -0.24);
      return;
    }
    const carrying = pose === POSE_WALK_CARRY;
    this.minerLegLeft.rotation.x = s * (carrying ? 0.45 : 0.55);
    this.minerLegRight.rotation.x = -s * (carrying ? 0.45 : 0.55);
    this.minerTorso.position.y = L.hipY + Math.abs(s) * 0.013;
    this.minerTorso.rotation.x = carrying ? 0.12 : 0.05;
    this.minerTorso.rotation.z = s * (carrying ? 0.06 : 0.08);
    this.minerHead.rotation.z = -s * 0.035;
    if (carrying) {
      this.minerArmLeft.rotation.set(-1.0, 0, 0.4);
      this.minerArmRight.rotation.set(-1.0, 0, -0.4);
      this.carriedChunk.position.set(0, 0.08 + Math.abs(s) * 0.006, 0.205);
    } else {
      this.minerArmLeft.rotation.set(s * 0.45, 0, 0.14);
      this.minerArmRight.rotation.set(-s * 0.45, 0, -0.14);
    }
  }

  private poseMinerPick(progress: number, holding: boolean): void {
    const L = QUARRYMAN_LAYOUT;
    const reach = Math.sin(clamp01(progress / 0.8) * Math.PI * 0.5);
    this.minerTorso.position.y = L.hipY - reach * 0.012;
    this.minerTorso.rotation.x = 0.12 + reach * 0.34;
    this.minerHead.rotation.x = 0.16;
    this.minerLegLeft.rotation.x = -0.12;
    this.minerLegRight.rotation.x = 0.16;
    this.minerArmLeft.rotation.set(-0.85 - reach * 0.4, 0, 0.32);
    this.minerArmRight.rotation.set(-0.85 - reach * 0.4, 0, -0.32);
    if (holding) this.carriedChunk.position.set(0, 0.08, 0.235);
  }

  private poseMinerDeposit(progress: number): void {
    const L = QUARRYMAN_LAYOUT;
    const bend = Math.sin(clamp01(progress / 0.72) * Math.PI * 0.5);
    const release = clamp01((progress - 0.45) / 0.2);
    this.minerTorso.position.y = L.hipY - bend * 0.015;
    this.minerTorso.rotation.x = 0.12 + bend * 0.58 - release * 0.08;
    this.minerHead.rotation.x = 0.15 + bend * 0.2;
    this.minerLegLeft.rotation.x = -0.16;
    this.minerLegRight.rotation.x = 0.22;
    this.minerArmLeft.rotation.set(-0.75 - bend * 0.45, 0, 0.28);
    this.minerArmRight.rotation.set(-0.7 - bend * 0.45, 0, -0.25);
    this.carriedChunk.position.set(
      0.02,
      0.075 - bend * 0.07 - release * 0.12,
      0.205 + bend * 0.04 + release * 0.12
    );
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * BELLOWS_SPEED;

    // 0 = relaxed open bellows (idle), 1 = fully compressed stroke.
    const pulse = working ? (Math.sin(this.phase) + 1) * 0.5 : 0;
    const open = 1 - pulse;
    this.bellowsTop.rotation.x = -(BELLOWS_CLOSED_ANGLE + open * BELLOWS_OPEN_STROKE);
    this.bellowsBag.scale.y = BELLOWS_BAG_MIN + open * (BELLOWS_BAG_MAX - BELLOWS_BAG_MIN);
    this.emberMaterial.emissiveIntensity = working
      ? EMBER_BASE_WORK + pulse * EMBER_PEAK
      : EMBER_IDLE;

    this.animateMechanism(working);
    this.animateMiner(elapsed, working);

    // Smoke rings leave the mouth on each bellows compression peak.
    const emitPhase = (this.phase - Math.PI * 0.5) / TAU;
    for (let i = 0; i < SMOKE_COUNT; i++) {
      const ring = this.smokeRings[i];
      ring.visible = working;
      if (!working) continue;
      const t = (((emitPhase + i / SMOKE_COUNT) % 1) + 1) % 1;
      ring.position.set(
        Math.sin(t * TAU * 0.65 + i * 1.7) * SMOKE_DRIFT * t,
        t * SMOKE_RISE,
        Math.cos(t * TAU * 0.52 + i * 1.3) * SMOKE_DRIFT * 0.6 * t
      );
      ring.rotation.set(
        Math.PI / 2 + Math.sin(t * 4.2 + i) * 0.28,
        this.phase * 0.35 + i * 1.1,
        Math.cos(t * 3.4 + i * 0.8) * 0.22
      );
      ring.scale.setScalar(SMOKE_SCALE_MIN + t * (SMOKE_SCALE_MAX - SMOKE_SCALE_MIN));
      const fadeIn = Math.min(1, t / SMOKE_FADE_IN);
      const fadeOut = Math.min(1, (1 - t) / SMOKE_FADE_OUT);
      this.smokeMaterials[i].opacity = SMOKE_BASE_OPACITY * fadeIn * fadeOut;
    }
  }
}

export function createCoalMineModel(): BuildingModel {
  return new CoalMineModel();
}
