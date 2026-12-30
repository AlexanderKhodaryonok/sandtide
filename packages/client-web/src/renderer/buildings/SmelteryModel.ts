import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  CHARCOAL, CHARCOAL_LIGHT, IRON, IRON_LIGHT, RUST, SMOKE, STONE, STONE_DARK, STRAW_DARK,
  TUNNEL_DARK, UNIT_BOX_GEO, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addChain,
  addCrookedDeck, addCurvedTube, disableShadows, enableShadows, makeCrate, part, standardMaterial
} from "./BuildingParts";
import { IronPile } from "./ResourceProps";
import { createSmelterPirateRig, SMELTER_PIRATE_LAYOUT } from "./SmelterPirate";

const INPUT_MAX = getBuildingDef(BuildingType.Smeltery).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Smeltery).outputBufferMax;
const DECK_Y = 0.09;
const UP = new THREE.Vector3(0, 1, 0);

const FURNACE_X = -0.26;
const FURNACE_Z = -0.40;
const FIRE_X = -0.32;
const FIRE_Y = 0.40;
const BRICK_ROWS = 7;
const BRICK_ROW_Y = 0.27;
const BRICK_ROW_STEP = 0.10;

const PHASE_SPEED = 0.16;
const PULSE_SPEED = 2.7;
const SMOKE_SPEED = 0.30;
const SMOKE_PUFFS = 5;
const SMOKE_RISE = 0.95;
const SMOKE_DRIFT_X = 0.26;
const SMOKE_DRIFT_Z = 0.06;
const SMOKE_BASE_OPACITY = 0.62;
const MOLTEN_BASE_GLOW = 0.7;
const MOLTEN_PULSE = 0.85;
const EMBER_BASE_GLOW = 0.6;
const EMBER_PULSE = 0.8;

const LADLE_X = 0.52;
const LADLE_Z = -0.24;
const LADLE_PIVOT_Y = 1.25;
const LADLE_BODY_Y = -0.62;
const LADLE_TRUNNION_Y = LADLE_BODY_Y + 0.14;
const LADLE_REST_TILT = 0;
const LADLE_SPOUT_LOCAL_Y = 0.115;
const LADLE_SPOUT_LOCAL_Z = 0.295;
const LADLE_POUR_TILT = 0.68;
const POUR_CYCLE_SPEED = 0.16;
const GEAR_PITCH_RADIUS = 0.17;
const PINION_PITCH_RADIUS = 0.055;
const GEAR_RATIO = GEAR_PITCH_RADIUS / PINION_PITCH_RADIUS;
const GEAR_LOCAL_X = 0.27;
const PINION_LOCAL_Y = LADLE_TRUNNION_Y + GEAR_PITCH_RADIUS + PINION_PITCH_RADIUS;
const PINION_MESH_OFFSET = Math.PI / 6;
const HANDWHEEL_X = 0.04;
const MOULD_X = 0.54;
const MOULD_Z = 0.02;
const MOULD_POOL_Y = 0.16;

// Smelter's crooked cabin on the left and the pirate's route to the firebox.
const CABIN_X = -1.06;
const CABIN_Z = -0.36;
const CABIN_DOOR_X = -1.03;
const CABIN_DOOR_HINGE_X = -1.155;
const DOOR_OPEN_ANGLE = -1.3;
const CABIN_ROOF_Y = 0.89;
const CABIN_ROOF_TILT = 0.2;

const PIRATE_SCALE = 0.76;
const ROUTE_DOOR_X = CABIN_DOOR_X;
const ROUTE_DOOR_Z = 0.10;
const ROUTE_CORNER_X = -0.80;
const ROUTE_CORNER_Z = 0.20;
const ROUTE_WORK_X = -0.365;
const ROUTE_WORK_Z = 0.28;
const ROUTE_SEG1 = Math.hypot(ROUTE_CORNER_X - ROUTE_DOOR_X, ROUTE_CORNER_Z - ROUTE_DOOR_Z);
const ROUTE_SEG2 = Math.hypot(ROUTE_WORK_X - ROUTE_CORNER_X, ROUTE_WORK_Z - ROUTE_CORNER_Z);
const ROUTE_TOTAL = ROUTE_SEG1 + ROUTE_SEG2;
const ROUTE_SEG1_YAW = Math.atan2(ROUTE_CORNER_X - ROUTE_DOOR_X, ROUTE_CORNER_Z - ROUTE_DOOR_Z);
const ROUTE_SEG2_YAW = Math.atan2(ROUTE_WORK_X - ROUTE_CORNER_X, ROUTE_WORK_Z - ROUTE_CORNER_Z);
const DOOR_INSIDE_Z = -0.04;
const DOOR_OPEN_TICKS = 4;
const DOOR_CLOSE_TICKS = 4;
const PIRATE_ENTER_TICKS = 5;
const PIRATE_WALK_SPEED = 0.09;
const PIRATE_WALK_PHASE = 1.5;
const PIRATE_WORK_SPEED = 0.55;
const PIRATE_WORK_YAW = Math.PI - 0.28;
const SPARK_COUNT = 5;

enum SmelterPirateState {
  Inside,
  Opening,
  WalkingToFurnace,
  Working,
  WalkingHome,
  Entering,
  Closing
}

// Local furnace palette. Shared BuildingParts materials stay immutable.
const BRICK = standardMaterial(0xb45a3c, 0.9, 0.02, false, true);
const BRICK_WARM = standardMaterial(0xc4714c, 0.88, 0.02, false, true);
const BRICK_DARK = standardMaterial(0x86412c, 0.92, 0.02, false, true);
const BRICK_SOOT = standardMaterial(0x4a342d, 0.95, 0.03, false, true);
const MORTAR = standardMaterial(0x57483f, 0.95, 0.02, false, true);
const BRICK_MATERIALS = [BRICK, BRICK_WARM, BRICK_DARK, BRICK_SOOT, BRICK_WARM] as const;
const CHIMNEY_FLARE_MATERIAL = standardMaterial(0x4b3a32, 0.93, 0.04, true, true);

// Crooked stone furnace shell and readable brick courses.
const FURNACE_BASE_GEO = new RoundedBoxGeometry(1.12, 0.20, 0.90, 2, 0.04);
const FURNACE_CORE_GEO = new RoundedBoxGeometry(0.96, 0.84, 0.70, 3, 0.07);
const FURNACE_CAP_GEO = new RoundedBoxGeometry(0.90, 0.16, 0.74, 2, 0.05);
const FURNACE_HOOD_GEO = new RoundedBoxGeometry(0.70, 0.15, 0.58, 2, 0.045);
const FURNACE_SHOULDER_GEO = new RoundedBoxGeometry(0.24, 0.20, 0.28, 2, 0.05);
const BRICK_GEO = new RoundedBoxGeometry(0.158, 0.08, 0.07, 2, 0.014);
const QUOIN_GEO = new RoundedBoxGeometry(0.18, 0.135, 0.16, 2, 0.03);
const SOOT_PATCH_GEO = new RoundedBoxGeometry(0.38, 0.09, 0.04, 2, 0.014);
const SOOT_CAP_GEO = new RoundedBoxGeometry(0.32, 0.055, 0.22, 2, 0.016);

// Dark firebox: recess, soot-stained frame, bars and glowing embers.
const FIREBOX_RECESS_GEO = new RoundedBoxGeometry(0.38, 0.34, 0.08, 2, 0.03);
const FIRE_POST_GEO = new RoundedBoxGeometry(0.07, 0.42, 0.12, 2, 0.022);
const FIRE_LINTEL_GEO = new RoundedBoxGeometry(0.52, 0.11, 0.14, 2, 0.026);
const FIRE_SILL_GEO = new RoundedBoxGeometry(0.50, 0.08, 0.14, 2, 0.024);
const FIRE_BAR_GEO = new THREE.BoxGeometry(0.022, 0.28, 0.03);
const FIRE_GLOW_GEO = new RoundedBoxGeometry(0.26, 0.21, 0.035, 2, 0.014);
const EMBER_CHUNK_GEO = new RoundedBoxGeometry(0.07, 0.055, 0.045, 1, 0.015);
const RIVET_GEO = new THREE.SphereGeometry(0.018, 6, 4);

// Crooked chimney, flared mouth and smoke origin.
const CHIMNEY_RADIUS = 0.085;
const CHIMNEY_POINTS: readonly THREE.Vector3[] = [
  new THREE.Vector3(-0.08, 1.02, -0.56),
  new THREE.Vector3(-0.05, 1.13, -0.57),
  new THREE.Vector3(0.02, 1.33, -0.62),
  new THREE.Vector3(0.19, 1.53, -0.61),
  new THREE.Vector3(0.12, 1.76, -0.56),
  new THREE.Vector3(0.28, 1.94, -0.59),
  new THREE.Vector3(0.43, 2.02, -0.54)
];
const CHIMNEY_CURVE = new THREE.CatmullRomCurve3([...CHIMNEY_POINTS]);
const CHIMNEY_END = CHIMNEY_CURVE.getPoint(1);
const CHIMNEY_TANGENT = CHIMNEY_CURVE.getTangent(1).normalize();
const CHIMNEY_FLARE_CENTER = CHIMNEY_END.clone().addScaledVector(CHIMNEY_TANGENT, 0.06);
const SMOKE_ORIGIN = CHIMNEY_FLARE_CENTER.clone().addScaledVector(CHIMNEY_TANGENT, 0.15);
const CHIMNEY_COLLAR_GEO = new THREE.CylinderGeometry(0.13, 0.16, 0.18, 10);
const CHIMNEY_FLARE_GEO = new THREE.CylinderGeometry(0.155, 0.095, 0.22, 10, 1, true);
const CHIMNEY_RIM_GEO = new THREE.TorusGeometry(0.155, 0.028, 6, 14);
const CHIMNEY_BORE_GEO = new THREE.CylinderGeometry(0.125, 0.125, 0.012, 12);
const CHIMNEY_BAND_GEO = new THREE.TorusGeometry(CHIMNEY_RADIUS + 0.012, 0.018, 5, 12);
CHIMNEY_BAND_GEO.rotateX(Math.PI / 2);
const SMOKE_PUFF_GEO = new THREE.SphereGeometry(0.10, 10, 8);

// Timber crane and hanging crucible ladle.
const CRANE_FOOT_GEO = new RoundedBoxGeometry(0.26, 0.14, 0.26, 2, 0.04);
const CRANE_COLLAR_GEO = new RoundedBoxGeometry(0.07, 0.11, 0.11, 2, 0.02);
const HOIST_RING_GEO = new THREE.TorusGeometry(0.055, 0.018, 6, 12);
const YOKE_GEO = new THREE.BoxGeometry(0.42, 0.045, 0.045);
const LADLE_BODY_GEO = new THREE.LatheGeometry(
  [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.105, 0),
    new THREE.Vector2(0.145, 0.035),
    new THREE.Vector2(0.175, 0.11),
    new THREE.Vector2(0.195, 0.19),
    new THREE.Vector2(0.212, 0.27)
  ],
  14
);
const LADLE_RIM_GEO = new THREE.TorusGeometry(0.212, 0.024, 6, 16);
const LADLE_BAND_GEO = new THREE.TorusGeometry(0.182, 0.018, 5, 14);
const LADLE_SPOUT_GEO = new RoundedBoxGeometry(0.11, 0.045, 0.13, 2, 0.014);
const LADLE_RIVET_GEO = new THREE.SphereGeometry(0.016, 6, 4);
const MOLTEN_GEO = new THREE.CylinderGeometry(0.182, 0.182, 0.028, 16);
const TRUNNION_AXLE_GEO = new THREE.CylinderGeometry(0.026, 0.026, 0.56, 8);

// Ingot mould bench under the ladle and its pouring stream.
const MOULD_BASE_GEO = new RoundedBoxGeometry(0.44, 0.12, 0.36, 2, 0.03);
const MOULD_BED_GEO = new RoundedBoxGeometry(0.35, 0.035, 0.28, 2, 0.012);
const MOULD_INGOT_GEO = new RoundedBoxGeometry(0.26, 0.055, 0.09, 2, 0.018);
const MOULD_BASIN_GEO = new THREE.CylinderGeometry(0.036, 0.044, 0.04, 10);
const MOULD_POOL_GEO = new THREE.CylinderGeometry(0.034, 0.04, 0.02, 10);
const MOULD_BASIN_RIM_GEO = new THREE.TorusGeometry(0.036, 0.008, 5, 12);
const POUR_STREAM_GEO = new THREE.CylinderGeometry(0.014, 0.018, 1, 6);

// Output pallet under the iron pile.
const OUTPUT_TRAY_GEO = new RoundedBoxGeometry(0.50, 0.06, 0.38, 2, 0.02);

// Smelter's crooked cabin: stone footing, timber shell, leaning plank roof and warm window.
const CABIN_BASE_GEO = new RoundedBoxGeometry(0.58, 0.12, 0.70, 2, 0.035);
const CABIN_BODY_GEO = new RoundedBoxGeometry(0.50, 0.62, 0.58, 2, 0.045);
const CABIN_ROOF_GEO = new RoundedBoxGeometry(0.68, 0.065, 0.80, 2, 0.022);
const CABIN_ROOF_BOARD_GEO = new RoundedBoxGeometry(0.10, 0.035, 0.86, 2, 0.012);
const CABIN_DOOR_GEO = new THREE.BoxGeometry(0.25, 0.54, 0.035);
const CABIN_DOOR_BRACE_GEO = new THREE.BoxGeometry(0.035, 0.58, 0.014);
const CABIN_POST_GEO = new RoundedBoxGeometry(0.055, 0.60, 0.08, 2, 0.018);
const CABIN_LINTEL_GEO = new RoundedBoxGeometry(0.36, 0.075, 0.10, 2, 0.02);
const CABIN_WINDOW_GEO = new THREE.BoxGeometry(0.10, 0.12, 0.035);
const CABIN_WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.13, 0.028, 0.055);
const CABIN_WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.028, 0.16, 0.055);
const CABIN_SIGN_GEO = new RoundedBoxGeometry(0.18, 0.13, 0.03, 2, 0.014);
const CABIN_ANVIL_TOP_GEO = new THREE.BoxGeometry(0.085, 0.024, 0.016);
const CABIN_ANVIL_WAIST_GEO = new THREE.BoxGeometry(0.03, 0.032, 0.016);
const CABIN_ANVIL_BASE_GEO = new THREE.BoxGeometry(0.07, 0.018, 0.016);
const CABIN_PIPE_GEO = new THREE.CylinderGeometry(0.032, 0.038, 0.28, 7);
const CABIN_PIPE_CAP_GEO = new THREE.CylinderGeometry(0.05, 0.04, 0.035, 8);
const CABIN_PIPE_COLLAR_GEO = new THREE.TorusGeometry(0.045, 0.014, 5, 10);
const SPARK_GEO = new THREE.SphereGeometry(0.017, 5, 4);

function addBox(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(width, height, depth);
  return mesh;
}

function smoothStep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Smeltery: a squat, lopsided brick-and-stone blast furnace with a glowing dark
 * firebox, a kinked curved chimney with a flared mouth, and a timber crane holding
 * a trunnion-mounted crucible of molten iron. While a batch runs a handwheel turns
 * a pinion that drives the trunnion gear, tilting the crucible to pour a glowing
 * stream into an ingot mould bench beneath it. A crooked
 * timber cabin is built against the left flank; the pirate smith opens its door,
 * walks to the firebox, stokes the coals with his poker and sends sparks flying,
 * then returns home when the furnace goes idle. Input crates and a shiny iron
 * pile show the buffers.
 */
class SmelteryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly crates: THREE.Group[] = [];
  private readonly iron = new IronPile(OUTPUT_MAX);
  private readonly outputGroup = new THREE.Group();
  private readonly ladlePivot = new THREE.Group();
  private readonly ladleTilt = new THREE.Group();
  private readonly ladleGear = new THREE.Group();
  private readonly ladlePinion = new THREE.Group();
  private readonly streamDir = new THREE.Vector3();
  private readonly mouldGroup = new THREE.Group();
  private readonly mouldFillGroup = new THREE.Group();
  private readonly pourGroup = new THREE.Group();
  private readonly mouldIngots: THREE.Mesh[] = [];
  private readonly fireGroup = new THREE.Group();
  private readonly smokeGroup = new THREE.Group();
  private readonly puffs: THREE.Mesh[] = [];
  private readonly smokeMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly doorPivot = new THREE.Group();
  private readonly pirate = createSmelterPirateRig();
  private readonly sparkGroup = new THREE.Group();
  private readonly sparks: THREE.Mesh[] = [];
  private readonly emberMaterial = standardMaterial(0xff7a1a, 0.55, 0.02, false, true);
  private readonly moltenMaterial = standardMaterial(0xff5500, 0.38, 0.05, false, true);
  private readonly pourStream = new THREE.Mesh(POUR_STREAM_GEO, this.moltenMaterial);
  private readonly moltenPool = new THREE.Mesh(MOULD_POOL_GEO, this.moltenMaterial);
  private phase = 0;
  private lastTime: number | null = null;
  private workerState = SmelterPirateState.Inside;
  private workerStateElapsed = 0;
  private routeProgress = 0;
  private walkPhase = 0;
  private workPhase = 0;

  public constructor() {
    this.emberMaterial.emissive.setHex(0xea580c);
    this.emberMaterial.emissiveIntensity = EMBER_BASE_GLOW;
    this.moltenMaterial.color.setHex(0xff5500);
    this.moltenMaterial.emissive.setHex(0xff5500);
    this.moltenMaterial.emissiveIntensity = MOLTEN_BASE_GLOW;

    addCrookedDeck(this.root, 6, WOOD_DARK, WOOD);
    // Small side deck under the cabin; it meets the main deck along x = -0.94.
    const annexDeck = new THREE.Group();
    annexDeck.position.set(-1.20, 0, -0.34);
    this.root.add(annexDeck);
    addCrookedDeck(annexDeck, 4, WOOD_DARK, WOOD_PALE, 0.52, 1.0);
    this.addFurnace();
    this.addCabin();
    this.addChimney();
    this.addCraneAndLadle();
    this.addMould();
    this.addBuffers();
    this.addSmoke();
    this.addPirate();

    enableShadows(this.root);
    // Animated parts and stock indicators stay out of the cached shadow map.
    for (const crate of this.crates) disableShadows(crate);
    disableShadows(this.outputGroup);
    disableShadows(this.ladlePivot);
    disableShadows(this.mouldFillGroup);
    disableShadows(this.pourGroup);
    disableShadows(this.fireGroup);
    disableShadows(this.smokeGroup);
    disableShadows(this.doorPivot);
    disableShadows(this.pirate.root);
    disableShadows(this.sparkGroup);
  }

  private addFurnace(): void {
    // Leaning stone plinth and dark mortar core; the cabin braces the left flank.
    part(this.root, FURNACE_BASE_GEO, STONE_DARK, FURNACE_X, 0.19, FURNACE_Z, 0, 0.03, 0.015);
    part(this.root, FURNACE_CORE_GEO, MORTAR, FURNACE_X, 0.55, FURNACE_Z, 0.02, 0.02, -0.035);

    // Uneven stepped cap and tilted hood.
    part(this.root, FURNACE_CAP_GEO, STONE_DARK, FURNACE_X, 0.99, FURNACE_Z, 0.02, 0.06, -0.06);
    part(this.root, FURNACE_HOOD_GEO, BRICK_DARK, -0.33, 1.12, -0.42, -0.04, 0.13, 0.09);
    part(this.root, FURNACE_SHOULDER_GEO, STONE_DARK, -0.62, 1.04, -0.56, 0.04, 0.18, 0.12);
    part(this.root, SOOT_CAP_GEO, CHARCOAL, -0.30, 1.195, -0.18, -0.06, 0.15, 0.12);
    part(this.root, SOOT_PATCH_GEO, CHARCOAL, -0.29, 0.665, 0.035, 0, 0.02, 0.03);
    part(this.root, SOOT_PATCH_GEO, CHARCOAL, 0.0, 0.80, -0.795, 0, Math.PI + 0.04, -0.05);

    this.addBrickwork();
    this.addFirebox();
  }

  private addBrickwork(): void {
    for (let row = 0; row < BRICK_ROWS; row++) {
      const y = BRICK_ROW_Y + row * BRICK_ROW_STEP;
      const even = row % 2 === 0;
      const frontXs = even
        ? [-0.64, -0.456, -0.272, -0.088, 0.096]
        : [-0.55, -0.366, -0.182, 0.002];
      for (let col = 0; col < frontXs.length; col++) {
        const x = frontXs[col];
        // Leave the firebox opening clear; the upper courses bridge over it.
        if (Math.abs(x - FIRE_X) < 0.21 && y < 0.62) continue;
        const material = BRICK_MATERIALS[(row * 3 + col * 2 + (even ? 0 : 1)) % BRICK_MATERIALS.length];
        part(
          this.root, BRICK_GEO, material,
          x, y, -0.01 + (row % 2) * 0.004,
          0.012 * ((row % 2) * 2 - 1),
          0.018 * ((col % 3) - 1),
          0.024 * (((row + col) % 3) - 1)
        );
      }

      // Back wall gets the same staggered bond so the furnace reads from all sides.
      for (let col = 0; col < frontXs.length; col++) {
        const material = BRICK_MATERIALS[(row * 2 + col * 3 + 2) % BRICK_MATERIALS.length];
        part(
          this.root, BRICK_GEO, material,
          frontXs[col], y, -0.758 - (row % 2) * 0.004,
          -0.012 * ((row % 2) * 2 - 1),
          Math.PI + 0.018 * ((col % 3) - 1),
          0.024 * (((row + col) % 3) - 1)
        );
      }

      const sideZs = even
        ? [-0.66, -0.48, -0.30, -0.12]
        : [-0.57, -0.39, -0.21];
      for (let col = 0; col < sideZs.length; col++) {
        const rightMaterial = BRICK_MATERIALS[(row * 2 + col * 3 + 1) % BRICK_MATERIALS.length];
        part(
          this.root, BRICK_GEO, rightMaterial,
          0.228, y, sideZs[col],
          0.015 * ((col % 2) * 2 - 1),
          Math.PI / 2 + 0.018 * ((row % 3) - 1),
          0.02 * (((row + col) % 3) - 1)
        );
        const leftMaterial = BRICK_MATERIALS[(row * 3 + col * 2 + 2) % BRICK_MATERIALS.length];
        part(
          this.root, BRICK_GEO, leftMaterial,
          -0.748, y, sideZs[col],
          -0.015 * ((col % 2) * 2 - 1),
          -Math.PI / 2 + 0.018 * ((row % 3) - 1),
          0.02 * (((row + col) % 3) - 1)
        );
      }
    }

    // Chunky alternating corner quoins wrap all four vertical edges.
    for (const face of [1, -1]) {
      for (let row = 0; row < 5; row++) {
        const y = 0.25 + row * 0.16;
        const wide = row % 2 === 0;
        for (const side of [-1, 1]) {
          const x = side < 0 ? -0.735 : 0.215;
          const z = face > 0 ? -0.005 : -0.755;
          const material = row === 4
            ? STONE_DARK
            : (row + (side > 0 ? 1 : 0) + (face < 0 ? 1 : 0)) % 3 === 0 ? STONE_DARK : STONE;
          const quoin = part(
            this.root, QUOIN_GEO, material,
            x + side * (row % 2) * 0.008, y, z,
            0.02 * ((row % 2) * 2 - 1),
            face * side * 0.04,
            side * (0.025 + ((row % 3) - 1) * 0.018)
          );
          quoin.scale.set(wide ? 1.05 : 0.86, wide ? 0.9 : 1.04, wide ? 0.95 : 1.08);
        }
      }
    }
  }

  private addFirebox(): void {
    part(this.root, FIREBOX_RECESS_GEO, TUNNEL_DARK, FIRE_X, FIRE_Y, 0.028, 0, 0.01, 0.015);
    for (const side of [-1, 1]) {
      part(
        this.root, FIRE_POST_GEO, CHARCOAL_LIGHT,
        FIRE_X + side * 0.215, 0.405, 0.06, 0, 0, side * 0.025
      );
    }
    part(this.root, FIRE_LINTEL_GEO, STONE_DARK, FIRE_X, 0.62, 0.065, 0, 0.02, -0.04);
    part(this.root, FIRE_SILL_GEO, STONE, FIRE_X, 0.225, 0.065, 0, 0.01, 0.02);
    for (const dx of [-0.09, 0, 0.09]) {
      part(this.root, FIRE_BAR_GEO, IRON, FIRE_X + dx, 0.405, 0.10, 0, 0, dx * 0.35);
    }
    for (const dx of [-0.19, 0.19]) {
      part(this.root, RIVET_GEO, IRON_LIGHT, FIRE_X + dx, 0.62, 0.14);
    }

    this.root.add(this.fireGroup);
    part(this.fireGroup, FIRE_GLOW_GEO, this.emberMaterial, FIRE_X, 0.39, 0.072, 0, 0, 0.02);
    const coals: readonly (readonly [number, number, number, number])[] = [
      [-0.09, 0.30, 0.082, 0.1], [0, 0.31, 0.084, -0.12], [0.08, 0.295, 0.082, 0.18]
    ];
    for (const [dx, y, z, rz] of coals) {
      part(this.fireGroup, EMBER_CHUNK_GEO, this.emberMaterial, FIRE_X + dx, y, z, 0, 0.2, rz);
    }
  }

  private addCabin(): void {
    // Stone footing and crooked timber shell tucked against the furnace's left flank.
    part(this.root, CABIN_BASE_GEO, STONE_DARK, CABIN_X, DECK_Y + 0.06, CABIN_Z, 0, 0.03, 0.02);
    part(this.root, CABIN_BODY_GEO, WOOD_DARK, CABIN_X, 0.52, CABIN_Z, 0.015, 0.02, 0.03);

    // Front boards around the warm window and door.
    addBox(this.root, WOOD, -1.302, 0.51, -0.055, 0.025, 0.58, 0.04, 0.01, 0.02, 0.025);
    addBox(this.root, WOOD_PALE, -0.835, 0.50, -0.055, 0.05, 0.57, 0.04, -0.01, -0.02, -0.02);
    addBox(this.root, WOOD, -1.06, 0.735, -0.055, 0.50, 0.075, 0.04, 0.015, 0.01, 0.015);
    addBox(this.root, WOOD_PALE, -1.06, 0.795, -0.058, 0.50, 0.05, 0.036, -0.015, -0.01, -0.02);

    // Side and back cladding so the cabin reads from every camera angle.
    for (let i = 0; i < 4; i++) {
      const z = -0.59 + i * 0.14;
      addBox(
        this.root, i % 3 === 0 ? WOOD : i % 3 === 1 ? WOOD_DARK : WOOD_PALE,
        -1.312, 0.51, z, 0.115, 0.57, 0.04,
        0.02 * ((i % 2) * 2 - 1), Math.PI / 2, 0.025 * ((i % 3) - 1)
      );
    }
    for (let i = 0; i < 4; i++) {
      const x = -1.27 + i * 0.14;
      addBox(
        this.root, i % 2 === 0 ? WOOD_DARK : WOOD,
        x, 0.51, -0.662, 0.12, 0.57, 0.04,
        0.02 * ((i % 2) * 2 - 1), 0, 0.025 * (((i + 1) % 3) - 1)
      );
    }
    addBox(this.root, WOOD_PALE, -1.332, 0.42, -0.43, 0.16, 0.12, 0.026, 0.04, Math.PI / 2, 0.1);

    // Small warm window on the left of the door, clear of the furnace corner.
    part(this.root, CABIN_WINDOW_GEO, WINDOW_LIT, -1.245, 0.46, -0.04);
    part(this.root, CABIN_WINDOW_FRAME_X_GEO, WOOD_DARK, -1.245, 0.535, -0.025, 0, 0, 0.04);
    part(this.root, CABIN_WINDOW_FRAME_X_GEO, WOOD_DARK, -1.245, 0.385, -0.025, 0, 0, -0.03);
    part(this.root, CABIN_WINDOW_FRAME_Z_GEO, WOOD_DARK, -1.30, 0.46, -0.025, 0, 0, 0.05);
    part(this.root, CABIN_WINDOW_FRAME_Z_GEO, WOOD_DARK, -1.19, 0.46, -0.025, 0, 0, -0.04);

    // Dark doorway, warped frame and a plank door hinged on the left.
    part(this.root, CABIN_DOOR_GEO, TUNNEL_DARK, CABIN_DOOR_X, 0.36, -0.045);
    part(this.root, CABIN_POST_GEO, WOOD_PALE, -1.1825, 0.38, -0.03, 0, 0, 0.035);
    part(this.root, CABIN_POST_GEO, WOOD, -0.8775, 0.38, -0.03, 0, 0, -0.03);
    part(this.root, CABIN_LINTEL_GEO, WOOD_PALE, CABIN_DOOR_X, 0.675, -0.025, 0, 0.02, 0.035);
    this.doorPivot.position.set(CABIN_DOOR_HINGE_X, 0.36, -0.015);
    this.root.add(this.doorPivot);
    part(this.doorPivot, CABIN_DOOR_GEO, WOOD, 0.125, 0, 0);
    part(this.doorPivot, CABIN_DOOR_BRACE_GEO, WOOD_PALE, 0.125, 0, 0.022, 0, 0, 0.55);
    addBox(this.doorPivot, WOOD_DARK, 0.125, 0.17, 0.024, 0.23, 0.035, 0.014);
    addBox(this.doorPivot, WOOD_DARK, 0.125, -0.17, 0.024, 0.23, 0.035, 0.014);
    part(this.doorPivot, HOIST_RING_GEO, IRON, 0.21, -0.02, 0.035).scale.setScalar(0.45);
    part(this.root, UNIT_BOX_GEO, STRAW_DARK, CABIN_DOOR_X, DECK_Y + 0.006, 0.05)
      .scale.set(0.26, 0.012, 0.11);

    // Leaning plank roof with overhanging boards, a patch and a stone weight.
    part(this.root, CABIN_ROOF_GEO, WOOD_DARK, -1.08, CABIN_ROOF_Y, CABIN_Z, 0.02, 0.03, CABIN_ROOF_TILT);
    for (let i = 0; i < 4; i++) {
      const dx = -0.24 + i * 0.16;
      const board = part(
        this.root, CABIN_ROOF_BOARD_GEO,
        i % 2 === 0 ? WOOD : i === 1 ? WOOD_PALE : WOOD_DARK,
        -1.08 + dx, CABIN_ROOF_Y + dx * Math.tan(CABIN_ROOF_TILT) + 0.045,
        CABIN_Z + ((i % 3) - 1) * 0.012,
        0.02 * ((i % 2) * 2 - 1), 0.02 * ((i % 3) - 1),
        CABIN_ROOF_TILT + 0.025 * ((i % 2) * 2 - 1)
      );
      board.scale.z = 0.98 + (i % 3) * 0.03;
    }
    part(
      this.root, UNIT_BOX_GEO, WOOD_PALE,
      -1.16, CABIN_ROOF_Y - 0.08 * Math.tan(CABIN_ROOF_TILT) + 0.075, -0.16,
      0.05, 0.12, CABIN_ROOF_TILT
    ).scale.set(0.16, 0.03, 0.18);
    part(
      this.root, QUOIN_GEO, STONE_DARK,
      -1.28, CABIN_ROOF_Y - 0.20 * Math.tan(CABIN_ROOF_TILT) + 0.085, -0.56,
      0.02, 0.2, CABIN_ROOF_TILT
    ).scale.set(0.55, 0.5, 0.55);

    // Crooked little stovepipe and cap.
    part(this.root, CABIN_PIPE_GEO, CHARCOAL_LIGHT, -1.22, 1.02, -0.50, 0.04, 0, 0.12);
    part(this.root, CABIN_PIPE_CAP_GEO, RUST, -1.237, 1.164, -0.493, 0.04, 0, 0.12);
    part(this.root, CABIN_PIPE_COLLAR_GEO, IRON, -1.203, 0.90, -0.50, Math.PI / 2, 0, 0.12);

    // Nailed anvil sign above the door.
    part(this.root, CABIN_SIGN_GEO, WOOD_PALE, CABIN_DOOR_X, 0.76, -0.03, 0, 0, 0.04);
    part(this.root, CABIN_ANVIL_TOP_GEO, IRON, CABIN_DOOR_X, 0.778, -0.01, 0, 0, 0.04);
    part(this.root, CABIN_ANVIL_WAIST_GEO, IRON, CABIN_DOOR_X, 0.752, -0.01, 0, 0, 0.04);
    part(this.root, CABIN_ANVIL_BASE_GEO, IRON, CABIN_DOOR_X, 0.732, -0.01, 0, 0, 0.04);
    part(this.root, RIVET_GEO, IRON, CABIN_DOOR_X - 0.07, 0.815, -0.012);
    part(this.root, RIVET_GEO, IRON, CABIN_DOOR_X + 0.07, 0.815, -0.012);
  }

  private addPirate(): void {
    const rig = this.pirate;
    rig.root.scale.setScalar(PIRATE_SCALE);
    rig.root.visible = false;
    this.root.add(rig.root);
    this.root.add(this.sparkGroup);
    for (let i = 0; i < SPARK_COUNT; i++) {
      const spark = new THREE.Mesh(SPARK_GEO, this.emberMaterial);
      spark.visible = false;
      this.sparkGroup.add(spark);
      this.sparks.push(spark);
    }
    this.resetPiratePose();
  }

  private addChimney(): void {
    addCurvedTube(this.root, CHIMNEY_POINTS, CHIMNEY_RADIUS, BRICK_DARK, 34, 7);
    part(this.root, CHIMNEY_COLLAR_GEO, STONE_DARK, -0.08, 1.05, -0.56, 0.08, 0.1, -0.08);

    const addBand = (t: number, material: THREE.Material): void => {
      const band = new THREE.Mesh(CHIMNEY_BAND_GEO, material);
      band.position.copy(CHIMNEY_CURVE.getPointAt(t));
      band.quaternion.setFromUnitVectors(UP, CHIMNEY_CURVE.getTangentAt(t).normalize());
      this.root.add(band);
    };
    addBand(0.30, RUST);
    addBand(0.68, IRON);

    // Flared soot-stained mouth aligned to the curved pipe's final tangent.
    const flare = new THREE.Group();
    flare.position.copy(CHIMNEY_FLARE_CENTER);
    flare.quaternion.setFromUnitVectors(UP, CHIMNEY_TANGENT);
    this.root.add(flare);
    part(flare, CHIMNEY_FLARE_GEO, CHIMNEY_FLARE_MATERIAL, 0, 0, 0);
    part(flare, CHIMNEY_RIM_GEO, CHARCOAL_LIGHT, 0, 0.11, 0, Math.PI / 2);
    part(flare, CHIMNEY_BORE_GEO, TUNNEL_DARK, 0, 0.10, 0);
    part(flare, CHIMNEY_BAND_GEO, IRON, 0, -0.085, 0);
  }

  private addCraneAndLadle(): void {
    // Crooked timber crane post, foot, brace and arm reaching over the right side.
    part(this.root, CRANE_FOOT_GEO, STONE_DARK, 0.82, DECK_Y + 0.07, -0.30, 0, 0.2, 0.03);
    addBeam(
      this.root, new THREE.Vector3(0.82, DECK_Y + 0.08, -0.30),
      new THREE.Vector3(0.78, 1.38, -0.29), 0.085, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.74, DECK_Y + 0.05, -0.34),
      new THREE.Vector3(0.77, 1.05, -0.29), 0.055, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.80, 1.36, -0.29),
      new THREE.Vector3(0.48, 1.29, -0.24), 0.075, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.78, 1.18, -0.29),
      new THREE.Vector3(0.58, 1.32, -0.25), 0.045, WOOD
    );
    for (const y of [0.56, 0.98]) {
      const t = (y - (DECK_Y + 0.08)) / (1.38 - (DECK_Y + 0.08));
      part(
        this.root, UNIT_BOX_GEO, RUST,
        0.82 + (0.78 - 0.82) * t, y, -0.30 + 0.01 * t, 0, 0, 0.03
      ).scale.set(0.11, 0.045, 0.11);
    }
    part(this.root, CRANE_COLLAR_GEO, IRON, LADLE_X, 1.285, LADLE_Z, 0, 0.25, 0);
    part(this.root, HOIST_RING_GEO, IRON, LADLE_X, 1.255, LADLE_Z, 0, Math.PI / 2, 0);

    // Fixed hanging carriage: chain, yoke, hanger rods and gearbox side plate.
    this.ladlePivot.position.set(LADLE_X, LADLE_PIVOT_Y, LADLE_Z);
    this.root.add(this.ladlePivot);
    addChain(
      this.ladlePivot, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.17, 0),
      0.022, 0, IRON
    );
    part(this.ladlePivot, YOKE_GEO, IRON_LIGHT, 0, -0.19, 0);
    for (const side of [-1, 1]) {
      addBeam(
        this.ladlePivot, new THREE.Vector3(side * 0.18, -0.19, 0),
        new THREE.Vector3(side * 0.25, LADLE_TRUNNION_Y, 0), 0.026, IRON
      );
      part(
        this.ladlePivot, LADLE_RIVET_GEO, IRON_LIGHT,
        side * 0.25, LADLE_TRUNNION_Y, 0
      );
      part(
        this.ladlePivot, new THREE.CylinderGeometry(0.048, 0.048, 0.05, 10), IRON_LIGHT,
        side * 0.245, LADLE_TRUNNION_Y, 0, 0, 0, Math.PI / 2
      );
    }
    addBox(
      this.ladlePivot, IRON, 0.24, (LADLE_TRUNNION_Y - 0.19) * 0.5, 0,
      0.022, Math.abs(LADLE_TRUNNION_Y + 0.19), 0.11
    );
    part(
      this.ladlePivot, new THREE.CylinderGeometry(0.036, 0.036, 0.05, 10), IRON_LIGHT,
      0.245, PINION_LOCAL_Y, 0, 0, 0, Math.PI / 2
    );

    // Trunnion-mounted bowl: rotates around X, driven by the gear below.
    this.ladleTilt.position.set(0, LADLE_TRUNNION_Y, 0);
    this.ladleTilt.rotation.x = LADLE_REST_TILT;
    this.ladlePivot.add(this.ladleTilt);
    const bowlY = LADLE_BODY_Y - LADLE_TRUNNION_Y;
    part(this.ladleTilt, LADLE_BODY_GEO, IRON, 0, bowlY, 0);
    part(this.ladleTilt, LADLE_RIM_GEO, IRON_LIGHT, 0, bowlY + 0.27, 0, Math.PI / 2);
    part(this.ladleTilt, LADLE_BAND_GEO, IRON_LIGHT, 0, bowlY + 0.11, 0, Math.PI / 2);
    part(this.ladleTilt, LADLE_SPOUT_GEO, IRON, 0, LADLE_SPOUT_LOCAL_Y, 0.235, 0.3, 0, 0);
    part(this.ladleTilt, MOLTEN_GEO, this.moltenMaterial, 0, bowlY + 0.238, 0);
    part(this.ladleTilt, TRUNNION_AXLE_GEO, IRON_LIGHT, 0, 0, 0, 0, 0, Math.PI / 2);
    for (const side of [-1, 1]) {
      part(
        this.ladleTilt, LADLE_RIVET_GEO, IRON_LIGHT,
        side * 0.15, bowlY + 0.27, 0.15
      );
    }

    // Big trunnion gear fixed to the bowl, meshing with the fixed pinion above.
    this.ladleGear.position.set(GEAR_LOCAL_X, 0, 0);
    this.ladleTilt.add(this.ladleGear);
    this.addGear(this.ladleGear, 0.15, 12, 0.175, 0.045, 0.032, 0.022, 0.042, 0.05, 4);

    this.ladlePinion.position.set(GEAR_LOCAL_X, PINION_LOCAL_Y, 0);
    this.ladlePinion.rotation.x = PINION_MESH_OFFSET - LADLE_REST_TILT * GEAR_RATIO;
    this.ladlePivot.add(this.ladlePinion);
    this.addGear(this.ladlePinion, 0.041, 6, 0.059, 0.032, 0.026, 0.013, 0.024, 0.06, 0);

    // Spoked handwheel and offset crank handle on the pinion axle.
    part(
      this.ladlePinion, new THREE.TorusGeometry(0.095, 0.014, 6, 16), RUST,
      HANDWHEEL_X, 0, 0, 0, Math.PI / 2, 0
    );
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      part(
        this.ladlePinion, new THREE.BoxGeometry(0.016, 0.10, 0.018), IRON_LIGHT,
        HANDWHEEL_X, Math.cos(angle) * 0.05, Math.sin(angle) * 0.05, angle, 0, 0
      );
    }
    part(
      this.ladlePinion, new THREE.CylinderGeometry(0.028, 0.028, 0.04, 8), IRON,
      HANDWHEEL_X, 0, 0, 0, 0, Math.PI / 2
    );
    part(
      this.ladlePinion, new THREE.CylinderGeometry(0.018, 0.018, 0.06, 6), RUST,
      HANDWHEEL_X + 0.03, 0.095, 0, 0, 0, Math.PI / 2
    );
    part(
      this.ladlePinion, new THREE.SphereGeometry(0.03, 8, 6), WOOD_PALE,
      HANDWHEEL_X + 0.065, 0.095, 0
    );
  }

  private addGear(
    parent: THREE.Group, ringRadius: number, teeth: number, toothRadius: number,
    toothRadial: number, toothTangential: number, tube: number,
    hubRadius: number, hubLength: number, spokeCount: number
  ): void {
    part(
      parent, new THREE.TorusGeometry(ringRadius, tube, 6, 18), RUST,
      0, 0, 0, 0, Math.PI / 2, 0
    );
    const toothGeo = new THREE.BoxGeometry(0.032, toothRadial, toothTangential);
    for (let i = 0; i < teeth; i++) {
      const angle = (i / teeth) * Math.PI * 2;
      part(
        parent, toothGeo, RUST,
        0, Math.cos(angle) * toothRadius, Math.sin(angle) * toothRadius, angle, 0, 0
      );
    }
    if (spokeCount > 0) {
      const spokeLen = ringRadius - hubRadius * 0.5;
      const spokeCenter = (ringRadius + hubRadius * 0.5) * 0.5;
      const spokeGeo = new THREE.BoxGeometry(0.02, spokeLen, 0.024);
      for (let i = 0; i < spokeCount; i++) {
        const angle = (i / spokeCount) * Math.PI * 2 + Math.PI / 4;
        part(
          parent, spokeGeo, IRON_LIGHT,
          0, Math.cos(angle) * spokeCenter, Math.sin(angle) * spokeCenter, angle, 0, 0
        );
      }
    }
    part(
      parent, new THREE.CylinderGeometry(hubRadius, hubRadius, hubLength, 10), IRON_LIGHT,
      0, 0, 0, 0, 0, Math.PI / 2
    );
  }

  private addMould(): void {
    // Low iron-bound stone bench directly under the ladle's pouring spout.
    this.mouldGroup.position.set(MOULD_X, DECK_Y, MOULD_Z);
    this.mouldGroup.rotation.y = 0.05;
    this.root.add(this.mouldGroup);
    part(this.mouldGroup, MOULD_BASE_GEO, STONE_DARK, 0, 0.06, 0, 0, 0, 0.012);
    part(this.mouldGroup, MOULD_BED_GEO, TUNNEL_DARK, 0, 0.125, 0);
    addBox(this.mouldGroup, RUST, 0, 0.13, 0.15, 0.40, 0.028, 0.028);
    addBox(this.mouldGroup, RUST, 0, 0.13, -0.15, 0.40, 0.028, 0.028);
    addBox(this.mouldGroup, IRON, 0.185, 0.13, 0, 0.028, 0.028, 0.32);
    addBox(this.mouldGroup, IRON, -0.185, 0.13, 0, 0.028, 0.028, 0.32);
    addBox(this.mouldGroup, RUST, 0, 0.065, 0.184, 0.45, 0.035, 0.022);
    addBox(this.mouldGroup, RUST, 0, 0.065, -0.184, 0.45, 0.035, 0.022);

    // Central pouring basin with a dark throat and iron lip.
    part(this.mouldGroup, MOULD_BASIN_GEO, TUNNEL_DARK, 0, 0.135, 0);
    part(this.mouldGroup, MOULD_BASIN_RIM_GEO, IRON, 0, 0.155, 0, Math.PI / 2);

    // Two ingot forms; freshly cast glowing bars appear with the output buffer.
    this.mouldGroup.add(this.mouldFillGroup);
    for (const z of [-0.088, 0.088]) {
      const ingot = part(this.mouldFillGroup, MOULD_INGOT_GEO, this.moltenMaterial, 0, 0.17, z);
      ingot.visible = false;
      this.mouldIngots.push(ingot);
    }
    this.moltenPool.position.set(0, 0.15, 0);
    this.moltenPool.visible = false;
    this.mouldFillGroup.add(this.moltenPool);

    // Stream is a unit cylinder stretched from the spout tip to the basin each frame.
    this.pourStream.visible = false;
    this.pourStream.frustumCulled = false;
    this.pourGroup.add(this.pourStream);
    this.root.add(this.pourGroup);
  }

  private addBuffers(): void {
    // Input crates at the front left, laid out from the configured buffer size.
    const columns = Math.max(1, Math.min(2, INPUT_MAX));
    for (let i = 0; i < INPUT_MAX; i++) {
      const crate = makeCrate();
      crate.scale.setScalar(0.55);
      const column = i % columns;
      const row = Math.floor(i / columns);
      crate.position.set(-0.66 + column * 0.215, DECK_Y, 0.56 + row * 0.22);
      crate.rotation.y = (i - (INPUT_MAX - 1) * 0.5) * 0.07;
      crate.visible = false;
      this.root.add(crate);
      this.crates.push(crate);
    }

    // Output pallet and shiny iron ingots at the front right.
    this.outputGroup.position.set(0.58, DECK_Y, 0.54);
    this.outputGroup.rotation.y = -0.08;
    this.outputGroup.scale.setScalar(0.82);
    this.root.add(this.outputGroup);
    part(this.outputGroup, OUTPUT_TRAY_GEO, WOOD_DARK, 0, 0.03, 0);
    this.outputGroup.add(this.iron.root);
  }

  private addSmoke(): void {
    this.smokeGroup.position.copy(SMOKE_ORIGIN);
    this.smokeGroup.visible = false;
    this.root.add(this.smokeGroup);
    for (let i = 0; i < SMOKE_PUFFS; i++) {
      const material = SMOKE.clone();
      material.color.setHex(0xcbd5e1);
      material.opacity = SMOKE_BASE_OPACITY;
      const puff = new THREE.Mesh(SMOKE_PUFF_GEO, material);
      puff.visible = false;
      this.smokeGroup.add(puff);
      this.puffs.push(puff);
      this.smokeMaterials.push(material);
    }
  }

  private resetPiratePose(): void {
    const rig = this.pirate;
    const L = SMELTER_PIRATE_LAYOUT;
    rig.torso.position.set(0, L.hipY, 0);
    rig.torso.rotation.set(0, 0, 0);
    rig.torso.scale.set(1, 1, 1);
    rig.head.rotation.set(0, 0, 0);
    rig.tails.rotation.set(0, 0, 0);
    rig.armLeftUpper.rotation.set(0, 0, 0.12);
    rig.armLeftFore.rotation.set(0, 0, 0);
    rig.armRightUpper.rotation.set(0, 0, -0.12);
    rig.armRightFore.rotation.set(0, 0, 0);
    rig.legLeft.rotation.set(0, 0, 0);
    rig.legRight.rotation.set(0, 0, 0);
    rig.tool.rotation.set(0, 0, 0);
  }

  private placeOnRoute(progress: number, yaw: number): void {
    let x: number;
    let z: number;
    if (progress <= ROUTE_SEG1) {
      const t = progress / ROUTE_SEG1;
      x = ROUTE_DOOR_X + (ROUTE_CORNER_X - ROUTE_DOOR_X) * t;
      z = ROUTE_DOOR_Z + (ROUTE_CORNER_Z - ROUTE_DOOR_Z) * t;
    } else {
      const t = (progress - ROUTE_SEG1) / ROUTE_SEG2;
      x = ROUTE_CORNER_X + (ROUTE_WORK_X - ROUTE_CORNER_X) * t;
      z = ROUTE_CORNER_Z + (ROUTE_WORK_Z - ROUTE_CORNER_Z) * t;
    }
    this.pirate.root.position.set(x, DECK_Y, z);
    this.pirate.root.rotation.set(0, yaw, 0);
  }

  private posePirateWalk(dt: number): void {
    this.walkPhase += dt * PIRATE_WALK_PHASE;
    const s = Math.sin(this.walkPhase);
    const rig = this.pirate;
    const L = SMELTER_PIRATE_LAYOUT;
    this.resetPiratePose();
    rig.legLeft.rotation.x = s * 0.55;
    rig.legRight.rotation.x = -s * 0.55;
    rig.torso.position.y = L.hipY + Math.abs(s) * 0.014;
    rig.torso.rotation.z = s * 0.085;
    rig.torso.rotation.x = 0.04;
    rig.head.rotation.z = -s * 0.03;
    rig.armLeftUpper.rotation.set(s * 0.5, 0, 0.12);
    rig.armLeftFore.rotation.x = -0.22;
    // Right arm carries the long poker upright like a rifle.
    rig.armRightUpper.rotation.set(-1.0 - s * 0.06, 0, -0.16);
    rig.armRightFore.rotation.x = -0.8;
    rig.tails.rotation.set(0.1 + Math.abs(s) * 0.12, 0, s * 0.16);
  }

  private posePirateWork(): void {
    const rig = this.pirate;
    const L = SMELTER_PIRATE_LAYOUT;
    const thrust = Math.max(0, Math.sin(this.workPhase));
    this.resetPiratePose();
    rig.root.position.z = ROUTE_WORK_Z - thrust * 0.025;
    rig.torso.position.y = L.hipY - thrust * 0.01;
    rig.torso.rotation.x = 0.12 + thrust * 0.16;
    rig.torso.rotation.z = Math.sin(this.workPhase * 0.5) * 0.03;
    rig.head.rotation.x = 0.1 + thrust * 0.06;
    rig.legLeft.rotation.x = -0.14;
    rig.legRight.rotation.x = 0.18;
    rig.armLeftUpper.rotation.set(-0.82 - thrust * 0.15, 0, 0.22);
    rig.armLeftFore.rotation.x = -0.55 + thrust * 0.35;
    rig.armRightUpper.rotation.set(-0.9 - thrust * 0.25, 0, -0.12);
    rig.armRightFore.rotation.x = -0.85 + thrust * 0.65;
    rig.tool.rotation.x = Math.sin(this.workPhase * 2) * 0.06;
    rig.tails.rotation.set(0.08 + thrust * 0.12, 0, Math.sin(this.workPhase) * 0.1);
  }

  private hideSparks(): void {
    for (let i = 0; i < this.sparks.length; i++) this.sparks[i].visible = false;
  }

  private animateSparks(): void {
    const thrust = Math.max(0, Math.sin(this.workPhase));
    const active = thrust > 0.4;
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      if (!active) {
        spark.visible = false;
        continue;
      }
      const t = (this.workPhase * 0.7 + i / SPARK_COUNT) % 1;
      spark.visible = t < 0.78;
      const angle = i * 2.1 + this.workPhase * 1.4;
      const radius = 0.035 + t * 0.16;
      spark.position.set(
        FIRE_X + Math.cos(angle) * radius * 0.75,
        FIRE_Y + 0.02 + t * 0.22 - t * t * 0.14,
        0.12 + t * 0.22 + Math.sin(angle) * 0.03
      );
      spark.scale.setScalar(Math.max(0.25, (1 - t) * 1.15));
    }
  }

  private updatePirate(dt: number, working: boolean): void {
    const rig = this.pirate;
    switch (this.workerState) {
      case SmelterPirateState.Inside: {
        rig.root.visible = false;
        this.doorPivot.rotation.y = 0;
        this.hideSparks();
        if (working) {
          this.workerState = SmelterPirateState.Opening;
          this.workerStateElapsed = 0;
        }
        return;
      }
      case SmelterPirateState.Opening: {
        rig.root.visible = false;
        this.hideSparks();
        this.workerStateElapsed += dt;
        const t = Math.min(1, this.workerStateElapsed / DOOR_OPEN_TICKS);
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE * t;
        if (this.workerStateElapsed >= DOOR_OPEN_TICKS) {
          this.workerState = SmelterPirateState.WalkingToFurnace;
          this.workerStateElapsed = 0;
          this.routeProgress = 0;
          rig.root.visible = true;
          this.placeOnRoute(0, ROUTE_SEG1_YAW);
          this.posePirateWalk(0);
        }
        return;
      }
      case SmelterPirateState.WalkingToFurnace: {
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE;
        rig.root.visible = true;
        this.hideSparks();
        if (!working) {
          this.workerState = SmelterPirateState.WalkingHome;
          this.workerStateElapsed = 0;
          return;
        }
        this.workerStateElapsed += dt;
        this.routeProgress = Math.min(ROUTE_TOTAL, this.routeProgress + dt * PIRATE_WALK_SPEED);
        const yaw = this.routeProgress < ROUTE_SEG1 ? ROUTE_SEG1_YAW : ROUTE_SEG2_YAW;
        this.placeOnRoute(this.routeProgress, yaw);
        this.posePirateWalk(dt);
        if (this.routeProgress >= ROUTE_TOTAL) {
          this.workerState = SmelterPirateState.Working;
          this.workerStateElapsed = 0;
          this.workPhase = 0;
        }
        return;
      }
      case SmelterPirateState.Working: {
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE;
        rig.root.visible = true;
        if (!working) {
          this.workerState = SmelterPirateState.WalkingHome;
          this.workerStateElapsed = 0;
          this.hideSparks();
          return;
        }
        this.workerStateElapsed += dt;
        this.workPhase += dt * PIRATE_WORK_SPEED;
        this.placeOnRoute(ROUTE_TOTAL, PIRATE_WORK_YAW);
        this.posePirateWork();
        this.animateSparks();
        return;
      }
      case SmelterPirateState.WalkingHome: {
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE;
        rig.root.visible = true;
        this.hideSparks();
        if (working && this.routeProgress > 0.02) {
          this.workerState = SmelterPirateState.WalkingToFurnace;
          this.workerStateElapsed = 0;
          return;
        }
        this.workerStateElapsed += dt;
        this.routeProgress = Math.max(0, this.routeProgress - dt * PIRATE_WALK_SPEED);
        const yaw = (this.routeProgress < ROUTE_SEG1 ? ROUTE_SEG1_YAW : ROUTE_SEG2_YAW) + Math.PI;
        this.placeOnRoute(this.routeProgress, yaw);
        this.posePirateWalk(dt);
        if (this.routeProgress <= 0) {
          this.workerState = SmelterPirateState.Entering;
          this.workerStateElapsed = 0;
        }
        return;
      }
      case SmelterPirateState.Entering: {
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE;
        this.workerStateElapsed += dt;
        const t = Math.min(1, this.workerStateElapsed / PIRATE_ENTER_TICKS);
        rig.root.visible = t < 0.85;
        rig.root.position.set(
          ROUTE_DOOR_X, DECK_Y,
          ROUTE_DOOR_Z + (DOOR_INSIDE_Z - ROUTE_DOOR_Z) * t
        );
        rig.root.rotation.set(0, Math.PI, 0);
        this.posePirateWalk(dt);
        if (this.workerStateElapsed >= PIRATE_ENTER_TICKS) {
          rig.root.visible = false;
          this.workerState = SmelterPirateState.Closing;
          this.workerStateElapsed = 0;
        }
        return;
      }
      case SmelterPirateState.Closing: {
        rig.root.visible = false;
        this.hideSparks();
        this.workerStateElapsed += dt;
        const t = Math.min(1, this.workerStateElapsed / DOOR_CLOSE_TICKS);
        this.doorPivot.rotation.y = DOOR_OPEN_ANGLE * (1 - t);
        if (this.workerStateElapsed >= DOOR_CLOSE_TICKS) {
          this.workerState = SmelterPirateState.Inside;
          this.workerStateElapsed = 0;
          this.doorPivot.rotation.y = 0;
        }
        return;
      }
    }
  }

  private updatePour(pouring: boolean): void {
    this.pourStream.visible = pouring;
    this.moltenPool.visible = pouring;
    if (!pouring) return;

    const tilt = this.ladleTilt.rotation.x;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const spoutY = LADLE_PIVOT_Y + LADLE_TRUNNION_Y
      + LADLE_SPOUT_LOCAL_Y * cos - LADLE_SPOUT_LOCAL_Z * sin;
    const spoutZ = LADLE_Z + LADLE_SPOUT_LOCAL_Y * sin + LADLE_SPOUT_LOCAL_Z * cos;
    const targetX = MOULD_X;
    const targetY = DECK_Y + MOULD_POOL_Y;
    const targetZ = MOULD_Z;
    const dx = targetX - LADLE_X;
    const dy = targetY - spoutY;
    const dz = targetZ - spoutZ;
    const length = Math.max(0.001, Math.sqrt(dx * dx + dy * dy + dz * dz));

    this.pourStream.position.set(
      (LADLE_X + targetX) * 0.5,
      (spoutY + targetY) * 0.5,
      (spoutZ + targetZ) * 0.5
    );
    this.streamDir.set(LADLE_X - targetX, spoutY - targetY, spoutZ - targetZ).normalize();
    this.pourStream.quaternion.setFromUnitVectors(UP, this.streamDir);
    this.pourStream.scale.set(1, length, 1);
  }

  public sync(building: Building): void {
    const inputs = Math.round(building.getInputFill() * INPUT_MAX);
    for (let i = 0; i < this.crates.length; i++) this.crates[i].visible = i < inputs;
    const outputs = building.getOutputFill() * OUTPUT_MAX;
    this.iron.setCount(outputs);
    const filledMoulds = Math.min(
      this.mouldIngots.length, Math.max(0, Math.round(outputs))
    );
    for (let i = 0; i < this.mouldIngots.length; i++) {
      this.mouldIngots[i].visible = i < filledMoulds;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) this.phase += elapsed * PHASE_SPEED;

    const pulse = working ? (Math.sin(this.phase * PULSE_SPEED) + 1) * 0.5 : 0;
    this.emberMaterial.emissiveIntensity = EMBER_BASE_GLOW + pulse * EMBER_PULSE;
    this.moltenMaterial.emissiveIntensity = MOLTEN_BASE_GLOW + pulse * MOLTEN_PULSE;

    if (working) {
      // Periodic pour: the handwheel turns the pinion, which drives the trunnion gear.
      const cycle = (this.phase * POUR_CYCLE_SPEED) % 1;
      let tilt = LADLE_REST_TILT;
      let pouring = false;
      if (cycle < 0.08) {
        tilt = LADLE_REST_TILT + Math.sin((cycle / 0.08) * Math.PI * 2) * 0.012;
      } else if (cycle < 0.22) {
        const t = (cycle - 0.08) / 0.14;
        tilt = LADLE_REST_TILT
          + (LADLE_POUR_TILT - LADLE_REST_TILT) * smoothStep01(t);
      } else if (cycle < 0.50) {
        tilt = LADLE_POUR_TILT + Math.sin(this.phase * 16) * 0.015;
        pouring = true;
      } else if (cycle < 0.86) {
        const t = (cycle - 0.50) / 0.36;
        tilt = LADLE_POUR_TILT
          + (LADLE_REST_TILT - LADLE_POUR_TILT) * smoothStep01(t);
      } else {
        tilt = LADLE_REST_TILT
          + Math.sin(((cycle - 0.86) / 0.14) * Math.PI * 2) * 0.012;
      }
      this.ladleTilt.rotation.x = tilt;
      this.ladlePinion.rotation.x = PINION_MESH_OFFSET - tilt * GEAR_RATIO;
      this.updatePour(pouring);
    } else {
      this.ladleTilt.rotation.x = LADLE_REST_TILT;
      this.ladlePinion.rotation.x = PINION_MESH_OFFSET - LADLE_REST_TILT * GEAR_RATIO;
      this.updatePour(false);
    }

    this.smokeGroup.visible = working;
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      if (!working) {
        puff.visible = false;
        continue;
      }
      puff.visible = true;
      const t = (this.phase * SMOKE_SPEED + i / SMOKE_PUFFS) % 1;
      const drift = t * t;
      puff.position.set(
        Math.sin(t * 5.1 + i * 1.9) * 0.09 * t + drift * SMOKE_DRIFT_X,
        t * SMOKE_RISE,
        Math.cos(t * 4.3 + i * 1.4) * 0.055 * t + drift * SMOKE_DRIFT_Z
      );
      puff.scale.setScalar(0.35 + t * 1.2);
      const fade = Math.min(1, t / 0.12) * Math.min(1, (1 - t) / 0.35);
      this.smokeMaterials[i].opacity = SMOKE_BASE_OPACITY * fade;
    }

    this.updatePirate(elapsed, working);
  }
}

export function createSmelteryModel(): BuildingModel {
  return new SmelteryModel();
}
