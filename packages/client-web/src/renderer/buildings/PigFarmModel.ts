import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BONE, CANVAS, CANVAS_DARK, IRON, IRON_LIGHT, PLANK, PLANK_LIGHT, ROPE, SCARLET, STRAW,
  STRAW_DARK, STONE, STONE_DARK, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck,
  addRope, disableShadows, enableShadows, makeBarrel, part, standardMaterial
} from "./BuildingParts";
import { PIG_DARK, PIG_PINK, PIG_SPOTTED, createPigFigure } from "./PigFigure";
import { PigHerd } from "./PigFarmHerd";
import {
  PIG_PIRATE_LAYOUT, PigFarmPirateRig, createPigFarmPirateRig
} from "./PigFarmPirate";

const INPUT_MAX = getBuildingDef(BuildingType.PigFarm).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.PigFarm).outputBufferMax;
const DECK_Y = 0.1;

// A full farmhouse fills the front (south) half of the 4x4 plot; the pen is its backyard.
const HOUSE_X = 0;
const HOUSE_Z = 1.03;
const HOUSE_W = 2.76;
const HOUSE_D = 1.5;
const HOUSE_FRONT_Z = HOUSE_Z + HOUSE_D * 0.5;
const HOUSE_BACK_Z = HOUSE_Z - HOUSE_D * 0.5;
const PLINTH_H = 0.22;
const WALL_BASE = DECK_Y + PLINTH_H;
const WALL_TOP = DECK_Y + 1.32;
const ROOF_RISE = 0.78;
const RIDGE_Y = WALL_TOP + ROOF_RISE;
const ROOF_ANGLE = Math.atan(ROOF_RISE / (HOUSE_W * 0.5));
const ROOF_TAN = Math.tan(ROOF_ANGLE);
const FRONT_DOOR_W = 0.46;
const FRONT_DOOR_H = 0.82;
const BACK_DOOR_W = 0.4;
const BACK_DOOR_H = 0.78;
const BACK_DOOR_X = -0.55;
const BACK_DOOR_HINGE_X = BACK_DOOR_X - BACK_DOOR_W * 0.5;
const DOOR_OPEN_ANGLE = 1.14;
const CHIMNEY_X = 0.78;
const CHIMNEY_Z = 0.55;
const SMOKE_ORIGIN = new THREE.Vector3(CHIMNEY_X - 0.13, 2.82, CHIMNEY_Z - 0.02);

// Backyard: mud wallow in the middle, trough on the west fence, loading pen in the east corner.
const CHEST_X = -1.05;
const CHEST_Z = 0.03;
const CHEST_TOP_Y = 0.29;
const TROUGH_X = -1.42;
const TROUGH_Z = -0.55;
const TROUGH_TOP_Y = 0.36;
const HULL_X = 0.1;
const HULL_Z = -1.6;
const HULL_LEN = 1.35;
const HULL_RAD_Z = 0.29;
const HULL_RAD_Y = 0.58;
const MAST_X = 1.55;
const MAST_Z = -1.58;
const MAST_HEIGHT = 2.6;

// Swineherd route: rear door -> feed chest -> around the wallow -> pour, then back to the house.
const DOOR_THRESHOLD = { x: BACK_DOOR_X, z: -0.06 };
const CHEST_SPOT = { x: -1.02, z: -0.25 };
const CORRIDOR_SOUTH = { x: -0.55, z: -0.28 };
const CORRIDOR_NORTH = { x: -0.55, z: -1.1 };
const POUR_SPOT = { x: -1.18, z: -1.12 };
const POUR_YAW = Math.atan2(TROUGH_X - POUR_SPOT.x, TROUGH_Z - POUR_SPOT.z);
const FARMER_SCALE = 0.94;
const WALK_SPEED = 0.92;
const DOOR_SEC = 0.26;
const ENTER_SEC = 0.26;
const SCOOP_SEC = 0.85;
const POUR_SEC = 1.15;

const PLASTER = standardMaterial(0xd6bd93, 0.93, 0.01, true);
const PLASTER_PATCH = standardMaterial(0xb99a73, 0.95, 0.01, true);
const PLASTER_PALE = standardMaterial(0xe2cda6, 0.92, 0.01, true);
const BRICK = standardMaterial(0xa9583c, 0.9, 0.02, true);
const BRICK_DARK = standardMaterial(0x7f3f2d, 0.93, 0.02, true);
const IRON_DARK = standardMaterial(0x334155, 0.5, 0.55, false, true);
const MUD = standardMaterial(0x6b4a2f, 0.96, 0.01, true);
const MUD_LIGHT = standardMaterial(0x805b3c, 0.95, 0.01, true);
const WET_MUD = standardMaterial(0x4a3222, 0.62, 0.02, true);
const DARK_INNER = standardMaterial(0x17110d, 0.98, 0.0);
const GRAIN = standardMaterial(0xe7bf55, 0.88, 0.0, true);
const BURLAP = standardMaterial(0xc4a36b, 0.95, 0.01, true);
const BURLAP_DARK = standardMaterial(0xa78552, 0.95, 0.01, true);
const WINDOW_GLOW = WINDOW_LIT.clone();
const FLAG_BLACK = new THREE.MeshStandardMaterial({
  color: 0x231f1c, roughness: 0.93, metalness: 0.01, side: THREE.DoubleSide
});
const BOARD_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.02);
const DOME_GEO = new THREE.SphereGeometry(1, 10, 6);
const MUD_GEO = new THREE.CylinderGeometry(1, 1.08, 1, 12);
const BUCKET_STREAM_GEO = new THREE.CylinderGeometry(0.016, 0.028, 0.18, 6);
const GRAIN_BIT_GEO = new THREE.SphereGeometry(0.018, 5, 4);
const SMOKE_PUFF_GEO = new THREE.IcosahedronGeometry(0.1, 1);

interface ActorPoint { readonly x: number; readonly z: number; }

enum FarmerState {
  Inside, Opening, ToChest, Scooping, ToTrough, Pouring, Returning, Entering, Closing
}

function smooth01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function lerpAngle(a: number, b: number, t: number): number {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
}

function hullPoint(angle: number, x: number): THREE.Vector3 {
  return new THREE.Vector3(
    x, DECK_Y + 0.055 + Math.sin(angle) * HULL_RAD_Y, HULL_Z + Math.cos(angle) * HULL_RAD_Z
  );
}

function makeGableGeometry(halfW: number, rise: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function makeFlagCloth(width: number, tattered: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-width, 0.012);
  if (tattered) {
    shape.lineTo(-width + 0.02, -0.12);
    shape.lineTo(-width - 0.04, -0.22);
    shape.lineTo(-width + 0.015, -0.34);
    shape.lineTo(-width - 0.06, -0.44);
    shape.lineTo(-width + 0.035, -0.55);
  } else {
    shape.lineTo(-width, -0.18);
    shape.lineTo(-width + 0.018, -0.3);
    shape.lineTo(-width - 0.015, -0.41);
    shape.lineTo(-width, -0.55);
  }
  shape.lineTo(0, -0.56);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function makeJollyRogerEmblem(): THREE.Group {
  const group = new THREE.Group();
  for (const tilt of [-0.72, 0.72]) {
    part(group, new RoundedBoxGeometry(0.3, 0.042, 0.022, 1, 0.012), BONE,
      0, 0.0, -0.01, 0, 0, tilt);
  }
  const skull = part(group, new THREE.SphereGeometry(0.083, 10, 8), BONE,
    0, 0.035, 0.006, 0, 0, 0);
  skull.scale.set(1, 1.06, 0.34);
  part(group, new RoundedBoxGeometry(0.088, 0.068, 0.03, 1, 0.016), BONE, 0, -0.048, 0.006);
  for (const side of [-1, 1]) {
    const socket = part(group, new THREE.SphereGeometry(0.023, 7, 5), DARK_INNER,
      side * 0.031, 0.042, 0.031, 0, 0, 0);
    socket.scale.set(1, 1.1, 0.35);
    part(group, new THREE.SphereGeometry(0.009, 5, 4), DARK_INNER,
      side * 0.018, -0.056, 0.025);
  }
  const nose = part(group, new THREE.ConeGeometry(0.015, 0.028, 4), DARK_INNER,
    0, 0.004, 0.032, Math.PI, 0, 0);
  nose.scale.set(1, 1, 0.4);
  return group;
}

/**
 * PigFarm (4x4): a proper crooked farmhouse fills the front half of the plot,
 * with plaster walls, timber framing, warm windows, a porch, a steep patched
 * gable roof and a smoking brick chimney. The bandana pigs live in the fenced
 * backyard behind it: mud wallow, trough, grain chest, upturned hull and a
 * broken mast flying a huge Jolly Roger. The swineherd emerges through the rear
 * door, carries a bucket of grain to the trough while the Workshop runs, and
 * retreats into the house in idle; piglets in the loading pen follow the output.
 */
export class PigFarmModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly herd = new PigHerd();
  private readonly troughGrain = new THREE.Mesh(DOME_GEO, GRAIN);
  private readonly chestGrain = new THREE.Mesh(DOME_GEO, GRAIN);
  private readonly doorPivot = new THREE.Group();
  private readonly signPivot = new THREE.Group();
  private readonly flagPivot = new THREE.Group();
  private readonly flagPanels: THREE.Group[] = [];
  private readonly mast = new THREE.Group();
  private readonly chimney = new THREE.Group();
  private readonly smokeGroup = new THREE.Group();
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly smokeMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly outputRoot = new THREE.Group();
  private readonly outputPigs: THREE.Group[] = [];
  private readonly outputBase: THREE.Vector3[] = [];
  private readonly farmer: PigFarmPirateRig = createPigFarmPirateRig();
  private readonly pourFx = new THREE.Group();
  private readonly pourStream = new THREE.Mesh(BUCKET_STREAM_GEO, GRAIN);
  private readonly grainBits: THREE.Mesh[] = [];

  private lastTime: number | null = null;
  private windPhase = 0;
  private smokePhase = 0;
  private inputFill = 0;

  private farmerState = FarmerState.Inside;
  private stateElapsed = 0;
  private route: readonly ActorPoint[] = [];
  private routeIndex = 0;
  private farmerX = DOOR_THRESHOLD.x;
  private farmerZ = DOOR_THRESHOLD.z - 0.06;
  private heading = Math.PI;
  private walkPhase = 0;
  private workPhase = 0;
  private doorOpen = 0;
  private bucketFull = false;
  private pourActive = false;

  public constructor() {
    addCrookedDeck(this.root, 11, WOOD_DARK, WOOD, 3.72, 3.72);
    this.addHouse();
    this.addHouseProps();
    this.addSmoke();
    this.addMudWallows();
    this.addBackHull();
    this.addYardFences();
    this.addTrough();
    this.addFeedChest();
    this.addOutputPen();
    this.addMastAndFlag();
    this.addStrawAndDebris();
    this.addFarmer();
    this.addPourFx();

    this.root.add(this.herd.root);
    this.root.add(this.outputRoot);
    this.root.add(this.pourFx);
    this.root.add(this.smokeGroup);

    enableShadows(this.root);
    disableShadows(this.herd.root);
    disableShadows(this.doorPivot);
    disableShadows(this.signPivot);
    disableShadows(this.flagPivot);
    disableShadows(this.farmer.root);
    disableShadows(this.outputRoot);
    disableShadows(this.troughGrain);
    disableShadows(this.chestGrain);
    disableShadows(this.pourFx);
    disableShadows(this.smokeGroup);
    this.signPivot.rotation.x = 0;
  }

  // --- Farmhouse (front/south half of the plot) ---

  private addHouse(): void {
    const halfW = HOUSE_W * 0.5;
    const plinthCY = DECK_Y + PLINTH_H * 0.5;
    const upperH = WALL_TOP - WALL_BASE;
    const wallCY = WALL_BASE + upperH * 0.5;

    // Stone footing walls and scattered ballast stones around the farmhouse.
    part(this.root, BOARD_GEO, STONE_DARK, HOUSE_X, plinthCY, HOUSE_FRONT_Z, 0.006, 0, 0.006)
      .scale.set(HOUSE_W + 0.06, PLINTH_H, 0.13);
    part(this.root, BOARD_GEO, STONE_DARK, HOUSE_X, plinthCY, HOUSE_BACK_Z, 0.004, 0, -0.006)
      .scale.set(HOUSE_W + 0.06, PLINTH_H, 0.13);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, STONE, side * halfW, plinthCY, HOUSE_Z, 0.005, 0, side * 0.01)
        .scale.set(0.13, PLINTH_H, HOUSE_D);
    }
    const stones: readonly (readonly [number, number, number, number, number])[] = [
      [-1.28, HOUSE_FRONT_Z + 0.075, 0.24, 0.085, 0.08], [-0.48, HOUSE_FRONT_Z + 0.08, 0.19, 0.07, -0.06],
      [0.42, HOUSE_FRONT_Z + 0.075, 0.22, 0.08, 0.05], [1.14, HOUSE_FRONT_Z + 0.075, 0.21, 0.07, -0.09],
      [-1.42, 0.72, 0.21, 0.075, 0.06], [-1.42, 1.42, 0.24, 0.085, -0.05],
      [1.42, 0.62, 0.2, 0.07, 0.07], [1.42, 1.34, 0.19, 0.065, -0.04]
    ];
    for (let i = 0; i < stones.length; i++) {
      const [x, z, w, h, ry] = stones[i];
      const sx = Math.abs(x) > halfW ? 0.085 : w;
      const sz = Math.abs(x) > halfW ? w : 0.085;
      part(this.root, new RoundedBoxGeometry(sx, h, sz, 1, 0.02),
        i % 2 === 0 ? STONE : STONE_DARK, x, DECK_Y + h * 0.34, z,
        0.02 * (i % 2), ry, 0.025 * ((i % 3) - 1));
    }

    // Plastered upper walls. The front wall is solid; the rear wall has a dark rear doorway.
    part(this.root, BOARD_GEO, PLASTER, HOUSE_X, wallCY, HOUSE_FRONT_Z, 0.006, 0, -0.006)
      .scale.set(HOUSE_W, upperH, 0.085);
    const backLeft = HOUSE_X - halfW;
    const backRight = HOUSE_X + halfW;
    const doorLeft = BACK_DOOR_X - BACK_DOOR_W * 0.5;
    const doorRight = BACK_DOOR_X + BACK_DOOR_W * 0.5;
    const openingTop = DECK_Y + BACK_DOOR_H + 0.035;
    const leftW = doorLeft - backLeft;
    part(this.root, BOARD_GEO, PLASTER, backLeft + leftW * 0.5, wallCY, HOUSE_BACK_Z, 0.006, 0, 0.008)
      .scale.set(leftW, upperH, 0.085);
    const rightW = backRight - doorRight;
    part(this.root, BOARD_GEO, PLASTER_PALE, doorRight + rightW * 0.5, wallCY, HOUSE_BACK_Z, 0.004, 0, -0.006)
      .scale.set(rightW, upperH, 0.085);
    const topH = WALL_TOP - openingTop;
    part(this.root, BOARD_GEO, PLASTER, BACK_DOOR_X, openingTop + topH * 0.5, HOUSE_BACK_Z, 0.006, 0, 0)
      .scale.set(BACK_DOOR_W + 0.02, topH, 0.085);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, PLASTER, side * halfW, wallCY, HOUSE_Z, 0.006, 0, side * 0.007)
        .scale.set(0.085, upperH, HOUSE_D);
    }

    // Plaster repairs, timber frame, corner posts and cross-braces.
    const patches: readonly (readonly [number, number, number, number, number])[] = [
      [-0.95, 1.1, HOUSE_FRONT_Z + 0.048, 0.24, 0.16],
      [1.12, 0.58, HOUSE_FRONT_Z + 0.048, 0.2, 0.23],
      [0.76, 0.92, HOUSE_BACK_Z - 0.048, 0.22, 0.18],
      [-1.14, 0.64, HOUSE_BACK_Z - 0.048, 0.17, 0.2],
      [halfW + 0.048, 0.66, 1.42, 0.25, 0.2]
    ];
    for (let i = 0; i < patches.length; i++) {
      const [x, y, z, w, h] = patches[i];
      const onSide = Math.abs(x) > halfW;
      part(this.root, BOARD_GEO, i % 2 === 0 ? PLASTER_PATCH : PLASTER_PALE,
        x, y, z, 0.02, onSide ? Math.PI / 2 : 0, 0.04).scale.set(w, h, 0.025);
    }
    for (const [x, z, tilt] of [
      [-halfW + 0.02, HOUSE_FRONT_Z, 0.035], [halfW - 0.02, HOUSE_FRONT_Z, -0.025],
      [-halfW + 0.015, HOUSE_BACK_Z, -0.03], [halfW - 0.015, HOUSE_BACK_Z, 0.03]
    ]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x, WALL_BASE + upperH * 0.5, z, 0.012, 0, tilt)
        .scale.set(0.12, upperH + 0.08, 0.12);
    }
    // Front uprights flanking the door and windows, plus top/sill plates.
    for (const x of [-0.58, 0.58, -halfW + 0.02, halfW - 0.02]) {
      part(this.root, BOARD_GEO, WOOD, x, WALL_BASE + upperH * 0.5, HOUSE_FRONT_Z + 0.045, 0.01, 0, 0.015 * Math.sign(x))
        .scale.set(0.075, upperH + 0.02, 0.075);
    }
    for (const z of [HOUSE_FRONT_Z + 0.045, HOUSE_BACK_Z - 0.045]) {
      part(this.root, BOARD_GEO, WOOD_DARK, HOUSE_X, WALL_TOP + 0.01, z, 0.015, 0, -0.008)
        .scale.set(HOUSE_W + 0.1, 0.085, 0.11);
      part(this.root, BOARD_GEO, WOOD_DARK, HOUSE_X, WALL_BASE + 0.01, z, 0.012, 0, 0.004)
        .scale.set(HOUSE_W + 0.06, 0.065, 0.09);
    }
    for (const side of [-1, 1]) {
      const x = side * (halfW + 0.05);
      part(this.root, BOARD_GEO, WOOD_DARK, x, WALL_TOP + 0.01, HOUSE_Z, 0.01, 0, 0.01 * side)
        .scale.set(0.085, 0.08, HOUSE_D + 0.06);
      addBeam(this.root, new THREE.Vector3(x, WALL_BASE + 0.1, HOUSE_FRONT_Z - 0.12),
        new THREE.Vector3(x, WALL_TOP - 0.08, HOUSE_BACK_Z + 0.12), 0.06, WOOD);
      addBeam(this.root, new THREE.Vector3(x, WALL_TOP - 0.08, HOUSE_FRONT_Z - 0.12),
        new THREE.Vector3(x, WALL_BASE + 0.1, HOUSE_BACK_Z + 0.12), 0.06, WOOD);
      part(this.root, BOARD_GEO, WOOD, x, WALL_BASE + upperH * 0.5, HOUSE_Z, 0.005, 0, 0)
        .scale.set(0.07, upperH, 0.085);
    }
    for (const side of [-1, 1]) {
      addBeam(this.root, new THREE.Vector3(side * (halfW - 0.12), WALL_BASE + 0.11, HOUSE_FRONT_Z + 0.075),
        new THREE.Vector3(side * 0.64, WALL_TOP - 0.09, HOUSE_FRONT_Z + 0.075), 0.052, WOOD);
    }

    this.addFrontDoor();
    this.addFrontWindow(-0.88, 0.78);
    this.addFrontWindow(0.88, 0.78);
    this.addSideWindow();
    this.addRearEntrance(openingTop);
    this.addRearWindow();
    this.addPorch();
    this.addGables();
    this.addRoof();
    this.addChimney();
  }

  private addFrontDoor(): void {
    const z = HOUSE_FRONT_Z + 0.06;
    const top = DECK_Y + FRONT_DOOR_H;
    // Dark recess behind the leaf and heavy crooked door frame.
    part(this.root, new THREE.BoxGeometry(FRONT_DOOR_W + 0.05, FRONT_DOOR_H + 0.04, 0.03), DARK_INNER,
      HOUSE_X, DECK_Y + FRONT_DOOR_H * 0.5, HOUSE_FRONT_Z + 0.052);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK,
        side * (FRONT_DOOR_W * 0.5 + 0.035), DECK_Y + FRONT_DOOR_H * 0.5 + 0.01, HOUSE_FRONT_Z + 0.085,
        0.01, 0, side * 0.02).scale.set(0.075, FRONT_DOOR_H + 0.12, 0.095);
    }
    part(this.root, BOARD_GEO, WOOD_DARK, HOUSE_X, top + 0.055, HOUSE_FRONT_Z + 0.085, 0.015, 0, -0.025)
      .scale.set(FRONT_DOOR_W + 0.2, 0.09, 0.105);
    // Three worn vertical planks.
    for (let i = 0; i < 3; i++) {
      const leaf = part(this.root, BOARD_GEO, i === 1 ? WOOD_PALE : WOOD,
        (i - 1) * FRONT_DOOR_W * 0.32, DECK_Y + FRONT_DOOR_H * 0.5 + 0.01, z + 0.02 + i * 0.003,
        0.008, 0, 0.018 * (i - 1));
      leaf.scale.set(FRONT_DOOR_W * 0.34, FRONT_DOOR_H - 0.015, 0.055);
    }
    for (const y of [DECK_Y + 0.2, top - 0.16]) {
      part(this.root, new THREE.BoxGeometry(0.3, 0.042, 0.03), IRON_DARK,
        -0.055, y, z + 0.062, 0, 0, 0.03);
    }
    part(this.root, new THREE.TorusGeometry(0.042, 0.012, 5, 10), IRON_LIGHT,
      0.14, DECK_Y + FRONT_DOOR_H * 0.52, z + 0.07, 0, 0, 0);
    part(this.root, new THREE.BoxGeometry(0.09, 0.075, 0.024), SCARLET,
      0.02, DECK_Y + 0.63, z + 0.05, 0, 0, 0.2).scale.set(1, 0.9, 1);
    // Worn threshold stone.
    part(this.root, BOARD_GEO, STONE, HOUSE_X, DECK_Y + 0.025, HOUSE_FRONT_Z + 0.11, 0.01, 0, 0.01)
      .scale.set(0.68, 0.055, 0.17);
  }

  private addFrontWindow(x: number, y: number): void {
    const z = HOUSE_FRONT_Z + 0.055;
    const w = 0.34;
    const h = 0.36;
    // Warm pane, heavy frame, mullions and shutters.
    part(this.root, new THREE.BoxGeometry(w, h, 0.035), WINDOW_GLOW, x, y, z + 0.03);
    part(this.root, BOARD_GEO, WOOD_DARK, x, y + h * 0.5 + 0.035, z + 0.055, 0.02, 0, 0)
      .scale.set(w + 0.14, 0.065, 0.075);
    part(this.root, BOARD_GEO, WOOD_DARK, x, y - h * 0.5 - 0.035, z + 0.07, 0.02, 0, 0.02)
      .scale.set(w + 0.16, 0.07, 0.1);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x + side * (w * 0.5 + 0.035), y, z + 0.05, 0.01, 0, 0)
        .scale.set(0.065, h + 0.08, 0.075);
      part(this.root, BOARD_GEO, side < 0 ? SCARLET : WOOD_PALE,
        x + side * (w * 0.5 + 0.145), y, z + 0.09, 0.02, side * 0.2, 0.025 * side)
        .scale.set(0.14, h + 0.06, 0.035);
    }
    part(this.root, new THREE.BoxGeometry(0.028, h, 0.03), WOOD_DARK, x, y, z + 0.062);
    part(this.root, new THREE.BoxGeometry(w, 0.028, 0.03), WOOD_DARK, x, y + 0.015, z + 0.062);
    // Flower box under the sill.
    part(this.root, BOARD_GEO, WOOD, x, y - h * 0.5 - 0.105, z + 0.105, 0.03, 0, 0.02)
      .scale.set(w + 0.13, 0.09, 0.1);
    for (let i = 0; i < 4; i++) {
      part(this.root, new THREE.IcosahedronGeometry(0.03, 0), i % 2 === 0 ? STRAW : STRAW_DARK,
        x - 0.09 + i * 0.06, y - h * 0.5 - 0.055, z + 0.105, 0.2, i, 0);
      part(this.root, new THREE.SphereGeometry(0.022, 5, 4), i % 2 === 0 ? SCARLET : WINDOW_GLOW,
        x - 0.09 + i * 0.06, y - h * 0.5 - 0.03, z + 0.115);
    }
  }

  private addSideWindow(): void {
    const x = HOUSE_W * 0.5 + 0.055;
    const y = 0.8;
    const z = 0.82;
    part(this.root, new THREE.BoxGeometry(0.035, 0.35, 0.34), WINDOW_GLOW, x + 0.02, y, z);
    part(this.root, BOARD_GEO, WOOD_DARK, x + 0.045, y + 0.21, z, 0, 0, 0)
      .scale.set(0.075, 0.065, 0.46);
    part(this.root, BOARD_GEO, WOOD_DARK, x + 0.065, y - 0.21, z, 0, 0, 0.02)
      .scale.set(0.1, 0.07, 0.48);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x + 0.045, y, z + side * 0.195, 0, 0, 0)
        .scale.set(0.075, 0.42, 0.06);
      part(this.root, BOARD_GEO, side < 0 ? WOOD_PALE : SCARLET, x + 0.085, y, z + side * 0.29, 0, 0, 0.02 * side)
        .scale.set(0.035, 0.42, 0.14);
    }
    part(this.root, new THREE.BoxGeometry(0.035, 0.35, 0.028), WOOD_DARK, x + 0.055, y, z);
    part(this.root, new THREE.BoxGeometry(0.035, 0.028, 0.34), WOOD_DARK, x + 0.055, y + 0.015, z);
  }

  private addRearEntrance(openingTop: number): void {
    const z = HOUSE_BACK_Z - 0.095;
    part(this.root, new THREE.BoxGeometry(BACK_DOOR_W + 0.03, DECK_Y + BACK_DOOR_H + 0.02, 0.02), DARK_INNER,
      BACK_DOOR_X, DECK_Y + BACK_DOOR_H * 0.5 + 0.005, HOUSE_BACK_Z - 0.08);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK,
        BACK_DOOR_X + side * (BACK_DOOR_W * 0.5 + 0.035), DECK_Y + BACK_DOOR_H * 0.52, z,
        0.015, 0, side * 0.02).scale.set(0.065, BACK_DOOR_H + 0.13, 0.09);
    }
    part(this.root, BOARD_GEO, WOOD_DARK, BACK_DOOR_X, openingTop - 0.035, z, 0.012, 0, -0.02)
      .scale.set(BACK_DOOR_W + 0.19, 0.08, 0.1);

    // Rear door leaf hinged on its west jamb; opens outward into the backyard.
    this.doorPivot.position.set(BACK_DOOR_HINGE_X, DECK_Y + 0.008, HOUSE_BACK_Z - 0.125);
    this.root.add(this.doorPivot);
    for (let i = 0; i < 3; i++) {
      const leaf = part(this.doorPivot, BOARD_GEO, i === 1 ? WOOD_PALE : WOOD,
        BACK_DOOR_W * (0.17 + i * 0.33), BACK_DOOR_H * 0.5, 0.015 + i * 0.004,
        0.012, 0, 0.022 * (i - 1));
      leaf.scale.set(BACK_DOOR_W * 0.31, BACK_DOOR_H - 0.012, 0.05);
    }
    for (const y of [0.16, 0.58]) {
      part(this.doorPivot, new THREE.BoxGeometry(0.25, 0.038, 0.028), IRON_DARK,
        0.14, y, 0.06, 0, 0, 0.03);
    }
    part(this.doorPivot, new THREE.TorusGeometry(0.034, 0.011, 5, 9), IRON_LIGHT,
      BACK_DOOR_W - 0.08, BACK_DOOR_H * 0.52, 0.075);
    // Stone step into the yard.
    part(this.root, BOARD_GEO, STONE, BACK_DOOR_X, DECK_Y + 0.03, HOUSE_BACK_Z - 0.16, 0.01, 0, 0.012)
      .scale.set(0.58, 0.06, 0.2);
  }

  private addRearWindow(): void {
    const x = 0.62;
    const y = 0.82;
    const z = HOUSE_BACK_Z - 0.055;
    part(this.root, new THREE.BoxGeometry(0.34, 0.36, 0.035), WINDOW_GLOW, x, y, z - 0.03);
    part(this.root, BOARD_GEO, WOOD_DARK, x, y + 0.21, z - 0.05, 0.01, 0, 0)
      .scale.set(0.47, 0.065, 0.075);
    part(this.root, BOARD_GEO, WOOD_DARK, x, y - 0.21, z - 0.065, 0.01, 0, 0.02)
      .scale.set(0.49, 0.07, 0.1);
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x + side * 0.205, y, z - 0.045, 0, 0, 0)
        .scale.set(0.065, 0.44, 0.075);
      part(this.root, BOARD_GEO, side < 0 ? WOOD_PALE : SCARLET, x + side * 0.31, y, z - 0.08, 0, 0, 0.02 * side)
        .scale.set(0.14, 0.4, 0.035);
    }
    part(this.root, new THREE.BoxGeometry(0.028, 0.36, 0.03), WOOD_DARK, x, y, z - 0.06);
    part(this.root, new THREE.BoxGeometry(0.34, 0.028, 0.03), WOOD_DARK, x, y + 0.015, z - 0.06);
  }

  private addPorch(): void {
    const beamY = 1.27;
    const postZ = 1.93;
    for (const side of [-1, 1]) {
      part(this.root, BOARD_GEO, WOOD_DARK, side * 0.56, DECK_Y + (beamY - DECK_Y) * 0.5, postZ,
        0.01, 0, side * 0.03).scale.set(0.085, beamY - DECK_Y + 0.05, 0.085);
      addBeam(this.root, new THREE.Vector3(side * 0.56, beamY - 0.02, postZ),
        new THREE.Vector3(side * 0.63, beamY + 0.2, HOUSE_FRONT_Z + 0.04), 0.055, WOOD_DARK);
    }
    part(this.root, BOARD_GEO, WOOD_DARK, 0, beamY, postZ, 0.012, 0, -0.02)
      .scale.set(1.36, 0.075, 0.095);
    // Small sagging porch roof, a patchwork of canvas and planks.
    const porchRoof = new THREE.Group();
    porchRoof.position.set(0, 1.36, 1.83);
    porchRoof.rotation.x = 0.3;
    this.root.add(porchRoof);
    const widths = [0.3, 0.3, 0.3, 0.3];
    for (let i = 0; i < widths.length; i++) {
      const board = part(porchRoof, BOARD_GEO, i === 1 ? CANVAS_DARK : i === 2 ? WOOD : PLANK,
        -0.45 + i * 0.3, 0.02 + (i % 2) * 0.012, 0, 0.01, 0, 0.025 * (i - 1.5));
      board.scale.set(0.28, 0.055, 0.34);
    }
    part(porchRoof, new RoundedBoxGeometry(0.22, 0.028, 0.2, 1, 0.01), IRON_LIGHT,
      -0.22, 0.07, 0.03, 0.02, 0.1, 0.06);
    // Hanging lantern beside the front door.
    part(this.root, new THREE.BoxGeometry(0.015, 0.13, 0.015), IRON_DARK, 0.4, 1.2, 1.92);
    part(this.root, new THREE.BoxGeometry(0.1, 0.025, 0.1), IRON_DARK, 0.4, 1.13, 1.92);
    part(this.root, new THREE.BoxGeometry(0.085, 0.12, 0.085), WINDOW_GLOW, 0.4, 1.06, 1.92);
    part(this.root, new THREE.BoxGeometry(0.11, 0.025, 0.11), IRON_DARK, 0.4, 0.99, 1.92);
    const porchLight = new THREE.PointLight(0xffbf72, 0.65, 2.6, 2);
    porchLight.position.set(0.35, 1.08, 1.9);
    this.root.add(porchLight);

    // Swinging pig-snout board under the porch beam.
    this.signPivot.position.set(0, beamY - 0.05, 1.94);
    this.root.add(this.signPivot);
    for (const side of [-1, 1]) {
      addRope(this.signPivot, new THREE.Vector3(side * 0.075, 0.04, 0),
        new THREE.Vector3(side * 0.075, -0.02, 0), 0.009);
    }
    part(this.signPivot, BOARD_GEO, WOOD_PALE, 0, -0.09, 0.012, 0.03, 0, 0.02)
      .scale.set(0.25, 0.16, 0.04);
    part(this.signPivot, new THREE.CylinderGeometry(0.048, 0.052, 0.022, 10), SCARLET,
      0, -0.088, 0.038, Math.PI / 2, 0, 0).scale.set(1.1, 1, 0.82);
    for (const side of [-1, 1]) {
      part(this.signPivot, new THREE.CylinderGeometry(0.011, 0.011, 0.018, 6), DARK_INNER,
        side * 0.022, -0.086, 0.052, Math.PI / 2, 0, 0);
    }
  }

  private addGables(): void {
    const halfW = HOUSE_W * 0.5;
    const gableGeo = makeGableGeometry(halfW, ROOF_RISE);
    part(this.root, gableGeo, PLASTER, HOUSE_X, WALL_TOP, HOUSE_FRONT_Z + 0.012);
    const backGable = part(this.root, makeGableGeometry(halfW, ROOF_RISE), PLASTER_PALE,
      HOUSE_X, WALL_TOP, HOUSE_BACK_Z - 0.012, 0, Math.PI, 0);
    backGable.position.y = WALL_TOP;
    // Gable timber and cross-brace on the front; simpler king post at the rear.
    addBeam(this.root, new THREE.Vector3(HOUSE_X, WALL_TOP, HOUSE_FRONT_Z + 0.06),
      new THREE.Vector3(HOUSE_X, RIDGE_Y - 0.03, HOUSE_FRONT_Z + 0.06), 0.075, WOOD_DARK);
    for (const side of [-1, 1]) {
      addBeam(this.root, new THREE.Vector3(side * (halfW - 0.04), WALL_TOP + 0.03, HOUSE_FRONT_Z + 0.06),
        new THREE.Vector3(side * 0.05, RIDGE_Y - 0.06, HOUSE_FRONT_Z + 0.06), 0.075, WOOD_DARK);
      addBeam(this.root, new THREE.Vector3(side * 0.72, WALL_TOP + 0.04, HOUSE_BACK_Z - 0.055),
        new THREE.Vector3(0, RIDGE_Y - 0.06, HOUSE_BACK_Z - 0.055), 0.07, WOOD_DARK);
    }
    part(this.root, BOARD_GEO, WOOD_DARK, HOUSE_X, WALL_TOP + 0.02, HOUSE_FRONT_Z + 0.06)
      .scale.set(HOUSE_W - 0.12, 0.075, 0.09);
    // Round loft window glowing in the front gable.
    const ventY = WALL_TOP + 0.3;
    const ventZ = HOUSE_FRONT_Z + 0.07;
    part(this.root, new THREE.CylinderGeometry(0.15, 0.15, 0.045, 14), WOOD_DARK,
      HOUSE_X, ventY, ventZ, Math.PI / 2, 0, 0);
    part(this.root, new THREE.CylinderGeometry(0.112, 0.112, 0.05, 14), WINDOW_GLOW,
      HOUSE_X, ventY, ventZ + 0.018, Math.PI / 2, 0, 0);
    part(this.root, new THREE.BoxGeometry(0.024, 0.22, 0.028), WOOD_DARK, HOUSE_X, ventY, ventZ + 0.05);
    part(this.root, new THREE.BoxGeometry(0.22, 0.024, 0.028), WOOD_DARK, HOUSE_X, ventY, ventZ + 0.05);
  }

  private addRoof(): void {
    const steps = 6;
    const step = 0.27;
    const mats = [WOOD_PALE, PLANK, WOOD, CANVAS_DARK, PLANK_LIGHT, WOOD_PALE];
    for (const side of [-1, 1]) {
      for (let i = 0; i < steps; i++) {
        const s = 0.16 + i * step; // horizontal reach from the ridge
        const x = side * s;
        const y = RIDGE_Y - s * ROOF_TAN + 0.035 + (i % 2) * 0.012;
        const material = i === steps - 2 && side < 0 ? CANVAS_DARK : mats[(i + (side > 0 ? 2 : 0)) % mats.length];
        const board = part(this.root, BOARD_GEO, material,
          x + (i % 2 === 0 ? 0.006 : -0.006), y, HOUSE_Z + ((i % 3) - 1) * 0.014,
          0.02 * ((i % 3) - 1) * side, 0.012 * ((i % 2) * 2 - 1),
          -side * ROOF_ANGLE + 0.025 * ((i % 3) - 1));
        board.scale.set(step + 0.075, 0.068, 1.76);
      }
    }
    // Crooked ridge beam, canvas patch, tin sheet and a lopsided red rag finial.
    part(this.root, BOARD_GEO, WOOD_DARK, 0.01, RIDGE_Y + 0.065, HOUSE_Z, 0.008, 0.025, -0.015)
      .scale.set(0.125, 0.09, 1.84);
    part(this.root, new RoundedBoxGeometry(0.42, 0.028, 0.46, 1, 0.012), CANVAS,
      -0.62, RIDGE_Y - 0.62 * ROOF_TAN + 0.105, 0.86, 0.02, 0.07, 0.51);
    part(this.root, new RoundedBoxGeometry(0.25, 0.03, 0.3, 1, 0.012), IRON_LIGHT,
      0.56, RIDGE_Y - 0.56 * ROOF_TAN + 0.108, 1.22, 0.02, -0.05, -0.51);
    part(this.root, new RoundedBoxGeometry(0.3, 0.03, 0.3, 1, 0.012), CANVAS_DARK,
      0.84, RIDGE_Y - 0.84 * ROOF_TAN + 0.108, 0.62, 0.02, 0.1, -0.51);
    addBeam(this.root, new THREE.Vector3(0.04, RIDGE_Y + 0.08, HOUSE_BACK_Z - 0.08),
      new THREE.Vector3(-0.08, RIDGE_Y + 0.26, HOUSE_BACK_Z - 0.02), 0.045, WOOD_DARK);
    part(this.root, new THREE.ConeGeometry(0.038, 0.26, 4), SCARLET,
      -0.12, RIDGE_Y + 0.17, HOUSE_BACK_Z + 0.04, Math.PI / 2, 0, -0.55);
    // Ropes anchoring the roof corners.
    addRope(this.root, new THREE.Vector3(-1.35, RIDGE_Y - 0.72, HOUSE_FRONT_Z - 0.02),
      new THREE.Vector3(-1.47, 0.28, HOUSE_FRONT_Z + 0.06), 0.013);
    addRope(this.root, new THREE.Vector3(1.32, RIDGE_Y - 0.72, HOUSE_BACK_Z + 0.02),
      new THREE.Vector3(1.42, 0.28, HOUSE_BACK_Z - 0.05), 0.013);
  }

  private addChimney(): void {
    this.chimney.position.set(CHIMNEY_X, 0.1, CHIMNEY_Z);
    this.root.add(this.chimney);
    const blocks: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
      [0.02, 1.62, 0.0, 0.34, 0.28, 0.3, 0.04, 0.03],
      [0.05, 1.88, 0.01, 0.3, 0.26, 0.27, -0.05, -0.02],
      [0.03, 2.12, 0.0, 0.27, 0.24, 0.25, 0.08, 0.02],
      [-0.02, 2.34, -0.01, 0.25, 0.22, 0.23, 0.12, -0.03],
      [-0.06, 2.53, -0.01, 0.23, 0.18, 0.21, -0.08, 0.02]
    ];
    for (let i = 0; i < blocks.length; i++) {
      const [x, y, z, w, h, d, rz, rx] = blocks[i];
      const block = part(this.chimney, BOARD_GEO, i === blocks.length - 1 ? BRICK_DARK : i % 2 === 0 ? BRICK : BRICK_DARK,
        x, y, z, rx, 0.08 + i * 0.05, rz);
      block.scale.set(w, h, d);
    }
    part(this.chimney, new RoundedBoxGeometry(0.3, 0.065, 0.27, 2, 0.018), STONE_DARK,
      -0.11, 2.64, -0.01, 0, 0.12, -0.22);
    part(this.chimney, new THREE.CylinderGeometry(0.085, 0.095, 0.16, 8), IRON_DARK,
      -0.13, 2.72, -0.02, 0, 0, -0.12);
    for (const [y, w] of [[1.8, 0.36], [2.3, 0.29]] as const) {
      part(this.chimney, new THREE.BoxGeometry(w, 0.045, 0.23), IRON_DARK, 0.035, y, 0.0, 0, 0.08, 0.04);
    }
    part(this.chimney, new THREE.BoxGeometry(0.17, 0.14, 0.035), PLASTER_PATCH, 0.01, 1.98, 0.142, 0.08, 0, 0.12);
  }

  private addHouseProps(): void {
    // Firewood stacked against the east wall under a scrap of canvas.
    const logs: readonly (readonly [number, number, number])[] = [
      [1.5, 0.16, 0.72], [1.61, 0.16, 0.73], [1.5, 0.275, 0.71], [1.61, 0.27, 0.74],
      [1.5, 0.155, 1.16], [1.61, 0.16, 1.15], [1.54, 0.275, 1.17], [1.56, 0.39, 1.15]
    ];
    for (let i = 0; i < logs.length; i++) {
      const [x, y, z] = logs[i];
      part(this.root, new THREE.CylinderGeometry(0.052, 0.055, 0.42, 7), i % 2 === 0 ? WOOD_DARK : WOOD,
        x, y, z, Math.PI / 2, 0.04 * (i % 2), 0.04 * ((i % 3) - 1));
      part(this.root, new THREE.CylinderGeometry(0.044, 0.044, 0.012, 7), WOOD_PALE,
        x, y, z + 0.212, Math.PI / 2, 0, 0);
    }
    part(this.root, BOARD_GEO, CANVAS_DARK, 1.55, 0.5, 0.94, 0.1, 0.02, -0.14)
      .scale.set(0.38, 0.035, 0.66);
    // Barrel and a coiled rope by the front-right corner.
    const barrel = makeBarrel(true, WOOD);
    barrel.position.set(1.58, DECK_Y, 1.58);
    barrel.scale.setScalar(0.82);
    this.root.add(barrel);
    part(this.root, new THREE.TorusGeometry(0.14, 0.024, 5, 12).rotateX(Math.PI / 2), IRON_DARK,
      1.58, DECK_Y + 0.03, 1.08, 0, 0, 0);
    addRope(this.root, new THREE.Vector3(1.5, DECK_Y + 0.45, 1.42),
      new THREE.Vector3(1.25, DECK_Y + 0.16, 1.5), 0.018);
    // A few capped storage jars tucked behind the house near the grain chest.
    for (const [x, z, r] of [[-1.26, -0.1, 0.07], [-1.33, -0.24, 0.055]] as const) {
      part(this.root, new THREE.SphereGeometry(r, 8, 6), STONE, x, DECK_Y + r * 0.9, z, 0, x * 3, 0)
        .scale.set(1, 1.15, 1);
      part(this.root, new THREE.CylinderGeometry(r * 0.6, r * 0.72, r * 0.4, 8), WOOD_DARK,
        x, DECK_Y + r * 2.0, z);
    }
  }

  private addSmoke(): void {
    for (let i = 0; i < 8; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xcfc8bb, transparent: true, opacity: 0, depthWrite: false
      });
      const puff = new THREE.Mesh(SMOKE_PUFF_GEO, material);
      puff.castShadow = false;
      puff.receiveShadow = false;
      puff.visible = false;
      this.smokeMaterials.push(material);
      this.smokePuffs.push(puff);
      this.smokeGroup.add(puff);
    }
  }

  // --- Backyard (north half of the plot) ---

  private addMudWallows(): void {
    const patches: readonly (readonly [number, number, number, number, number, number, number])[] = [
      [0.34, 0.095, -0.86, 0.7, 1.15, 0.72, 0.14],
      [0.82, 0.1, -0.68, 0.37, 1.1, 0.76, -0.05],
      [-0.2, 0.1, -0.92, 0.33, 1.2, 0.66, -0.12]
    ];
    for (const [x, y, z, r, sx, sz, ry] of patches) {
      const mud = part(this.root, MUD_GEO, MUD, x, y, z, 0, ry, 0);
      mud.scale.set(r * sx, 0.052, r * sz);
    }
    const wet: readonly (readonly [number, number, number, number, number, number, number])[] = [
      [0.3, 0.128, -0.86, 0.42, 1.05, 0.64, 0.16],
      [0.72, 0.129, -0.66, 0.24, 1.0, 0.7, -0.2],
      [0.2, 0.129, -0.62, 0.22, 1.25, 0.55, 0.35]
    ];
    for (const [x, y, z, r, sx, sz, ry] of wet) {
      const puddle = part(this.root, MUD_GEO, WET_MUD, x, y, z, 0, ry, 0);
      puddle.scale.set(r * sx, 0.022, r * sz);
    }
    const clods: readonly (readonly [number, number, number, number])[] = [
      [-0.42, 0.15, -0.66, 0.07], [1.12, 0.15, -0.42, 0.065],
      [-0.22, 0.145, -1.22, 0.06], [1.16, 0.15, -1.08, 0.07]
    ];
    for (let i = 0; i < clods.length; i++) {
      const [x, y, z, r] = clods[i];
      const clod = part(this.root, new THREE.IcosahedronGeometry(r, 0),
        i % 2 === 0 ? MUD : MUD_LIGHT, x, y, z, 0.2, i * 1.1, 0.1);
      clod.scale.y = 0.55;
    }
    part(this.root, new THREE.DodecahedronGeometry(0.11, 0), MUD_LIGHT,
      1.18, 0.16, -0.78, 0.2, 0.5, 0.1).scale.set(1.15, 0.72, 0.9);
    part(this.root, new THREE.DodecahedronGeometry(0.08, 0), MUD,
      -0.48, 0.155, -1.02, 0.1, 1.2, 0).scale.set(1.1, 0.65, 0.95);
  }

  private addBackHull(): void {
    const xStations = [
      HULL_X - HULL_LEN * 0.5, HULL_X - 0.34, HULL_X - 0.05, HULL_X + 0.26, HULL_X + 0.52,
      HULL_X + HULL_LEN * 0.5
    ];
    const ribAngles: readonly number[] = [0, 0.32, 0.64, 0.96, 1.28, 1.6, 1.92, 2.24, 2.58, 2.9, Math.PI];
    for (let r = 0; r < xStations.length; r++) {
      const x = xStations[r] + (r % 2 === 0 ? 0.015 : -0.01);
      for (let i = 0; i < ribAngles.length - 1; i++) {
        addBeam(this.root, hullPoint(ribAngles[i], x), hullPoint(ribAngles[i + 1], x),
          0.034, r % 2 === 0 ? WOOD_DARK : WOOD);
      }
    }
    const plankAngles = [0.3, 0.72, 1.14, 1.57, 2.0, 2.42, 2.84];
    for (let a = 0; a < plankAngles.length; a++) {
      const angle = plankAngles[a];
      const gaps = a === 2 || a === 4;
      if (!gaps) {
        addBeam(this.root, hullPoint(angle, xStations[0] - 0.035), hullPoint(angle, xStations[5] + 0.035),
          0.06, a % 2 === 0 ? WOOD : WOOD_PALE);
      } else {
        addBeam(this.root, hullPoint(angle, xStations[0] - 0.03), hullPoint(angle, xStations[1]),
          0.058, WOOD);
        addBeam(this.root, hullPoint(angle, xStations[3]), hullPoint(angle, xStations[5] + 0.035),
          0.058, WOOD_DARK);
      }
    }
    const stemA = hullPoint(0.96, HULL_X + HULL_LEN * 0.5 + 0.02);
    const stemB = new THREE.Vector3(HULL_X + HULL_LEN * 0.5 + 0.15, DECK_Y + 0.98, HULL_Z - 0.02);
    addBeam(this.root, stemA, stemB, 0.075, WOOD_DARK);
    addRope(this.root, hullPoint(1.57, xStations[0] - 0.02), hullPoint(1.57, xStations[5] + 0.01), 0.016, ROPE);
    addRope(this.root, new THREE.Vector3(HULL_X + 0.02, DECK_Y + 0.7, HULL_Z + 0.02),
      new THREE.Vector3(HULL_X + 0.26, DECK_Y + 0.52, HULL_Z + 0.28), 0.012);
    part(this.root, new THREE.IcosahedronGeometry(0.075, 0), MUD_LIGHT,
      HULL_X - 0.36, DECK_Y + 0.22, HULL_Z + 0.285, 0.2, 0.4, 0.1).scale.set(1.4, 0.55, 0.8);
    part(this.root, new THREE.IcosahedronGeometry(0.06, 0), STRAW_DARK,
      HULL_X + 0.34, DECK_Y + 0.17, HULL_Z + 0.3, 0.1, 1.0, 0.2).scale.set(1.5, 0.5, 0.8);
  }

  private addYardFences(): void {
    // West fence with an old oar lashed to the posts.
    const westBoards: readonly (readonly [number, number, number, number, number])[] = [
      [-1.45, 0.055, 0.5, 0.058, 0.05], [-1.16, 0.065, 0.45, 0.052, -0.04],
      [-0.88, 0.05, 0.54, 0.06, 0.03], [-0.6, 0.07, 0.46, 0.055, -0.06],
      [-0.32, 0.05, 0.5, 0.058, 0.04], [-0.04, 0.065, 0.44, 0.055, -0.05]
    ];
    for (let i = 0; i < westBoards.length; i++) {
      const [z, h, cy, d, tilt] = westBoards[i];
      const board = part(this.root, BOARD_GEO, i % 2 === 0 ? WOOD : WOOD_PALE,
        -1.76, DECK_Y + cy, z, 0.04 * (i % 2), 0.02 * i, tilt);
      board.scale.set(d, h, 0.18);
    }
    for (const z of [-1.7, -1.15, -0.6, -0.05, 0.16]) {
      part(this.root, BOARD_GEO, WOOD_DARK, -1.76, DECK_Y + 0.32, z, 0.03, 0.05, 0.06 * Math.sin(z * 3))
        .scale.set(0.085, 0.68, 0.095);
    }
    addRope(this.root, new THREE.Vector3(-1.76, DECK_Y + 0.5, -1.65),
      new THREE.Vector3(-1.76, DECK_Y + 0.44, -0.6), 0.018);
    addRope(this.root, new THREE.Vector3(-1.76, DECK_Y + 0.44, -0.6),
      new THREE.Vector3(-1.76, DECK_Y + 0.48, 0.14), 0.018);
    const oarBase = new THREE.Vector3(-1.7, DECK_Y + 0.02, -0.34);
    const oarTop = new THREE.Vector3(-1.82, DECK_Y + 0.95, -0.48);
    addBeam(this.root, oarBase, oarTop, 0.035, WOOD_PALE);
    part(this.root, BOARD_GEO, WOOD_PALE, -1.83, DECK_Y + 1.02, -0.5, 0.2, 0.1, 0.14)
      .scale.set(0.11, 0.27, 0.035);

    // East fence with a gap for the loading pen gate; low boards keep the piglets readable.
    for (let i = 0; i < 7; i++) {
      const z = -1.62 + i * 0.29;
      if (z > -0.28 && z < 0.17) continue;
      const h = 0.32 + (i % 3) * 0.05;
      const board = part(this.root, BOARD_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
        1.76, DECK_Y + h * 0.5, z, 0.035 * (i % 2), 0.02 * i, 0.05 * ((i % 3) - 1));
      board.scale.set(0.06, h, 0.2);
    }
    for (const [z, h] of [[-1.72, 0.5], [-1.15, 0.42], [-0.55, 0.42], [-0.3, 0.44], [0.18, 0.36]] as const) {
      part(this.root, BOARD_GEO, WOOD_DARK, 1.76, DECK_Y + h * 0.5, z, 0.02, 0.03, 0.04)
        .scale.set(0.085, h, 0.09);
    }
    addRope(this.root, new THREE.Vector3(1.76, DECK_Y + 0.28, -1.12),
      new THREE.Vector3(1.76, DECK_Y + 0.25, -0.32), 0.016);
    // Side returns joining the fences to the farmhouse corners.
    for (const side of [-1, 1]) {
      const x0 = side * (HOUSE_W * 0.5 + 0.02);
      const x1 = side * 1.76;
      addBeam(this.root, new THREE.Vector3(x0, DECK_Y + 0.22, HOUSE_BACK_Z - 0.06),
        new THREE.Vector3(x1, DECK_Y + 0.2, HOUSE_BACK_Z - 0.04), 0.055, WOOD_PALE);
      addRope(this.root, new THREE.Vector3(x0, DECK_Y + 0.31, HOUSE_BACK_Z - 0.06),
        new THREE.Vector3(x1, DECK_Y + 0.29, HOUSE_BACK_Z - 0.04), 0.016);
    }
    // Low planks closing the north edge behind the hull and mast.
    for (const [x, h, z] of [
      [-1.52, 0.42, -1.72], [-1.24, 0.48, -1.73], [-0.98, 0.4, -1.72], [-0.74, 0.46, -1.73],
      [1.06, 0.44, -1.72], [1.28, 0.38, -1.73]
    ] as const) {
      part(this.root, BOARD_GEO, x < 0 ? WOOD : WOOD_PALE, x, DECK_Y + h * 0.5, z, 0.03, 0.03 * x, 0.05 * Math.sin(x * 4))
        .scale.set(0.19, h, 0.06);
    }
    for (const x of [-1.74, -0.62, 0.95, 1.74]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x, DECK_Y + 0.32, -1.73, 0.03, 0.04, 0.04)
        .scale.set(0.09, 0.66, 0.095);
    }
  }

  private addTrough(): void {
    const trough = new THREE.Group();
    trough.position.set(TROUGH_X, DECK_Y, TROUGH_Z);
    this.root.add(trough);

    part(trough, BOARD_GEO, WOOD_DARK, 0, 0.055, 0, 0.01, 0, 0.015).scale.set(0.31, 0.06, 0.78);
    for (const side of [-1, 1]) {
      const wall = part(trough, BOARD_GEO, side < 0 ? WOOD : WOOD_PALE,
        side * 0.135, 0.185, 0, 0, 0, side * 0.17);
      wall.scale.set(0.055, 0.25, 0.79);
      for (const z of [-0.29, 0.29]) {
        part(trough, new THREE.TorusGeometry(0.132, 0.018, 5, 9, Math.PI), IRON,
          side * 0.063, 0.19, z, 0, Math.PI / 2, side * 0.12);
      }
    }
    for (const z of [-0.39, 0.39]) {
      part(trough, BOARD_GEO, WOOD_DARK, 0, 0.17, z, 0.1, 0, 0)
        .scale.set(0.3, 0.24, 0.055);
    }
    for (const z of [-0.26, 0.26]) {
      part(trough, BOARD_GEO, WOOD_DARK, 0, 0.035, z, 0, 0, 0.02).scale.set(0.34, 0.08, 0.11);
    }
    part(trough, new THREE.BoxGeometry(0.035, 0.25, 0.8), WOOD_DARK, 0, 0.19, 0.002, 0.01, 0, 0.01);
    part(trough, new THREE.BoxGeometry(0.24, 0.02, 0.7), DARK_INNER, 0, 0.24, 0);

    this.troughGrain.position.set(TROUGH_X, 0.325, TROUGH_Z);
    this.root.add(this.troughGrain);
    const sack = part(this.root, DOME_GEO, BURLAP, TROUGH_X + 0.19, DECK_Y + 0.13, TROUGH_Z + 0.43,
      0.05, 0.3, -0.1);
    sack.scale.set(0.115, 0.135, 0.105);
    part(this.root, new THREE.CylinderGeometry(0.032, 0.048, 0.055, 7), BURLAP_DARK,
      TROUGH_X + 0.2, DECK_Y + 0.265, TROUGH_Z + 0.42, 0.08, 0, 0.15);
    addBeam(this.root, new THREE.Vector3(TROUGH_X + 0.19, DECK_Y + 0.09, TROUGH_Z - 0.43),
      new THREE.Vector3(TROUGH_X + 0.1, DECK_Y + 0.33, TROUGH_Z - 0.32), 0.032, WOOD_PALE);
    const scoop = part(this.root, BOARD_GEO, WOOD_PALE,
      TROUGH_X + 0.085, DECK_Y + 0.355, TROUGH_Z - 0.3, 0.55, 0.4, -0.2);
    scoop.scale.set(0.12, 0.055, 0.09);

    this.troughGrain.scale.set(0.105, 0.035, 0.35);
    this.troughGrain.visible = false;
  }

  private addFeedChest(): void {
    const chest = new THREE.Group();
    chest.position.set(CHEST_X, DECK_Y, CHEST_Z);
    chest.rotation.y = Math.PI;
    this.root.add(chest);

    part(chest, BOARD_GEO, WOOD_DARK, 0, 0.05, 0, 0.01, 0, 0.015).scale.set(0.54, 0.07, 0.33);
    for (const z of [-0.14, 0.14]) {
      part(chest, BOARD_GEO, z < 0 ? WOOD : WOOD_PALE, 0, 0.18, z, 0.015, 0, 0.012 * Math.sign(z))
        .scale.set(0.54, 0.26, 0.055);
    }
    for (const x of [-0.25, 0.25]) {
      part(chest, BOARD_GEO, WOOD_DARK, x, 0.18, 0, 0, 0.03, 0)
        .scale.set(0.06, 0.27, 0.3);
    }
    for (const x of [-0.17, 0.17]) {
      part(chest, new THREE.BoxGeometry(0.045, 0.28, 0.325), IRON, x, 0.18, 0, 0.01, 0, 0);
    }
    part(chest, new THREE.BoxGeometry(0.46, 0.025, 0.24), DARK_INNER, 0, 0.25, 0);
    const lid = part(chest, BOARD_GEO, WOOD_PALE, 0, 0.47, -0.22, -1.15, 0, 0.03);
    lid.scale.set(0.56, 0.06, 0.35);
    for (const x of [-0.18, 0.18]) {
      addRope(chest, new THREE.Vector3(x, 0.31, -0.13), new THREE.Vector3(x, 0.53, -0.25), 0.011);
    }
    part(chest, new THREE.BoxGeometry(0.16, 0.03, 0.03), IRON, 0, 0.08, 0.17);

    this.chestGrain.position.set(0, CHEST_TOP_Y, 0);
    chest.add(this.chestGrain);
    this.chestGrain.scale.set(0.23, 0.075, 0.1);
    this.chestGrain.visible = false;

    // Lumpy burlap grain sacks propped against the rear wall, right of the door.
    for (const [x, z, s, mat] of [
      [0.12, 0.06, 0.13, BURLAP_DARK], [0.3, 0.03, 0.11, BURLAP]
    ] as const) {
      const sack = part(this.root, DOME_GEO, mat, x, DECK_Y + s * 0.85, z, 0, x * 3, x * 2);
      sack.scale.set(s * 0.9, s, s * 0.78);
      part(this.root, new THREE.CylinderGeometry(s * 0.48, s * 0.36, s * 0.38, 7), mat,
        x + 0.01, DECK_Y + s * 1.85, z, 0.08, 0, 0.12);
    }
    part(this.root, new THREE.CylinderGeometry(0.07, 0.085, 0.038, 9), WOOD_DARK,
      CHEST_X + 0.03, DECK_Y + 0.02, CHEST_Z - 0.27, 0, 0, 0.03);
  }

  private addOutputPen(): void {
    const x0 = 0.8;
    const x1 = 1.72;
    const z0 = -0.24;
    const z1 = 0.12;
    for (const [x, z, h] of [
      [x0, z0, 0.26], [x1, z0, 0.24], [x0, z1, 0.24], [x1, z1, 0.25]
    ]) {
      part(this.root, BOARD_GEO, WOOD_DARK, x, DECK_Y + h * 0.5, z, 0.03, 0, 0.04)
        .scale.set(0.06, h, 0.065);
    }
    addRope(this.root, new THREE.Vector3(x0, DECK_Y + 0.2, z0),
      new THREE.Vector3(x1, DECK_Y + 0.19, z0), 0.015);
    addBeam(this.root, new THREE.Vector3(x0, DECK_Y + 0.15, z0),
      new THREE.Vector3(x1, DECK_Y + 0.14, z0), 0.036, WOOD_PALE);
    addRope(this.root, new THREE.Vector3(x0, DECK_Y + 0.19, z0),
      new THREE.Vector3(x0, DECK_Y + 0.18, z1), 0.015);
    for (let i = 0; i < 5; i++) {
      const straw = part(this.root, new THREE.BoxGeometry(0.19, 0.012, 0.025),
        i % 2 === 0 ? STRAW : STRAW_DARK,
        x0 + 0.13 + (i % 3) * 0.29, DECK_Y + 0.035 + (i % 2) * 0.008,
        z0 + 0.12 + Math.floor(i / 3) * 0.17, 0, i * 0.8, 0.05);
      straw.scale.x = 0.8 + (i % 3) * 0.18;
    }
    // Low gate leaf swung open toward the side passage.
    const gate = part(this.root, BOARD_GEO, WOOD_PALE, 1.76, DECK_Y + 0.19, -0.1, 0.02, 0.55, 0.06);
    gate.scale.set(0.05, 0.3, 0.36);

    const layouts = [
      { x: 0.98, z: -0.07, scale: 0.43, yaw: 2.4, palette: PIG_SPOTTED },
      { x: 1.47, z: -0.06, scale: 0.42, yaw: -2.5, palette: PIG_PINK },
      { x: 1.0, z: 0.08, scale: 0.4, yaw: 1.8, palette: PIG_DARK },
      { x: 1.5, z: 0.08, scale: 0.41, yaw: -1.7, palette: PIG_SPOTTED }
    ];
    for (const layout of layouts) {
      const pig = createPigFigure(layout.palette, true, layout.scale);
      pig.position.set(layout.x, DECK_Y + 0.025, layout.z);
      pig.rotation.y = layout.yaw;
      pig.visible = false;
      this.outputRoot.add(pig);
      this.outputPigs.push(pig);
      this.outputBase.push(new THREE.Vector3(layout.x, DECK_Y + 0.025, layout.z));
    }
  }

  private addMastAndFlag(): void {
    this.mast.position.set(MAST_X, DECK_Y, MAST_Z);
    this.mast.rotation.set(0.035, 0.08, 0.075);
    this.root.add(this.mast);

    part(this.mast, new THREE.CylinderGeometry(0.03, 0.07, MAST_HEIGHT, 8, 1), WOOD_DARK,
      0, MAST_HEIGHT * 0.5, 0, 0.02, 0, 0.015);
    part(this.mast, new THREE.CylinderGeometry(0.065, 0.085, 0.16, 8), WOOD_DARK, 0, 0.08, 0);
    part(this.mast, new THREE.ConeGeometry(0.034, 0.18, 5), WOOD_DARK,
      -0.016, MAST_HEIGHT + 0.065, 0.012, 0.15, 0.4, 0.28);
    for (const y of [0.4, 0.98, 1.48, 1.88]) {
      part(this.mast, new THREE.CylinderGeometry(0.058 - y * 0.012, 0.062 - y * 0.012, 0.048, 8), IRON,
        0, y, 0);
    }
    part(this.mast, BOARD_GEO, WOOD, -0.06, 1.76, 0, 0.1, 0.2, 0.55)
      .scale.set(0.058, 0.56, 0.065);
    addRope(this.mast, new THREE.Vector3(0.04, 1.7, 0.02), new THREE.Vector3(0.04, 0.88, 0.03), 0.011);
    addRope(this.mast, new THREE.Vector3(-0.04, 1.7, 0.02), new THREE.Vector3(-0.04, 0.9, 0.03), 0.011);
    for (const y of [1.02, 1.2, 1.38, 1.56]) {
      part(this.mast, new THREE.BoxGeometry(0.1, 0.022, 0.024), WOOD_PALE, 0, y, 0.03, 0.02, 0, 0.02);
    }
    part(this.mast, new THREE.TorusGeometry(0.2, 0.03, 5, 9, Math.PI * 0.85), WOOD_DARK,
      -0.08, 0.1, 0.2, 0.25, 0.4, -0.55).scale.set(0.95, 0.7, 0.7);
    addRope(this.root, new THREE.Vector3(MAST_X - 0.12, DECK_Y + 1.14, MAST_Z + 0.02),
      new THREE.Vector3(HULL_X + 0.52, DECK_Y + 0.66, HULL_Z), 0.012);
    addRope(this.root, new THREE.Vector3(MAST_X + 0.04, DECK_Y + 0.38, MAST_Z + 0.05),
      new THREE.Vector3(1.76, DECK_Y + 0.56, -0.55), 0.014);
    for (let i = 0; i < 3; i++) {
      part(this.mast, new THREE.TorusGeometry(0.16 - i * 0.014, 0.022, 5, 12).rotateX(Math.PI / 2),
        ROPE, 0.18, 0.045 + i * 0.032, 0.2, 0.04 * i, i * 0.4, 0.03);
    }
    part(this.root, new THREE.TorusGeometry(0.11, 0.022, 5, 10), IRON,
      MAST_X + 0.22, DECK_Y + 0.09, MAST_Z + 0.2, 0.2, 0.5, 0.1);
    addBeam(this.root, new THREE.Vector3(MAST_X + 0.22, DECK_Y + 0.05, MAST_Z + 0.13),
      new THREE.Vector3(MAST_X + 0.24, DECK_Y + 0.34, MAST_Z + 0.31), 0.035, IRON);

    // Huge tattered Jolly Roger streaming left over the backyard.
    this.flagPivot.position.set(0, MAST_HEIGHT - 0.42, 0.03);
    this.flagPivot.scale.setScalar(1.14);
    this.mast.add(this.flagPivot);
    addRope(this.flagPivot, new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(-0.93, 0.02, 0), 0.012);
    const widths = [0.23, 0.25, 0.24, 0.24];
    let parent: THREE.Group = this.flagPivot;
    for (let i = 0; i < widths.length; i++) {
      const panel = new THREE.Group();
      if (i > 0) panel.position.x = -widths[i - 1];
      parent.add(panel);
      const cloth = new THREE.Mesh(makeFlagCloth(widths[i], i === widths.length - 1), FLAG_BLACK);
      cloth.castShadow = false;
      cloth.receiveShadow = false;
      panel.add(cloth);
      const scrap = part(panel, new THREE.ConeGeometry(0.05, 0.13, 3), FLAG_BLACK,
        -widths[i] * 0.5, -0.59, 0.004, 0.1, 0, 0.1);
      scrap.scale.z = 0.15;
      this.flagPanels.push(panel);
      parent = panel;
    }
    const emblemPanel = this.flagPanels[1];
    const emblem = makeJollyRogerEmblem();
    emblem.position.set(-0.125, -0.285, 0.02);
    emblem.scale.setScalar(0.94);
    emblemPanel.add(emblem);
    const backEmblem = makeJollyRogerEmblem();
    backEmblem.position.set(-0.125, -0.285, -0.02);
    backEmblem.rotation.y = Math.PI;
    backEmblem.scale.setScalar(0.94);
    emblemPanel.add(backEmblem);
    part(this.flagPivot, new THREE.ConeGeometry(0.035, 0.3, 4), SCARLET,
      0.1, 0.03, 0.01, Math.PI / 2, 0, -0.3);
  }

  private addStrawAndDebris(): void {
    const bits: readonly (readonly [number, number, number, number, number])[] = [
      [-0.48, 0.125, -0.35, 0.16, 0.4], [1.22, 0.13, -0.42, 0.14, -0.6],
      [0.98, 0.13, -1.2, 0.18, 0.2], [-0.26, 0.12, 0.06, 0.15, 1.1],
      [0.46, 0.12, -1.34, 0.14, -0.3], [-1.3, 0.12, 0.1, 0.15, 0.7],
      [1.36, 0.12, -1.36, 0.16, -0.9], [0.02, 0.12, -0.2, 0.12, 0.2]
    ];
    for (let i = 0; i < bits.length; i++) {
      const [x, y, z, len, ry] = bits[i];
      part(this.root, new THREE.BoxGeometry(len, 0.014, 0.024), i % 2 === 0 ? STRAW : STRAW_DARK,
        x, y, z, 0.04 * ((i % 3) - 1), ry, 0.08);
    }
    part(this.root, new THREE.CylinderGeometry(0.035, 0.035, 0.14, 6), BONE,
      -0.95, 0.12, -0.32, Math.PI / 2, 0.25, 0.2);
    for (const side of [-1, 1]) {
      part(this.root, new THREE.BoxGeometry(0.012, 0.018, 0.13), BONE,
        -0.95 + side * 0.004, 0.14, -0.32, Math.PI / 2, 0.25, side * 0.65);
    }
    part(this.root, new THREE.SphereGeometry(0.045, 7, 5), BONE,
      -0.95, 0.13, -0.22, 0, 0.25, 0).scale.set(1, 0.55, 1.1);
    for (const [x, z] of [[1.08, -1.25], [1.22, -1.12], [-0.52, -1.42]]) {
      part(this.root, new THREE.ConeGeometry(0.04, 0.07, 5), BONE, x, 0.13, z, Math.PI / 2, x * 4, 0)
        .scale.y = 0.5;
    }
  }

  // --- Animated swineherd and effects ---

  private addFarmer(): void {
    this.farmer.root.scale.setScalar(FARMER_SCALE);
    this.farmer.root.position.set(this.farmerX, DECK_Y + 0.015, this.farmerZ);
    this.farmer.root.visible = false;
    this.farmer.bucketGrain.visible = false;
    this.root.add(this.farmer.root);
  }

  private addPourFx(): void {
    this.pourStream.position.set(TROUGH_X + 0.06, TROUGH_TOP_Y + 0.08, TROUGH_Z - 0.34);
    this.pourStream.rotation.z = -0.12;
    this.pourFx.add(this.pourStream);
    for (let i = 0; i < 5; i++) {
      const bit = new THREE.Mesh(GRAIN_BIT_GEO, GRAIN);
      bit.position.set(TROUGH_X + 0.06, TROUGH_TOP_Y + 0.05, TROUGH_Z - 0.34);
      this.pourFx.add(bit);
      this.grainBits.push(bit);
    }
    this.pourFx.visible = false;
  }

  private startRoute(state: FarmerState, points: readonly ActorPoint[]): void {
    this.farmerState = state;
    this.stateElapsed = 0;
    this.route = points;
    this.routeIndex = 0;
  }

  private moveRoute(dt: number, speed: number): boolean {
    let remaining = speed * dt;
    let moved = 0;
    while (remaining > 0 && this.routeIndex < this.route.length) {
      const target = this.route[this.routeIndex];
      const dx = target.x - this.farmerX;
      const dz = target.z - this.farmerZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= remaining || dist < 0.0001) {
        this.farmerX = target.x;
        this.farmerZ = target.z;
        remaining -= dist;
        moved += dist;
        this.routeIndex++;
        continue;
      }
      const step = remaining;
      this.farmerX += (dx / dist) * step;
      this.farmerZ += (dz / dist) * step;
      this.heading = lerpAngle(this.heading, Math.atan2(dx, dz), Math.min(1, dt * 9));
      remaining = 0;
      moved += step;
    }
    this.walkPhase += moved * 11 + dt * 1.2;
    return this.routeIndex >= this.route.length;
  }

  private updateFarmer(dt: number, working: boolean): void {
    this.workPhase += dt;
    if (!working) {
      if (this.farmerState === FarmerState.ToChest || this.farmerState === FarmerState.Scooping ||
        this.farmerState === FarmerState.ToTrough || this.farmerState === FarmerState.Pouring ||
        this.farmerState === FarmerState.Opening) {
        if (this.farmerState === FarmerState.ToTrough && this.routeIndex >= 3) {
          this.startRoute(FarmerState.Returning, [CORRIDOR_NORTH, CORRIDOR_SOUTH, DOOR_THRESHOLD]);
        } else if (this.farmerState === FarmerState.Pouring) {
          this.startRoute(FarmerState.Returning, [CORRIDOR_NORTH, CORRIDOR_SOUTH, DOOR_THRESHOLD]);
        } else {
          this.startRoute(FarmerState.Returning, [DOOR_THRESHOLD]);
        }
        this.bucketFull = false;
        this.pourActive = false;
      }
    }
    this.stateElapsed += dt;

    switch (this.farmerState) {
      case FarmerState.Inside:
        this.farmer.root.visible = false;
        if (working) {
          this.farmerX = DOOR_THRESHOLD.x;
          this.farmerZ = DOOR_THRESHOLD.z - 0.06;
          this.heading = 0;
          this.walkPhase = 0;
          this.startRoute(FarmerState.Opening, []);
          this.farmer.root.visible = true;
        }
        break;
      case FarmerState.Opening:
        if (this.stateElapsed >= DOOR_SEC * 0.75) {
          this.startRoute(FarmerState.ToChest, [CHEST_SPOT]);
        }
        break;
      case FarmerState.ToChest:
        if (this.moveRoute(dt, WALK_SPEED)) {
          this.startRoute(FarmerState.Scooping, []);
          this.heading = Math.atan2(CHEST_X - CHEST_SPOT.x, CHEST_Z - CHEST_SPOT.z);
          this.bucketFull = false;
        }
        break;
      case FarmerState.Scooping: {
        this.heading = lerpAngle(this.heading,
          Math.atan2(CHEST_X - CHEST_SPOT.x, CHEST_Z - CHEST_SPOT.z), Math.min(1, dt * 8));
        const k = Math.min(1, this.stateElapsed / SCOOP_SEC);
        if (k >= 0.52) this.bucketFull = true;
        if (k >= 1) {
          this.startRoute(FarmerState.ToTrough, [CORRIDOR_SOUTH, CORRIDOR_NORTH, POUR_SPOT]);
          this.heading = Math.atan2(CORRIDOR_SOUTH.x - CHEST_SPOT.x, CORRIDOR_SOUTH.z - CHEST_SPOT.z);
        }
        break;
      }
      case FarmerState.ToTrough:
        if (this.moveRoute(dt, WALK_SPEED)) {
          this.startRoute(FarmerState.Pouring, []);
        } else if (this.routeIndex >= 3) {
          this.heading = lerpAngle(this.heading, POUR_YAW, Math.min(1, dt * 8));
        }
        break;
      case FarmerState.Pouring: {
        const k = Math.min(1, this.stateElapsed / POUR_SEC);
        this.heading = lerpAngle(this.heading, POUR_YAW, Math.min(1, dt * 10));
        this.pourActive = k > 0.12 && k < 0.8;
        if (k > 0.58) this.bucketFull = false;
        if (k >= 1) {
          this.pourActive = false;
          this.startRoute(FarmerState.Returning, [CORRIDOR_NORTH, CORRIDOR_SOUTH, DOOR_THRESHOLD]);
          this.heading = Math.atan2(CORRIDOR_NORTH.x - POUR_SPOT.x, CORRIDOR_NORTH.z - POUR_SPOT.z);
        }
        break;
      }
      case FarmerState.Returning:
        if (this.moveRoute(dt, WALK_SPEED)) {
          this.farmerState = FarmerState.Entering;
          this.stateElapsed = 0;
        }
        break;
      case FarmerState.Entering:
        this.heading = lerpAngle(this.heading, Math.PI, Math.min(1, dt * 8));
        if (this.stateElapsed >= ENTER_SEC) {
          this.farmerZ = DOOR_THRESHOLD.z - 0.12;
          this.farmerState = FarmerState.Closing;
          this.stateElapsed = 0;
          this.farmer.root.visible = false;
        }
        break;
      case FarmerState.Closing:
        if (this.stateElapsed > 0.2) {
          this.farmerState = FarmerState.Inside;
          this.stateElapsed = 0;
        }
        break;
    }

    const wantsDoor = this.farmerState === FarmerState.Opening ||
      this.farmerState === FarmerState.ToChest || this.farmerState === FarmerState.Scooping ||
      this.farmerState === FarmerState.ToTrough || this.farmerState === FarmerState.Pouring ||
      this.farmerState === FarmerState.Returning || this.farmerState === FarmerState.Entering;
    const doorStep = dt / 0.2;
    this.doorOpen += Math.max(-doorStep, Math.min(doorStep, (wantsDoor ? 1 : 0) - this.doorOpen));
    this.doorPivot.rotation.y = DOOR_OPEN_ANGLE * this.doorOpen;

    this.pourFx.visible = this.pourActive;
    this.farmer.bucketGrain.visible = this.bucketFull;
    this.farmer.root.position.set(this.farmerX, DECK_Y + 0.015, this.farmerZ);
    this.farmer.root.rotation.y = this.heading;
    this.poseFarmer();
  }

  private poseFarmer(): void {
    const rig = this.farmer;
    const walking = this.farmerState === FarmerState.Opening ||
      this.farmerState === FarmerState.ToChest || this.farmerState === FarmerState.ToTrough ||
      this.farmerState === FarmerState.Returning || this.farmerState === FarmerState.Entering;
    const stride = walking ? 1 : 0;
    const sin = Math.sin(this.walkPhase);
    const bob = stride * Math.abs(Math.sin(this.walkPhase)) * 0.014;

    rig.root.position.y = DECK_Y + 0.015 + bob;
    rig.torso.position.y = PIG_PIRATE_LAYOUT.hipY;
    rig.torso.rotation.set(0.03 * stride, 0, 0);
    rig.head.rotation.set(0, 0, 0);
    rig.legLeft.rotation.x = sin * 0.62 * stride;
    rig.legRight.rotation.x = -sin * 0.62 * stride;
    rig.armLeftUpper.rotation.set(sin * 0.5 * stride, 0, -0.07);
    rig.armLeftFore.rotation.set(-0.22 - stride * 0.15, 0, 0);
    rig.armRightUpper.rotation.set(-0.18, 0, 0.08);
    rig.armRightFore.rotation.set(-0.34, 0, 0);
    rig.tool.rotation.set(0, 0, 0);

    if (this.farmerState === FarmerState.Scooping) {
      const k = Math.min(1, this.stateElapsed / SCOOP_SEC);
      const dip = Math.sin(k * Math.PI) * 0.5 + Math.sin(k * Math.PI * 2) * 0.08;
      rig.torso.rotation.x = 0.12 + dip * 0.42;
      rig.head.rotation.x = 0.12 + dip * 0.2;
      rig.armLeftUpper.rotation.set(-0.35 - dip * 0.35, 0, -0.14);
      rig.armLeftFore.rotation.set(-0.45, 0, 0);
      rig.armRightUpper.rotation.set(-0.78 - dip * 0.35, 0, 0.12);
      rig.armRightFore.rotation.set(-0.32 - dip * 0.25, 0, 0);
      rig.tool.rotation.x = 0.25 + dip * 0.4;
      rig.legLeft.rotation.x = 0.14;
      rig.legRight.rotation.x = -0.08;
    } else if (this.farmerState === FarmerState.Pouring) {
      const k = Math.min(1, this.stateElapsed / POUR_SEC);
      const tilt = smooth01(Math.min(1, k / 0.28)) * (1 - smooth01(Math.max(0, (k - 0.72) / 0.28)));
      rig.torso.rotation.x = 0.08 + tilt * 0.12;
      rig.head.rotation.x = 0.15 * tilt;
      rig.armLeftUpper.rotation.set(0.1, 0, -0.28 - tilt * 0.15);
      rig.armLeftFore.rotation.set(-0.35, 0, 0);
      rig.armRightUpper.rotation.set(-0.72 - tilt * 0.34, 0, 0.16);
      rig.armRightFore.rotation.set(-0.42, 0, 0);
      rig.tool.rotation.x = 0.18 + tilt * 1.32;
      rig.tool.rotation.z = tilt * 0.18;
      rig.legLeft.rotation.x = 0.09;
      rig.legRight.rotation.x = -0.06;
    } else if (this.farmerState === FarmerState.Closing || this.farmerState === FarmerState.Inside) {
      rig.torso.rotation.x = 0.03;
      rig.armLeftUpper.rotation.set(0.08, 0, -0.12);
      rig.armLeftFore.rotation.set(-0.3, 0, 0);
      rig.armRightUpper.rotation.set(-0.16, 0, 0.08);
      rig.armRightFore.rotation.set(-0.34, 0, 0);
    } else {
      const lift = this.bucketFull ? 0.14 : 0;
      rig.armRightUpper.rotation.x = -0.18 - lift;
      rig.armRightFore.rotation.x = -0.34 - lift * 0.5;
      rig.tool.rotation.x = 0.03 * sin;
    }
  }

  private updateFlag(): void {
    const wind = this.windPhase;
    this.flagPivot.rotation.y = Math.sin(wind * 1.25) * 0.1 + Math.sin(wind * 2.4 + 0.8) * 0.025;
    this.flagPivot.rotation.z = Math.sin(wind * 1.7 + 0.3) * 0.035;
    for (let i = 0; i < this.flagPanels.length; i++) {
      const panel = this.flagPanels[i];
      const amp = 0.05 + i * 0.04;
      panel.rotation.y = Math.sin(wind * 2.5 - i * 0.85) * amp +
        Math.sin(wind * 4.1 - i * 0.55) * amp * 0.22;
      panel.rotation.z = Math.sin(wind * 2.1 - i * 0.6) * 0.035 * (i + 1) * 0.55;
    }
    this.signPivot.rotation.z = Math.sin(wind * 2.2 + 0.4) * 0.15 + Math.sin(wind * 3.6) * 0.04;
    this.signPivot.rotation.x = Math.sin(wind * 1.6) * 0.08;
    this.mast.rotation.x = 0.035 + Math.sin(wind * 0.9) * 0.005;
    this.mast.rotation.z = 0.075 + Math.sin(wind * 0.7 + 0.5) * 0.004;
  }

  private updateSmoke(dt: number, working: boolean): void {
    this.smokePhase += dt * (working ? 0.42 : 0.26);
    const lift = working ? 1 : 0.72;
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const puff = this.smokePuffs[i];
      const t = (this.smokePhase + i / this.smokePuffs.length) % 1;
      if (t > 0.94) {
        puff.visible = false;
        this.smokeMaterials[i].opacity = 0;
        continue;
      }
      puff.visible = true;
      const drift = t * t;
      puff.position.set(
        SMOKE_ORIGIN.x + Math.sin(i * 2.1 + t * 4.4) * 0.09 * t + drift * 0.34,
        SMOKE_ORIGIN.y - 0.14 + t * 0.95 * lift,
        SMOKE_ORIGIN.z + Math.cos(i * 1.7 + t * 3.8) * 0.07 * t + drift * 0.16
      );
      puff.rotation.set(i * 0.6 + t * 0.8, i * 1.1, t * 0.5);
      const scale = (working ? 0.28 : 0.22) + t * (working ? 1.08 : 0.86);
      puff.scale.set(scale * 1.12, scale * 0.86, scale);
      const fade = Math.min(1, t / 0.16) * Math.min(1, (0.94 - t) / 0.42);
      this.smokeMaterials[i].opacity = fade * (working ? 0.44 : 0.28);
    }
  }

  private updatePourFx(): void {
    if (!this.pourActive) {
      this.pourFx.visible = false;
      return;
    }
    this.pourStream.position.y = TROUGH_TOP_Y + 0.12 + Math.sin(this.workPhase * 9) * 0.006;
    this.pourStream.scale.set(1 + Math.sin(this.workPhase * 13) * 0.12, 1, 1);
    for (let i = 0; i < this.grainBits.length; i++) {
      const t = (this.workPhase * 1.8 + i / this.grainBits.length) % 1;
      const bit = this.grainBits[i];
      bit.position.set(
        TROUGH_X + 0.06 + Math.sin(i * 2.3 + t * 4) * 0.045 * t,
        TROUGH_TOP_Y + 0.15 - t * 0.13,
        TROUGH_Z - 0.34 + Math.cos(i * 1.7 + t * 3) * 0.1 * t
      );
      bit.scale.setScalar(0.75 + t * 0.55);
    }
  }

  public sync(building: Building): void {
    this.inputFill = Math.min(1, Math.max(0, building.getInputFill()));
    const outputFill = Math.min(1, Math.max(0, building.getOutputFill()));
    const inputUnits = this.inputFill * INPUT_MAX;
    const troughHeight = 0.018 + this.inputFill * 0.105;
    this.troughGrain.visible = inputUnits > 0.35;
    this.troughGrain.scale.set(
      0.09 + this.inputFill * 0.026,
      troughHeight,
      0.3 + this.inputFill * 0.06
    );
    this.troughGrain.position.y = 0.275 + troughHeight * 0.65;
    this.chestGrain.visible = inputUnits > 0.2;
    const chestHeight = 0.025 + this.inputFill * 0.085;
    this.chestGrain.scale.set(
      0.22 * (0.7 + this.inputFill * 0.3),
      chestHeight,
      0.095 * (0.7 + this.inputFill * 0.3)
    );
    this.chestGrain.position.y = CHEST_TOP_Y + chestHeight * 0.28;
    const outputCount = Math.min(OUTPUT_MAX, Math.max(0, Math.round(outputFill * OUTPUT_MAX)));
    for (let i = 0; i < this.outputPigs.length; i++) {
      this.outputPigs[i].visible = i < outputCount;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsedTicks = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    const dt = Math.min(0.25, elapsedTicks * 0.1);
    this.windPhase += dt;
    this.herd.update(dt, working, this.inputFill);
    this.updateFarmer(dt, working);
    this.updateFlag();
    this.updateSmoke(dt, working);
    this.updatePourFx();
    for (let i = 0; i < this.outputPigs.length; i++) {
      const pig = this.outputPigs[i];
      if (!pig.visible) continue;
      const base = this.outputBase[i];
      pig.position.y = base.y + Math.abs(Math.sin(this.windPhase * 2.1 + i * 1.4)) * 0.008;
      pig.rotation.y += Math.sin(this.windPhase * 0.9 + i * 1.7) * 0.002;
    }
  }
}

export function createPigFarmModel(): PigFarmModel {
  return new PigFarmModel();
}
