import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  CANVAS, IRON, IRON_LIGHT, PLANK, PLANK_LIGHT, STONE, STONE_DARK, WINDOW_LIT, WOOD, WOOD_DARK,
  WOOD_PALE, addBeam, addCrookedDeck, addRope, disableShadows, enableShadows, part,
  standardMaterial
} from "./BuildingParts";
import {
  FlourSackPile, HardtackPile, makeFlourSack, makeHardtack
} from "./ResourceProps";
import { BAKERY_BAKER_LAYOUT, BakeryBakerRig, createBakeryBakerRig } from "./BakeryBaker";

const INPUT_MAX = getBuildingDef(BuildingType.Bakery).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Bakery).outputBufferMax;
const CYCLE_SEC = Math.max(1, getBuildingDef(BuildingType.Bakery).cycleSec);
const TAU = Math.PI * 2;

const DECK_Y = 0.09;
const OVEN_X = -0.5;
const OVEN_Z = -0.25;
const MOUTH_X = -0.48;
const MOUTH_Z = 0.605;
const MOUTH_BOTTOM = DECK_Y + 0.25;

// Chimney puffs rise from this crooked cap only while the oven is firing.
const SMOKE_ORIGIN = new THREE.Vector3(-0.67, 2.38, -0.62);
const PUFF_COUNT = 10;
const DUST_COUNT = 5;

// Annex, doorway and the baker's short route across the front of the oven.
const ANNEX_X = 0.82;
const ANNEX_Z = -0.38;
const ANNEX_WIDTH = 1.0;
const ANNEX_DEPTH = 1.06;
const ANNEX_HEIGHT = 1.06;
const ANNEX_FRONT_Z = ANNEX_Z + ANNEX_DEPTH * 0.5;
const ANNEX_ROOF_Y = DECK_Y + 1.21;
const DOOR_WIDTH = 0.4;
const DOOR_HEIGHT = 0.66;
const DOOR_HINGE_X = ANNEX_X - DOOR_WIDTH * 0.5;
const DOOR_OPEN_ANGLE = 1.28;
const BAKER_SCALE = 0.82;
const ROUTE_DOOR_X = ANNEX_X;
const ROUTE_DOOR_Z = ANNEX_FRONT_Z + 0.18;
const ROUTE_CORNER_X = 0.5;
const ROUTE_CORNER_Z = 0.86;
const ROUTE_WORK_X = -0.02;
const ROUTE_WORK_Z = 0.84;
const ROUTE_SEG1 = Math.hypot(ROUTE_CORNER_X - ROUTE_DOOR_X, ROUTE_CORNER_Z - ROUTE_DOOR_Z);
const ROUTE_SEG2 = Math.hypot(ROUTE_WORK_X - ROUTE_CORNER_X, ROUTE_WORK_Z - ROUTE_CORNER_Z);
const ROUTE_TOTAL = ROUTE_SEG1 + ROUTE_SEG2;
const ROUTE_SEG1_YAW = Math.atan2(ROUTE_CORNER_X - ROUTE_DOOR_X, ROUTE_CORNER_Z - ROUTE_DOOR_Z);
const ROUTE_SEG2_YAW = Math.atan2(ROUTE_WORK_X - ROUTE_CORNER_X, ROUTE_WORK_Z - ROUTE_CORNER_Z);
const ROUTE_WORK_YAW = Math.atan2(MOUTH_X - ROUTE_WORK_X, MOUTH_Z - ROUTE_WORK_Z);
const DOOR_SEC = 0.42;
const ENTER_SEC = 0.28;
const WALK_SPEED = 0.46;

enum BakerState {
  Inside,
  Opening,
  WalkingToWork,
  Working,
  WalkingHome,
  Entering,
  Closing
}

// Local palette: brick oven, soot, baked crust and cool plaster lean-to walls.
const BRICK = standardMaterial(0xb5563a, 0.9, 0.02, true, true);
const BRICK_WARM = standardMaterial(0xc76c45, 0.88, 0.02, true, true);
const BRICK_DARK = standardMaterial(0x873f2c, 0.93, 0.02, true, true);
const BRICK_SOOT = standardMaterial(0x4d342b, 0.96, 0.03, true, true);
const BRICK_MATERIALS = [BRICK, BRICK_WARM, BRICK_DARK, BRICK_WARM, BRICK_SOOT] as const;
const OVEN_CORE = standardMaterial(0x8f4732, 0.95, 0.01, true, true);
const PLASTER = standardMaterial(0xcaa77b, 0.93, 0.01, false, true);
const PLASTER_PATCH = standardMaterial(0xdfc49c, 0.92, 0.01, false, true);
const SOOT = standardMaterial(0x2b2220, 0.97, 0.02, true, true);
const DARK_INNER = standardMaterial(0x160f0c, 0.98, 0.0);
const FLOUR = standardMaterial(0xf2e7d2, 0.96, 0.0, false, true);
const DOUGH = standardMaterial(0xe6c891, 0.9, 0.0, false, true);
const IRON_DARK = standardMaterial(0x334155, 0.5, 0.55, false, true);
const WINDOW_GLOW = WINDOW_LIT.clone();

const OVEN_PROFILE: readonly (readonly [number, number])[] = [
  [0.72, 0.02], [0.83, 0.11], [0.87, 0.27], [0.84, 0.44],
  [0.77, 0.6], [0.66, 0.76], [0.5, 0.88], [0.3, 0.96], [0, 0.99]
];
const OVEN_BODY_GEO = new THREE.LatheGeometry(
  OVEN_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 16
);
const BRICK_GEO = new RoundedBoxGeometry(0.175, 0.085, 0.072, 1, 0.018);
const CHIMNEY_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.035);
const PLANK_BOARD_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.018);
const ARCH_BRICK_GEO = new RoundedBoxGeometry(0.13, 0.09, 0.115, 1, 0.018);
const DOOR_BOARD_GEO = new RoundedBoxGeometry(DOOR_WIDTH, DOOR_HEIGHT, 0.055, 2, 0.018);
const PUFF_GEO = new THREE.IcosahedronGeometry(0.15, 1);
const DUST_GEO = new THREE.IcosahedronGeometry(0.085, 1);
const TABLE_FLOUR_GEO = new THREE.SphereGeometry(0.12, 10, 6);
const WORK_DUST_GEO = new THREE.SphereGeometry(0.05, 7, 5);
const HOPPER_GAUGE_GEO = new THREE.BoxGeometry(0.036, 0.14, 0.016).translate(0, 0.07, 0);
const HOPPER_STREAM_GEO = new THREE.CylinderGeometry(0.018, 0.032, 0.17, 6);
const HOPPER_BIN_FILL_GEO = new THREE.SphereGeometry(0.105, 10, 6);
const HOPPER_GATE_OPEN_X = 0.066;

function smooth01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function angleDistance(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

function ovenRadiusAt(y: number): number {
  if (y <= OVEN_PROFILE[0][1]) return OVEN_PROFILE[0][0];
  for (let i = 1; i < OVEN_PROFILE.length; i++) {
    const prev = OVEN_PROFILE[i - 1];
    const next = OVEN_PROFILE[i];
    if (y <= next[1]) {
      const t = (y - prev[1]) / Math.max(0.0001, next[1] - prev[1]);
      return prev[0] + (next[0] - prev[0]) * t;
    }
  }
  return 0;
}

function makeArchShape(width: number, sideHeight: number): THREE.Shape {
  const half = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, sideHeight);
  shape.absarc(0, sideHeight, half, 0, Math.PI, false);
  shape.lineTo(-half, 0);
  return shape;
}

interface WorkKey {
  readonly t: number;
  readonly armRight: number;
  readonly foreRight: number;
  readonly armLeft: number;
  readonly foreLeft: number;
  readonly lean: number;
  readonly head: number;
  readonly tool: number;
}

// One full baking cycle: dip to the dough, raise the peel, thrust into the oven,
// pull out the golden batch, inspect it and brush the crumbs off.
const WORK_KEYS: readonly WorkKey[] = [
  { t: 0, armRight: -0.72, foreRight: -0.46, armLeft: -0.74, foreLeft: -0.4, lean: 0.18, head: 0.06, tool: 0.1 },
  { t: 0.16, armRight: -0.66, foreRight: -0.54, armLeft: -0.7, foreLeft: -0.46, lean: 0.25, head: 0.13, tool: 0.22 },
  { t: 0.34, armRight: -1.38, foreRight: -0.32, armLeft: -1.18, foreLeft: -0.48, lean: 0.05, head: -0.02, tool: 0.04 },
  { t: 0.48, armRight: -1.52, foreRight: -0.35, armLeft: -1.24, foreLeft: -0.44, lean: 0.23, head: 0.1, tool: -0.04 },
  { t: 0.58, armRight: -1.48, foreRight: -0.36, armLeft: -1.22, foreLeft: -0.46, lean: 0.2, head: 0.08, tool: -0.02 },
  { t: 0.72, armRight: -1.14, foreRight: -0.68, armLeft: -1.02, foreLeft: -0.58, lean: -0.03, head: -0.1, tool: -0.16 },
  { t: 0.86, armRight: -1.22, foreRight: -0.5, armLeft: -1.04, foreLeft: -0.48, lean: 0.07, head: -0.08, tool: 0.28 },
  { t: 1, armRight: -0.72, foreRight: -0.46, armLeft: -0.74, foreLeft: -0.4, lean: 0.18, head: 0.06, tool: 0.1 }
];

function sampleWorkKey(t: number): WorkKey {
  for (let i = 1; i < WORK_KEYS.length; i++) {
    const prev = WORK_KEYS[i - 1];
    const next = WORK_KEYS[i];
    if (t <= next.t) {
      const k = smooth01((t - prev.t) / Math.max(0.0001, next.t - prev.t));
      return {
        t,
        armRight: prev.armRight + (next.armRight - prev.armRight) * k,
        foreRight: prev.foreRight + (next.foreRight - prev.foreRight) * k,
        armLeft: prev.armLeft + (next.armLeft - prev.armLeft) * k,
        foreLeft: prev.foreLeft + (next.foreLeft - prev.foreLeft) * k,
        lean: prev.lean + (next.lean - prev.lean) * k,
        head: prev.head + (next.head - prev.head) * k,
        tool: prev.tool + (next.tool - prev.tool) * k
      };
    }
  }
  return WORK_KEYS[WORK_KEYS.length - 1];
}

/**
 * Bakery: a pot-bellied brick oven with a crooked flour-blowing chimney, a larger
 * patched timber annex, a wall-hung flour hopper with a level gauge and sliding gate,
 * a swaying biscuit sign and a pile of round hardtacks that grows with the output
 * buffer. A flour-dusted pirate baker emerges with a giant peel, bakes a batch and
 * returns inside when the Workshop goes idle. The oven is cold and smokeless in idle;
 * the sign, lantern, flour gauge and annex keep living.
 */
export class BakeryModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly inputPile = new FlourSackPile(INPUT_MAX, 0.11, 0.105);
  private readonly outputPile = new HardtackPile(OUTPUT_MAX);
  private readonly outputRoot = new THREE.Group();
  private readonly signPivot = new THREE.Group();
  private readonly hatchPivot = new THREE.Group();
  private readonly doorPivot = new THREE.Group();
  private readonly baker: BakeryBakerRig = createBakeryBakerRig();
  private readonly smokeGroup = new THREE.Group();
  private readonly dustGroup = new THREE.Group();
  private readonly puffs: THREE.Mesh[] = [];
  private readonly puffMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly dustPuffs: THREE.Mesh[] = [];
  private readonly dustMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly tablePuffs: THREE.Mesh[] = [];
  private readonly glowMaterial = new THREE.MeshStandardMaterial({
    color: 0x24150e,
    emissive: 0xff6a00,
    emissiveIntensity: 0,
    roughness: 0.5,
    side: THREE.DoubleSide
  });
  private readonly coalGlowMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a1c16, emissive: 0xff4d00, emissiveIntensity: 0, roughness: 0.7, flatShading: true
  });
  private readonly glowLight = new THREE.PointLight(0xff8a3a, 0, 2.8, 2);
  private readonly hopperGate = new THREE.Group();
  private readonly hopperLevel = new THREE.Mesh(HOPPER_GAUGE_GEO, FLOUR);
  private readonly hopperStreamMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff8eb, transparent: true, opacity: 0.82, depthWrite: false
  });
  private readonly hopperStream = new THREE.Mesh(HOPPER_STREAM_GEO, this.hopperStreamMaterial);
  private readonly hopperBinFlour = new THREE.Mesh(HOPPER_BIN_FILL_GEO, FLOUR);
  private readonly tableFlour: THREE.Mesh;

  private lastTime: number | null = null;
  private windPhase = 0;
  private firePhase = 0;
  private puffPhase = 0;
  private heatLevel = 0;
  private inputFill = 0;
  private gateOpen = 0;
  private bakerState = BakerState.Inside;
  private stateElapsed = 0;
  private routeProgress = 0;
  private walkPhase = 0;
  private workElapsed = 0;
  private doorOpen = 0;
  private enterElapsed = 0;

  public constructor() {
    addCrookedDeck(this.root, 7, WOOD_DARK, WOOD, 2.72, 2.66);
    this.addPlinthDetails();
    this.addOven();
    this.addChimney();
    this.addAnnex();
    this.addFlourHopper();
    this.addSignAndLantern();
    this.tableFlour = this.addWorkArea();
    this.addSmoke();
    this.addBaker();
    this.hideBaker();

    enableShadows(this.root);
    disableShadows(this.hatchPivot);
    disableShadows(this.signPivot);
    disableShadows(this.doorPivot);
    disableShadows(this.baker.root);
    disableShadows(this.hopperGate);
    disableShadows(this.hopperStream);
    disableShadows(this.hopperLevel);
    disableShadows(this.hopperBinFlour);
    disableShadows(this.smokeGroup);
    disableShadows(this.dustGroup);
    disableShadows(this.outputRoot);
    disableShadows(this.inputPile.root);
    for (const mesh of this.tablePuffs) disableShadows(mesh);
  }

  private addPlinthDetails(): void {
    // Loose footing stones, a patched board and crumbs of brick give the deck a lived-in lean.
    const stones: readonly (readonly [number, number, number, number])[] = [
      [-1.14, 1.0, 0.24, 0.07], [-0.88, 1.14, 0.18, 0.05], [1.16, 0.94, 0.22, 0.06],
      [1.2, -1.02, 0.2, 0.05]
    ];
    for (let i = 0; i < stones.length; i++) {
      const [x, z, w, h] = stones[i];
      part(this.root, new RoundedBoxGeometry(w, h, w * 0.78, 2, 0.025), i % 2 === 0 ? STONE_DARK : STONE,
        x, DECK_Y - h * 0.28, z, 0.04, x * 0.4, 0.03);
    }
    part(this.root, new RoundedBoxGeometry(0.34, 0.035, 0.2, 2, 0.012), WOOD_PALE,
      -0.26, DECK_Y + 0.01, 1.08, 0, 0.11, 0.025);
  }

  private addOven(): void {
    // Broad stone skirt and the bulging earthen belly.
    const skirt = part(this.root, new THREE.CylinderGeometry(0.91, 0.97, 0.16, 16, 1),
      STONE_DARK, OVEN_X, DECK_Y + 0.07, OVEN_Z, 0.02, 0.18, -0.025);
    skirt.scale.z = 0.94;
    part(this.root, OVEN_BODY_GEO, OVEN_CORE, OVEN_X, DECK_Y, OVEN_Z, 0, 0.12, 0.025);

    // Chunky brick courses follow the dome; the front opening stays clear.
    const courses = [
      { y: 0.22, count: 19, skip: 0.3 }, { y: 0.36, count: 21, skip: 0.3 },
      { y: 0.5, count: 19, skip: 0.29 }, { y: 0.63, count: 17, skip: 0.28 },
      { y: 0.76, count: 14, skip: 0.17 }, { y: 0.86, count: 11, skip: 0 }
    ];
    for (let c = 0; c < courses.length; c++) {
      const course = courses[c];
      const radius = ovenRadiusAt(course.y) + 0.015;
      const offset = (c % 2) * (TAU / course.count) * 0.5;
      for (let i = 0; i < course.count; i++) {
        const angle = (i / course.count) * TAU + offset + 0.08;
        if (angleDistance(angle, 0) < course.skip) continue;
        const brick = part(
          this.root, BRICK_GEO, BRICK_MATERIALS[(c * 3 + i * 2) % BRICK_MATERIALS.length],
          OVEN_X + Math.sin(angle) * radius,
          DECK_Y + course.y + Math.sin(i * 2.7 + c) * 0.012,
          OVEN_Z + Math.cos(angle) * radius,
          -0.1, angle, 0.04 * Math.sin(i * 4.1 + c * 1.7)
        );
        brick.scale.set(0.94 + 0.12 * Math.sin(i + c), 0.88 + 0.1 * Math.cos(i * 1.3), 1);
      }
    }

    // Soot streaks and a couple of pale repair patches break the brickwork.
    part(this.root, new RoundedBoxGeometry(0.32, 0.24, 0.035, 2, 0.014), SOOT,
      OVEN_X - 0.38, DECK_Y + 0.48, OVEN_Z + 0.69, 0.16, -0.55, 0.1);
    part(this.root, new RoundedBoxGeometry(0.24, 0.18, 0.03, 2, 0.012), PLASTER_PATCH,
      OVEN_X + 0.61, DECK_Y + 0.42, OVEN_Z + 0.5, -0.15, 0.92, 0.08);
    part(this.root, new RoundedBoxGeometry(0.2, 0.16, 0.03, 2, 0.012), PLASTER_PATCH,
      OVEN_X + 0.2, DECK_Y + 0.38, OVEN_Z - 0.85, 0.08, Math.PI - 0.2, 0.06);

    // Tilted brick arch that frames the glowing oven mouth.
    const mouth = new THREE.Group();
    mouth.position.set(MOUTH_X, MOUTH_BOTTOM, MOUTH_Z);
    mouth.rotation.x = -0.23;
    this.root.add(mouth);

    const darkArch = new THREE.Mesh(new THREE.ShapeGeometry(makeArchShape(0.4, 0.22)), DARK_INNER);
    darkArch.position.z = 0.004;
    mouth.add(darkArch);
    const glowArch = new THREE.Mesh(new THREE.ShapeGeometry(makeArchShape(0.3, 0.17)), this.glowMaterial);
    glowArch.position.set(0, 0.005, 0.014);
    mouth.add(glowArch);
    // A low iron grate and two glowing coal lumps sit inside the mouth.
    part(mouth, new THREE.BoxGeometry(0.31, 0.026, 0.03), IRON_DARK, 0, 0.09, 0.03);
    part(mouth, new THREE.BoxGeometry(0.026, 0.18, 0.03), IRON_DARK, 0, 0.19, 0.03);
    part(mouth, new THREE.DodecahedronGeometry(0.055, 0), this.coalGlowMaterial,
      -0.08, 0.08, 0.055, 0.2, 0.4, 0);
    part(mouth, new THREE.DodecahedronGeometry(0.048, 0), this.coalGlowMaterial,
      0.07, 0.075, 0.06, 0.4, 0.1, 0.2);

    // Arch and jamb bricks around the dark opening.
    for (const side of [-1, 1]) {
      for (const y of [0.08, 0.2]) {
        part(mouth, ARCH_BRICK_GEO, side < 0 ? BRICK_WARM : BRICK_DARK,
          side * 0.275, y, 0.012, 0.02, 0, side * 0.04);
      }
    }
    const archAngles = [0.26, 0.76, 1.26, 1.76, 2.26, 2.76];
    for (let i = 0; i < archAngles.length; i++) {
      const angle = archAngles[i];
      part(mouth, ARCH_BRICK_GEO, BRICK_MATERIALS[(i + 1) % BRICK_MATERIALS.length],
        Math.cos(angle) * 0.275, 0.22 + Math.sin(angle) * 0.275, 0.014, 0, 0, angle - Math.PI / 2);
    }
    part(mouth, ARCH_BRICK_GEO, BRICK_SOOT, 0, 0.535, 0.012, 0.05, 0, 0.02);
    part(mouth, new RoundedBoxGeometry(0.38, 0.07, 0.055, 2, 0.018), SOOT,
      0, 0.43, 0.032, 0.05, 0, -0.02);

    // Hinged oven hatch propped open above the mouth.
    this.hatchPivot.position.set(0, 0.49, 0.055);
    this.hatchPivot.rotation.x = -1.02;
    mouth.add(this.hatchPivot);
    part(this.hatchPivot, new RoundedBoxGeometry(0.45, 0.3, 0.055, 2, 0.02), WOOD_DARK, 0, -0.15, 0.01);
    for (const x of [-0.12, 0, 0.12]) {
      part(this.hatchPivot, new RoundedBoxGeometry(0.1, 0.27, 0.028, 1, 0.01), WOOD,
        x, -0.15, 0.04, 0, 0, 0.02 * (x * 4));
    }
    for (const y of [-0.07, -0.24]) {
      part(this.hatchPivot, new THREE.BoxGeometry(0.44, 0.032, 0.028), IRON_DARK, 0, y, 0.058);
    }
    part(this.hatchPivot, new THREE.TorusGeometry(0.036, 0.011, 5, 10), IRON_LIGHT, 0, -0.16, 0.08);

    // Wide sooty hearth slab under the mouth and a spilled-flour halo on it.
    const hearth = part(this.root, new RoundedBoxGeometry(0.8, 0.085, 0.34, 2, 0.025), STONE_DARK,
      MOUTH_X, DECK_Y + 0.025, MOUTH_Z + 0.17, 0.01, 0.02, 0.01);
    hearth.scale.z = 1.04;
    part(this.root, new THREE.CylinderGeometry(0.19, 0.23, 0.012, 10), FLOUR,
      MOUTH_X - 0.03, DECK_Y + 0.072, MOUTH_Z + 0.2, 0, 0.3, 0).scale.set(1.3, 1, 0.58);

    this.glowLight.position.set(MOUTH_X, MOUTH_BOTTOM + 0.2, MOUTH_Z + 0.38);
    this.root.add(this.glowLight);
  }

  private addChimney(): void {
    // Seven leaning blocks form a deliberately kinked chimney.
    const blocks: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
      [-0.78, 1.07, -0.55, 0.4, 0.3, 0.35, 0.04, 0.02],
      [-0.81, 1.34, -0.58, 0.34, 0.27, 0.31, -0.04, -0.02],
      [-0.85, 1.59, -0.6, 0.31, 0.26, 0.29, 0.09, 0.03],
      [-0.89, 1.83, -0.62, 0.29, 0.24, 0.27, 0.12, 0.02],
      [-0.83, 2.06, -0.63, 0.27, 0.24, 0.25, -0.08, -0.03],
      [-0.75, 2.25, -0.64, 0.26, 0.19, 0.24, -0.23, -0.03],
      [-0.68, 2.36, -0.64, 0.37, 0.1, 0.33, -0.24, 0.02]
    ];
    for (let i = 0; i < blocks.length; i++) {
      const [x, y, z, w, h, d, rz, rx] = blocks[i];
      const material = i >= blocks.length - 2 ? BRICK_SOOT : BRICK_MATERIALS[i % 4];
      const block = part(this.root, CHIMNEY_GEO, material, x, y, z, rx, 0.12 + i * 0.04, rz);
      block.scale.set(w, h, d);
    }
    // Iron bands and a bent soot-stained lip.
    for (const [x, y, z, w, d, rz] of [
      [-0.79, 1.16, -0.56, 0.42, 0.37, 0.04], [-0.86, 1.7, -0.6, 0.33, 0.31, 0.1],
      [-0.84, 2.16, -0.63, 0.3, 0.27, -0.11]
    ]) {
      const band = part(this.root, new RoundedBoxGeometry(1, 1, 1, 1, 0.014), IRON_DARK,
        x, y, z, 0.02, 0.1, rz);
      band.scale.set(w, 0.036, d);
    }
    part(this.root, new RoundedBoxGeometry(0.3, 0.06, 0.27, 2, 0.018), SOOT,
      -0.61, 2.425, -0.63, 0.02, 0.16, -0.34);
    // A tiny bent cap-pin keeps the silhouette asymmetrical.
    part(this.root, new THREE.CylinderGeometry(0.014, 0.018, 0.2, 6), IRON, -0.84, 2.43, -0.63, 0, 0, 0.35);
    part(this.root, new THREE.SphereGeometry(0.032, 6, 4), IRON, -0.9, 2.51, -0.63);
  }

  private addAnnex(): void {
    // Bigger plastered lean-to tucked against the oven's right flank. The oven itself
    // stays untouched; the annex gains height, depth and a broad crooked roof.
    const halfW = ANNEX_WIDTH * 0.5;
    const halfD = ANNEX_DEPTH * 0.5;
    const leftX = ANNEX_X - halfW;
    const rightX = ANNEX_X + halfW;
    const backZ = ANNEX_Z - halfD;
    const topY = DECK_Y + ANNEX_HEIGHT;
    const body = part(
      this.root, new RoundedBoxGeometry(ANNEX_WIDTH, ANNEX_HEIGHT, ANNEX_DEPTH, 2, 0.045),
      PLASTER, ANNEX_X, DECK_Y + ANNEX_HEIGHT * 0.5, ANNEX_Z, 0.01, 0.02, -0.015
    );
    body.castShadow = true;

    // Corner posts, sill and top tie beams frame the taller walls.
    const postH = ANNEX_HEIGHT + 0.11;
    for (const [x, z, jitter] of [
      [leftX + 0.03, ANNEX_FRONT_Z, 0.02], [rightX - 0.02, ANNEX_FRONT_Z, 0.025],
      [rightX - 0.02, backZ + 0.03, -0.02], [leftX + 0.03, backZ + 0.03, 0.015]
    ]) {
      part(this.root, CHIMNEY_GEO, WOOD_DARK, x, DECK_Y + postH * 0.5, z,
        0.02, 0.05 * x, jitter).scale.set(0.075, postH, 0.075);
    }
    part(this.root, CHIMNEY_GEO, WOOD_DARK, ANNEX_X, topY + 0.02, ANNEX_FRONT_Z,
      0.02, 0, -0.03).scale.set(ANNEX_WIDTH + 0.06, 0.08, 0.09);
    part(this.root, CHIMNEY_GEO, WOOD_DARK, ANNEX_X, topY + 0.02, backZ,
      0.015, 0, 0.025).scale.set(ANNEX_WIDTH + 0.04, 0.075, 0.085);
    part(this.root, CHIMNEY_GEO, WOOD_DARK, rightX - 0.01, DECK_Y + ANNEX_HEIGHT * 0.5, ANNEX_Z,
      -0.02, 0.08, 0.035).scale.set(0.06, ANNEX_HEIGHT + 0.02, ANNEX_DEPTH - 0.1);
    part(this.root, CHIMNEY_GEO, WOOD_DARK, leftX + 0.04, DECK_Y + ANNEX_HEIGHT * 0.5, ANNEX_Z,
      0.02, 0.05, -0.03).scale.set(0.06, ANNEX_HEIGHT - 0.04, ANNEX_DEPTH - 0.12);
    part(this.root, new RoundedBoxGeometry(0.2, 0.28, 0.03, 2, 0.012), PLASTER_PATCH,
      0.46, DECK_Y + 0.26, ANNEX_FRONT_Z + 0.018, 0.02, 0.02, -0.11);
    part(this.root, new THREE.BoxGeometry(0.18, 0.11, 0.032), BRICK_DARK,
      rightX - 0.2, DECK_Y + 0.16, ANNEX_FRONT_Z + 0.02, 0.04, 0, 0.08);
    part(this.root, new RoundedBoxGeometry(0.44, 0.055, 0.16, 2, 0.018), STONE,
      ANNEX_X, DECK_Y + 0.022, ANNEX_FRONT_Z + 0.085, 0.015, 0, -0.02);

    // Broad crooked plank roof with a bigger canvas patch, tin plate and brick weight.
    const roof = new THREE.Group();
    roof.position.set(ANNEX_X, ANNEX_ROOF_Y, ANNEX_Z + 0.01);
    roof.rotation.set(0.06, -0.03, -0.16);
    this.root.add(roof);
    const roofX = [-0.5, -0.25, 0, 0.25, 0.5];
    for (let i = 0; i < roofX.length; i++) {
      const board = part(roof, PLANK_BOARD_GEO,
        i % 2 === 0 ? PLANK : i === 3 ? WOOD_PALE : PLANK_LIGHT,
        roofX[i], 0.035 + (i % 2) * 0.01, (i % 2) * 0.018 - 0.01,
        0.025 * ((i % 3) - 1), 0, 0.03 * ((i % 2) * 2 - 1));
      board.scale.set(0.245, 0.058, 1.27);
    }
    part(roof, new THREE.BoxGeometry(1.32, 0.06, 0.09), WOOD_DARK, 0, 0.09, 0.5, 0, 0, 0.02);
    part(roof, new THREE.BoxGeometry(1.28, 0.055, 0.08), WOOD_DARK, 0, 0.088, -0.46, 0, 0, -0.03);
    part(roof, new RoundedBoxGeometry(0.42, 0.026, 0.36, 2, 0.01), CANVAS,
      -0.2, 0.112, 0.1, 0.02, 0.08, 0.09);
    part(roof, new RoundedBoxGeometry(0.24, 0.028, 0.26, 2, 0.01), IRON_LIGHT,
      0.34, 0.108, 0.22, 0.02, -0.04, -0.06);
    part(roof, CHIMNEY_GEO, BRICK_DARK, 0.27, 0.15, -0.25, 0.04, 0.2, 0.08).scale.set(0.2, 0.09, 0.14);

    // Doorway: dark recess, taller frame, plank leaf and a small round loft window above.
    part(this.root, new THREE.PlaneGeometry(DOOR_WIDTH, DOOR_HEIGHT), DARK_INNER,
      ANNEX_X, DECK_Y + DOOR_HEIGHT * 0.5 + 0.005, ANNEX_FRONT_Z + 0.014);
    for (const side of [-1, 1]) {
      part(this.root, CHIMNEY_GEO, WOOD_DARK,
        ANNEX_X + side * (DOOR_WIDTH * 0.5 + 0.025), DECK_Y + 0.37, ANNEX_FRONT_Z + 0.03,
        0.02, 0, side * 0.025).scale.set(0.06, 0.79, 0.075);
    }
    part(this.root, CHIMNEY_GEO, WOOD_DARK, ANNEX_X, DECK_Y + 0.735, ANNEX_FRONT_Z + 0.03,
      0.02, 0, -0.04).scale.set(DOOR_WIDTH + 0.18, 0.07, 0.085);

    this.doorPivot.position.set(DOOR_HINGE_X, DECK_Y + 0.005, ANNEX_FRONT_Z + 0.05);
    this.root.add(this.doorPivot);
    const leaf = part(this.doorPivot, DOOR_BOARD_GEO, WOOD_PALE, DOOR_WIDTH * 0.5, DOOR_HEIGHT * 0.5, 0.02);
    leaf.rotation.z = 0.015;
    for (const x of [DOOR_WIDTH / 3, (DOOR_WIDTH * 2) / 3]) {
      part(this.doorPivot, new THREE.BoxGeometry(0.013, DOOR_HEIGHT - 0.02, 0.013), WOOD_DARK,
        x, DOOR_HEIGHT * 0.5, 0.049, 0, 0, 0.02);
    }
    for (const y of [0.14, 0.52]) {
      part(this.doorPivot, new THREE.BoxGeometry(0.16, 0.04, 0.03), IRON_DARK, 0.08, y, 0.052, 0, 0, 0.02);
    }
    part(this.doorPivot, new THREE.TorusGeometry(0.038, 0.012, 5, 10), IRON_LIGHT,
      DOOR_WIDTH - 0.1, DOOR_HEIGHT * 0.5, 0.064);
    part(this.doorPivot, new THREE.SphereGeometry(0.037, 6, 4), FLOUR,
      DOOR_WIDTH - 0.17, DOOR_HEIGHT * 0.67, 0.052, 0, 0, 0.2).scale.set(1.2, 0.7, 0.25);

    // Round loft window above the door, with a warm pane and cross mullions.
    const ventY = DECK_Y + 0.94;
    part(this.root, new THREE.CylinderGeometry(0.105, 0.105, 0.035, 12), WOOD_DARK,
      ANNEX_X, ventY, ANNEX_FRONT_Z + 0.018, Math.PI / 2, 0, 0);
    part(this.root, new THREE.CylinderGeometry(0.078, 0.078, 0.04, 12), WINDOW_GLOW,
      ANNEX_X, ventY, ANNEX_FRONT_Z + 0.032, Math.PI / 2, 0, 0);
    part(this.root, new THREE.BoxGeometry(0.02, 0.17, 0.024), WOOD_DARK, ANNEX_X, ventY, ANNEX_FRONT_Z + 0.06);
    part(this.root, new THREE.BoxGeometry(0.17, 0.02, 0.024), WOOD_DARK, ANNEX_X, ventY, ANNEX_FRONT_Z + 0.06);

    // A larger warm window on the right wall.
    const winY = DECK_Y + 0.63;
    const winZ = -0.31;
    part(this.root, new THREE.BoxGeometry(0.035, 0.32, 0.3), WOOD_DARK, rightX + 0.012, winY, winZ);
    part(this.root, new THREE.PlaneGeometry(0.23, 0.25), WINDOW_GLOW,
      rightX + 0.034, winY, winZ, 0, Math.PI / 2, 0);
    part(this.root, new THREE.BoxGeometry(0.036, 0.28, 0.028), WOOD_DARK, rightX + 0.039, winY, winZ);
    part(this.root, new THREE.BoxGeometry(0.036, 0.028, 0.25), WOOD_DARK, rightX + 0.039, winY, winZ);
  }

  private addFlourHopper(): void {
    // Wall-hung flour hopper on the annex front-right: a visible input gauge, a sliding
    // outlet gate that opens only during work, and a receiving bin underneath.
    const hopper = new THREE.Group();
    hopper.position.set(1.22, DECK_Y, ANNEX_FRONT_Z + 0.11);
    this.root.add(hopper);

    part(hopper, new RoundedBoxGeometry(0.23, 0.25, 0.18, 2, 0.03), WOOD, 0, 0.82, 0, 0.02, 0, -0.015);
    for (const y of [0.715, 0.925]) {
      part(hopper, new THREE.BoxGeometry(0.245, 0.028, 0.195), IRON_DARK, 0, y, 0, 0.02, 0, -0.01);
    }
    part(hopper, new THREE.SphereGeometry(0.095, 9, 5), FLOUR, -0.006, 0.952, 0.002, 0, 0, 0.1)
      .scale.set(0.92, 0.3, 0.68);
    const funnel = part(hopper, new THREE.CylinderGeometry(0.145, 0.052, 0.17, 4), WOOD_DARK,
      0, 0.608, 0, 0, Math.PI / 4, 0);
    funnel.scale.set(0.82, 1, 0.61);
    part(hopper, new THREE.BoxGeometry(0.09, 0.07, 0.09), WOOD_DARK, 0, 0.49, 0);
    part(hopper, new THREE.TorusGeometry(0.052, 0.012, 5, 8).rotateX(Math.PI / 2), IRON_DARK, 0, 0.463, 0);

    // Sliding gate and the short flour stream beneath it.
    this.hopperGate.position.set(0, 0.447, 0);
    hopper.add(this.hopperGate);
    part(this.hopperGate, new RoundedBoxGeometry(0.145, 0.028, 0.145, 2, 0.012), WOOD_PALE, 0, 0, 0);
    part(this.hopperGate, new THREE.BoxGeometry(0.04, 0.036, 0.04), IRON_LIGHT, 0, 0.026, 0.082);
    this.hopperStream.position.set(0, 0.345, 0);
    this.hopperStream.visible = false;
    hopper.add(this.hopperStream);

    // Tall level gauge on the hopper front, filled bottom-up from the input buffer.
    part(hopper, new THREE.BoxGeometry(0.082, 0.18, 0.02), WOOD_DARK, -0.045, 0.83, 0.093);
    part(hopper, new THREE.BoxGeometry(0.056, 0.152, 0.022), DARK_INNER, -0.045, 0.83, 0.1);
    this.hopperLevel.position.set(-0.045, 0.753, 0.108);
    this.hopperLevel.visible = false;
    hopper.add(this.hopperLevel);
    for (const x of [-0.085, -0.005]) {
      part(hopper, new THREE.BoxGeometry(0.012, 0.175, 0.022), WOOD_DARK, x, 0.83, 0.11);
    }
    part(hopper, new THREE.BoxGeometry(0.07, 0.014, 0.024), BRICK_WARM, -0.045, 0.915, 0.108, 0, 0, -0.08);

    // Open receiving bin under the spout.
    const binZ = 0.02;
    part(hopper, new RoundedBoxGeometry(0.27, 0.03, 0.23, 2, 0.012), WOOD_DARK, 0, 0.025, binZ);
    part(hopper, new THREE.BoxGeometry(0.27, 0.2, 0.03), WOOD, 0, 0.14, binZ + 0.1, 0.02, 0, 0.02);
    part(hopper, new THREE.BoxGeometry(0.27, 0.2, 0.03), WOOD_DARK, 0, 0.14, binZ - 0.1, -0.01, 0, -0.015);
    part(hopper, new THREE.BoxGeometry(0.03, 0.2, 0.23), WOOD, -0.12, 0.14, binZ, 0.015, 0, 0.025);
    part(hopper, new THREE.BoxGeometry(0.03, 0.2, 0.23), WOOD_PALE, 0.12, 0.14, binZ, -0.015, 0, -0.02);
    part(hopper, new THREE.BoxGeometry(0.28, 0.03, 0.035), WOOD_DARK, 0, 0.245, binZ + 0.1, 0.02, 0, 0.02);
    this.hopperBinFlour.position.set(0, 0.19, binZ);
    this.hopperBinFlour.visible = false;
    hopper.add(this.hopperBinFlour);
  }

  private addSignAndLantern(): void {
    // The sign now hangs from a crooked arm braced against the annex roof corner.
    addBeam(this.root, new THREE.Vector3(1.28, DECK_Y + 1.48, -0.03),
      new THREE.Vector3(0.94, DECK_Y + 1.65, 0.37), 0.065, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(1.28, DECK_Y + 1.3, 0.17),
      new THREE.Vector3(1.08, DECK_Y + 1.61, 0.32), 0.045, WOOD_DARK);

    this.signPivot.position.set(1.1, DECK_Y + 1.64, 0.37);
    this.root.add(this.signPivot);
    addRope(this.signPivot, new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(-0.15, -0.09, 0), 0.012);
    addRope(this.signPivot, new THREE.Vector3(0.15, 0, 0), new THREE.Vector3(0.15, -0.09, 0), 0.012);
    part(this.signPivot, new RoundedBoxGeometry(0.49, 0.38, 0.05, 2, 0.022), WOOD_PALE, 0, -0.27, 0);
    part(this.signPivot, new THREE.BoxGeometry(0.51, 0.038, 0.06), WOOD_DARK, 0, -0.085, 0);
    part(this.signPivot, new THREE.BoxGeometry(0.51, 0.038, 0.06), WOOD_DARK, 0, -0.455, 0);
    part(this.signPivot, new THREE.CylinderGeometry(0.108, 0.114, 0.026, 12), PLANK_LIGHT,
      0, -0.27, 0.033, Math.PI / 2, 0, 0);
    const dots = [[-0.041, -0.292], [0.041, -0.292], [-0.013, -0.24], [0.033, -0.24], [0, -0.304]];
    for (const [x, y] of dots) {
      part(this.signPivot, new THREE.CylinderGeometry(0.013, 0.015, 0.012, 6), WOOD_DARK,
        x, y, 0.05, Math.PI / 2, 0, 0);
    }
    part(this.signPivot, new THREE.BoxGeometry(0.2, 0.05, 0.026), WOOD_DARK, 0, -0.27, 0.024, 0, 0, 0.65);

    // Wall lantern left of the taller door, lifted to sit under the roof edge.
    const lanternX = 0.47;
    const lanternY = DECK_Y + 0.58;
    part(this.root, new THREE.BoxGeometry(0.18, 0.038, 0.038), IRON_DARK,
      lanternX, DECK_Y + 0.78, ANNEX_FRONT_Z + 0.065);
    part(this.root, new THREE.BoxGeometry(0.028, 0.14, 0.028), IRON_DARK,
      lanternX, DECK_Y + 0.7, ANNEX_FRONT_Z + 0.125);
    part(this.root, new RoundedBoxGeometry(0.13, 0.17, 0.13, 1, 0.02), WINDOW_GLOW,
      lanternX, lanternY, ANNEX_FRONT_Z + 0.125);
    for (const [x, z] of [[-0.065, -0.065], [0.065, -0.065], [-0.065, 0.065], [0.065, 0.065]]) {
      part(this.root, new THREE.BoxGeometry(0.02, 0.18, 0.02), IRON_DARK,
        lanternX + x, lanternY, ANNEX_FRONT_Z + 0.125 + z);
    }
    part(this.root, new THREE.ConeGeometry(0.095, 0.085, 4), IRON_DARK,
      lanternX, lanternY + 0.12, ANNEX_FRONT_Z + 0.125, 0, Math.PI / 4, 0);
    part(this.root, new THREE.BoxGeometry(0.15, 0.028, 0.15), IRON_DARK,
      lanternX, lanternY - 0.095, ANNEX_FRONT_Z + 0.125);
  }

  private addWorkArea(): THREE.Mesh {
    // Rough baker's table with a trough, rolling pin and a flour mound driven by input stock.
    const table = new THREE.Group();
    table.position.set(0.34, DECK_Y, 0.42);
    table.rotation.y = -0.1;
    this.root.add(table);
    for (const [x, z] of [[-0.18, -0.12], [0.18, -0.12], [-0.18, 0.12], [0.18, 0.12]]) {
      part(table, new THREE.BoxGeometry(0.045, 0.32, 0.045), WOOD_DARK, x, 0.16, z, 0.02, 0, 0.035 * (x > 0 ? 1 : -1));
    }
    part(table, new RoundedBoxGeometry(0.48, 0.06, 0.35, 2, 0.018), WOOD, 0, 0.34, 0, 0.015, 0, -0.02);
    part(table, new THREE.BoxGeometry(0.48, 0.075, 0.04), WOOD_DARK, 0, 0.38, -0.155, 0, 0, -0.01);
    part(table, new THREE.BoxGeometry(0.48, 0.065, 0.04), WOOD_PALE, 0, 0.375, 0.155, 0, 0, 0.025);
    part(table, new THREE.BoxGeometry(0.04, 0.075, 0.32), WOOD_DARK, -0.23, 0.38, 0, 0, 0, -0.025);
    part(table, new THREE.BoxGeometry(0.04, 0.065, 0.32), WOOD_PALE, 0.23, 0.375, 0, 0, 0, 0.03);
    const flour = new THREE.Mesh(TABLE_FLOUR_GEO, FLOUR);
    flour.position.set(-0.025, 0.405, 0.01);
    flour.scale.set(1.45, 0.55, 0.95);
    table.add(flour);
    for (const [x, z, s] of [[0.1, 0.03, 0.9], [0.14, -0.06, 0.72], [0.05, -0.09, 0.8]]) {
      part(table, new THREE.SphereGeometry(0.042, 8, 5), DOUGH, x, 0.402, z, 0, 0, 0).scale.setScalar(s);
    }
    part(table, new THREE.CylinderGeometry(0.028, 0.032, 0.26, 8), WOOD_PALE, 0.02, 0.455, -0.08, 0, 0.2, Math.PI / 2);
    part(table, new THREE.CylinderGeometry(0.015, 0.015, 0.07, 6), WOOD_DARK, 0.155, 0.472, -0.11, 0, 0.2, Math.PI / 2);
    const spareSack = makeFlourSack(3);
    spareSack.scale.setScalar(0.54);
    spareSack.position.set(-0.78, DECK_Y + 0.005, 1.04);
    spareSack.rotation.y = 0.7;
    this.root.add(spareSack);

    // Spilled flour patches on the deck around the baker's station.
    for (const [x, z, sx, sz, rot] of [
      [-0.27, 0.78, 0.18, 0.1, 0.4], [-0.73, 0.61, 0.14, 0.085, -0.2],
      [0.1, 0.98, 0.13, 0.075, 0.7], [0.27, 0.64, 0.1, 0.06, 0.1]
    ]) {
      const patch = part(this.root, new THREE.CylinderGeometry(1, 1.06, 0.008, 10), FLOUR,
        x, DECK_Y + 0.006, z, 0, rot, 0);
      patch.scale.set(sx, 1, sz);
    }

    // Output tray and the hardtack stack at the front-right.
    this.outputRoot.position.set(0.98, DECK_Y + 0.012, 0.8);
    this.outputRoot.rotation.y = -0.12;
    this.root.add(this.outputRoot);
    part(this.outputRoot, new RoundedBoxGeometry(0.66, 0.05, 0.46, 2, 0.02), WOOD_DARK, 0, 0.02, 0);
    part(this.outputRoot, new THREE.BoxGeometry(0.7, 0.035, 0.06), WOOD, 0, 0.04, -0.2);
    this.outputPile.root.position.set(-0.02, 0.05, 0.02);
    this.outputPile.root.scale.setScalar(1.22);
    this.outputRoot.add(this.outputPile.root);

    // Input flour sacks by the left hearth, plus a loose biscuit-shaped flour mark.
    this.inputPile.root.position.set(-1.03, DECK_Y + 0.005, 0.78);
    this.inputPile.root.rotation.y = 0.32;
    this.inputPile.root.scale.setScalar(0.76);
    this.root.add(this.inputPile.root);
    const tray = part(this.root, new RoundedBoxGeometry(0.44, 0.045, 0.38, 2, 0.018), WOOD_DARK,
      -1.04, DECK_Y + 0.012, 0.79, 0, 0.32, 0.02);
    tray.scale.set(1.02, 1, 0.95);

    // A single decorative hardtack resting on the table (the stack at the entrance is the gauge).
    const sample = makeHardtack(2);
    sample.scale.setScalar(0.6);
    sample.position.set(-0.18, 0.39, -0.08);
    sample.rotation.y = 0.4;
    table.add(sample);
    return flour;
  }

  private addSmoke(): void {
    this.smokeGroup.position.copy(SMOKE_ORIGIN);
    this.root.add(this.smokeGroup);
    for (let i = 0; i < PUFF_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xf4efe4 : 0xfffaf0,
        transparent: true, opacity: 0, depthWrite: false
      });
      const puff = new THREE.Mesh(PUFF_GEO, material);
      puff.visible = false;
      this.smokeGroup.add(puff);
      this.puffs.push(puff);
      this.puffMaterials.push(material);
    }

    // Oven-mouth flour dust only appears while the peel slides a batch in or out.
    this.dustGroup.position.set(MOUTH_X, MOUTH_BOTTOM + 0.27, MOUTH_Z + 0.16);
    this.root.add(this.dustGroup);
    for (let i = 0; i < DUST_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xfff8eb, transparent: true, opacity: 0, depthWrite: false
      });
      const puff = new THREE.Mesh(DUST_GEO, material);
      puff.visible = false;
      this.dustGroup.add(puff);
      this.dustPuffs.push(puff);
      this.dustMaterials.push(material);
    }

    // Small flour kick-ups above the table while the baker works the dough.
    for (let i = 0; i < 3; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xf8eedb, transparent: true, opacity: 0, depthWrite: false
      });
      const puff = new THREE.Mesh(WORK_DUST_GEO, material);
      puff.position.set(0.28 + i * 0.055, DECK_Y + 0.52, 0.36 + (i % 2) * 0.06);
      puff.visible = false;
      this.root.add(puff);
      this.tablePuffs.push(puff);
    }
  }

  private addBaker(): void {
    this.baker.root.scale.setScalar(BAKER_SCALE);
    this.root.add(this.baker.root);
    this.resetBakerPose();
  }

  private resetBakerPose(): void {
    const rig = this.baker;
    const L = BAKERY_BAKER_LAYOUT;
    rig.torso.position.set(0, L.hipY, 0);
    rig.torso.rotation.set(0, 0, 0);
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

  private hideBaker(): void {
    this.baker.root.visible = false;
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
    this.baker.root.position.set(x, DECK_Y, z);
    this.baker.root.rotation.set(0, yaw, 0);
  }

  private poseWalk(dt: number): void {
    this.walkPhase += dt * 8.5;
    const s = Math.sin(this.walkPhase);
    const rig = this.baker;
    const L = BAKERY_BAKER_LAYOUT;
    this.resetBakerPose();
    rig.legLeft.rotation.x = s * 0.55;
    rig.legRight.rotation.x = -s * 0.55;
    rig.torso.position.y = L.hipY + Math.abs(s) * 0.013;
    rig.torso.rotation.z = s * 0.085;
    rig.torso.rotation.x = 0.045;
    rig.head.rotation.z = -s * 0.035;
    rig.armLeftUpper.rotation.set(s * 0.55, 0, 0.14);
    rig.armLeftFore.rotation.x = -0.22;
    rig.armRightUpper.rotation.set(-1.02 - s * 0.05, 0, -0.16);
    rig.armRightFore.rotation.x = -0.72;
    rig.tool.rotation.x = 0.08;
    rig.tails.rotation.set(0.1 + Math.abs(s) * 0.12, 0, s * 0.16);
  }

  private poseWork(): void {
    const rig = this.baker;
    const L = BAKERY_BAKER_LAYOUT;
    const t = (this.workElapsed / CYCLE_SEC) % 1;
    const key = sampleWorkKey(t);
    this.resetBakerPose();
    rig.root.position.set(ROUTE_WORK_X, DECK_Y, ROUTE_WORK_Z);
    rig.root.rotation.set(0, ROUTE_WORK_YAW, 0);
    rig.torso.position.y = L.hipY - Math.max(0, key.lean) * 0.035 + Math.sin(t * TAU * 2) * 0.004;
    rig.torso.rotation.set(key.lean, 0, Math.sin(t * TAU * 2) * 0.025);
    rig.head.rotation.set(key.head, 0, -Math.sin(t * TAU) * 0.035);
    rig.armRightUpper.rotation.set(key.armRight, 0, -0.16);
    rig.armRightFore.rotation.x = key.foreRight;
    rig.tool.rotation.x = key.tool;
    rig.armLeftUpper.rotation.set(key.armLeft, 0.16, -0.3);
    rig.armLeftFore.rotation.x = key.foreLeft;
    rig.legLeft.rotation.x = -0.12 - Math.max(0, key.lean) * 0.2;
    rig.legRight.rotation.x = 0.12 + Math.max(0, key.lean) * 0.24;
    rig.tails.rotation.set(0.08 + Math.abs(key.lean) * 0.1, 0, Math.sin(t * TAU) * 0.06);
  }

  private updateBaker(dt: number, working: boolean): void {
    const rig = this.baker;
    switch (this.bakerState) {
      case BakerState.Inside: {
        this.doorOpen = 0;
        this.hideBaker();
        if (working) {
          this.bakerState = BakerState.Opening;
          this.stateElapsed = 0;
        }
        break;
      }
      case BakerState.Opening: {
        this.hideBaker();
        this.stateElapsed += dt;
        this.doorOpen = smooth01(this.stateElapsed / DOOR_SEC);
        if (this.stateElapsed >= DOOR_SEC) {
          this.bakerState = BakerState.WalkingToWork;
          this.stateElapsed = 0;
          this.routeProgress = 0;
          this.walkPhase = 0;
          rig.root.visible = true;
          this.placeOnRoute(0, ROUTE_SEG1_YAW);
          this.poseWalk(0);
        }
        break;
      }
      case BakerState.WalkingToWork: {
        this.doorOpen = 1;
        rig.root.visible = true;
        if (!working) {
          this.bakerState = BakerState.WalkingHome;
          this.stateElapsed = 0;
          break;
        }
        this.stateElapsed += dt;
        this.routeProgress = Math.min(ROUTE_TOTAL, this.routeProgress + dt * WALK_SPEED);
        this.placeOnRoute(
          this.routeProgress,
          this.routeProgress < ROUTE_SEG1 ? ROUTE_SEG1_YAW : ROUTE_SEG2_YAW
        );
        this.poseWalk(dt);
        if (this.routeProgress >= ROUTE_TOTAL) {
          this.bakerState = BakerState.Working;
          this.stateElapsed = 0;
          this.workElapsed = 0;
          this.poseWork();
        }
        break;
      }
      case BakerState.Working: {
        this.doorOpen = 1;
        rig.root.visible = true;
        if (!working) {
          this.bakerState = BakerState.WalkingHome;
          this.stateElapsed = 0;
          break;
        }
        this.stateElapsed += dt;
        this.workElapsed += dt;
        this.poseWork();
        break;
      }
      case BakerState.WalkingHome: {
        this.doorOpen = 1;
        rig.root.visible = true;
        if (working && this.routeProgress > 0.02) {
          this.bakerState = BakerState.WalkingToWork;
          this.stateElapsed = 0;
          break;
        }
        this.stateElapsed += dt;
        this.routeProgress = Math.max(0, this.routeProgress - dt * WALK_SPEED);
        const yaw = (this.routeProgress < ROUTE_SEG1 ? ROUTE_SEG1_YAW : ROUTE_SEG2_YAW) + Math.PI;
        this.placeOnRoute(this.routeProgress, yaw);
        this.poseWalk(dt);
        if (this.routeProgress <= 0) {
          this.bakerState = BakerState.Entering;
          this.stateElapsed = 0;
          this.enterElapsed = 0;
        }
        break;
      }
      case BakerState.Entering: {
        this.doorOpen = 1;
        this.enterElapsed += dt;
        const t = Math.min(1, this.enterElapsed / ENTER_SEC);
        rig.root.visible = t < 0.82;
        rig.root.position.set(ROUTE_DOOR_X, DECK_Y, ROUTE_DOOR_Z - t * 0.26);
        rig.root.rotation.set(0, Math.PI, 0);
        this.poseWalk(dt);
        if (this.enterElapsed >= ENTER_SEC) {
          this.hideBaker();
          this.bakerState = BakerState.Closing;
          this.stateElapsed = 0;
        }
        break;
      }
      case BakerState.Closing: {
        this.hideBaker();
        this.stateElapsed += dt;
        this.doorOpen = 1 - smooth01(this.stateElapsed / DOOR_SEC);
        if (this.stateElapsed >= DOOR_SEC) {
          this.doorOpen = 0;
          this.bakerState = BakerState.Inside;
          this.stateElapsed = 0;
        }
        break;
      }
    }
    this.doorPivot.rotation.y = -DOOR_OPEN_ANGLE * this.doorOpen;
  }

  private updateEffects(working: boolean, dt: number): void {
    const targetHeat = working ? 1 : 0;
    const heatStep = dt * 4.5;
    this.heatLevel += Math.max(-heatStep, Math.min(heatStep, targetHeat - this.heatLevel));
    const heat = this.heatLevel;

    // Annex hopper: the level gauge follows the input buffer; the gate and flour
    // stream open only while the oven actually has a firing cycle and flour to use.
    const gateTarget = working && this.inputFill > 0.0001 ? 1 : 0;
    const gateStep = dt * 6;
    this.gateOpen += Math.max(-gateStep, Math.min(gateStep, gateTarget - this.gateOpen));
    this.hopperGate.position.x = this.gateOpen * HOPPER_GATE_OPEN_X;
    this.hopperStream.visible = this.gateOpen > 0.35;
    if (this.hopperStream.visible) {
      this.hopperStreamMaterial.opacity = 0.68 + Math.sin(this.windPhase * 17) * 0.14;
    }

    const dustWindow = this.bakerState === BakerState.Working
      ? ((this.workElapsed / CYCLE_SEC) % 1) : -1;
    const dustActive = working && dustWindow >= 0.37 && dustWindow <= 0.66;
    const dustT = dustActive ? (dustWindow - 0.37) / 0.29 : 0;

    // Chimney flour/steam puffs exist only while the oven is firing; in idle the
    // chimney is completely clear.
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      if (!working) {
        puff.visible = false;
        this.puffMaterials[i].opacity = 0;
        continue;
      }
      const t = (this.puffPhase + i / this.puffs.length) % 1;
      if (t > 0.94) {
        puff.visible = false;
        this.puffMaterials[i].opacity = 0;
        continue;
      }
      puff.visible = true;
      const drift = t * t;
      puff.position.set(
        Math.sin(i * 2.1 + t * 4.4) * 0.1 * t + drift * 0.32,
        t * 0.94,
        Math.cos(i * 1.7 + t * 3.8) * 0.075 * t + drift * 0.18
      );
      puff.rotation.set(i * 0.6 + t * 0.8, i * 1.1, t * 0.5);
      const scale = 0.32 + t * 1.42;
      puff.scale.set(scale * 1.05, scale * 0.9, scale);
      const fade = Math.min(1, t / 0.12) * Math.min(1, (0.94 - t) / 0.34);
      this.puffMaterials[i].opacity = fade * 0.82;
    }

    for (let i = 0; i < this.dustPuffs.length; i++) {
      const puff = this.dustPuffs[i];
      if (!dustActive) {
        puff.visible = false;
        continue;
      }
      const t = (dustT * 1.45 + i / this.dustPuffs.length) % 1;
      puff.visible = t < 0.86;
      const side = (i % 2 === 0 ? 1 : -1);
      puff.position.set(
        Math.sin(i * 2.4 + t * 3.2) * 0.12 + side * 0.05 * t,
        t * 0.28 - t * t * 0.05,
        0.05 + t * 0.28
      );
      puff.scale.setScalar(0.45 + t * 1.15);
      this.dustMaterials[i].opacity = 0.62 * (1 - t);
    }

    for (let i = 0; i < this.tablePuffs.length; i++) {
      const puff = this.tablePuffs[i];
      const active = working && this.bakerState === BakerState.Working &&
        dustWindow >= 0.03 && dustWindow <= 0.25;
      if (!active) {
        puff.visible = false;
        continue;
      }
      const local = (dustWindow - 0.03) / 0.22;
      const t = (local * 1.3 + i / this.tablePuffs.length) % 1;
      puff.visible = true;
      puff.position.y = DECK_Y + 0.47 + t * 0.2;
      puff.scale.setScalar(0.45 + t * 1.1);
      const material = puff.material as THREE.MeshBasicMaterial;
      const phase = (local * 1.3 + i / this.tablePuffs.length) % 1;
      material.opacity = 0.45 * (phase < 0.86 ? 1 - phase : 0);
    }

    // Swaying sign and the little door hatch rattle.
    const sway = working ? 1.25 : 0.75;
    this.signPivot.rotation.z = Math.sin(this.windPhase * 1.7) * 0.07 * sway
      + Math.sin(this.windPhase * 3.3 + 0.7) * 0.025 * sway;
    this.signPivot.rotation.x = Math.sin(this.windPhase * 1.15 + 0.4) * 0.045;
    this.hatchPivot.rotation.x = -1.02 + (working ? Math.sin(this.firePhase * 7.6) * 0.018 : 0);

    // The oven is properly cold in idle: no embers, no glow plane and no fire light.
    const flicker = Math.sin(this.firePhase * 5.2) * 0.5 + Math.sin(this.firePhase * 9.1 + 1.3) * 0.25;
    if (heat > 0.002) {
      this.glowMaterial.color.setHex(0xffb347);
      this.glowMaterial.emissiveIntensity = (1.35 + flicker * 0.24) * heat;
      this.coalGlowMaterial.color.setHex(0xff8a2b);
      this.coalGlowMaterial.emissiveIntensity = 1.3 * heat;
      this.glowLight.intensity = (2.3 + flicker * 0.35) * heat;
    } else {
      this.glowMaterial.color.setHex(0x24150e);
      this.glowMaterial.emissiveIntensity = 0;
      this.coalGlowMaterial.color.setHex(0x2a1c16);
      this.coalGlowMaterial.emissiveIntensity = 0;
      this.glowLight.intensity = 0;
    }
    WINDOW_GLOW.emissiveIntensity = 0.95 + Math.sin(this.windPhase * 1.1) * 0.06;
  }

  public sync(building: Building): void {
    const inputFill = Math.min(1, Math.max(0, building.getInputFill()));
    const outputFill = Math.min(1, Math.max(0, building.getOutputFill()));
    this.inputFill = inputFill;
    this.inputPile.setCount(Math.round(inputFill * INPUT_MAX));
    this.outputPile.setCount(Math.round(outputFill * OUTPUT_MAX));
    this.tableFlour.visible = inputFill > 0;
    const mound = 0.35 + inputFill * 0.65;
    this.tableFlour.scale.set(1.45 * (0.6 + inputFill * 0.4), 0.55 * mound, 0.95 * (0.65 + inputFill * 0.35));
    this.hopperLevel.visible = inputFill > 0;
    this.hopperLevel.scale.set(1, Math.max(0.06, inputFill), 1);
    this.hopperBinFlour.visible = inputFill > 0;
    this.hopperBinFlour.scale.set(
      0.95 * (0.7 + inputFill * 0.3),
      0.45 + inputFill * 0.35,
      0.78 * (0.7 + inputFill * 0.3)
    );
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsedTicks = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    const dt = Math.min(0.25, elapsedTicks * 0.1);
    this.windPhase += dt;
    this.firePhase += dt * (working ? 2.4 : 0);
    this.puffPhase += dt * (working ? 0.48 : 0);
    this.updateBaker(dt, working);
    this.updateEffects(working, dt);
  }
}

export function createBakeryModel(): BakeryModel {
  return new BakeryModel();
}
