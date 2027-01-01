import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  CANVAS, CANVAS_DARK, CHARCOAL, EMBER, IRON, LOG_END, PLANK, PLANK_LIGHT, ROPE, RUST,
  STONE, STONE_DARK, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck, addRope,
  disableShadows, enableShadows, makeCrate, makeOpenCrate, part, standardMaterial
} from "./BuildingParts";
import { LogPile, PigPile, SaltPorkPile, makeSaltPork } from "./ResourceProps";
import { SmokehouseSmoke } from "./SmokehouseSmoke";
import {
  SMOKEHOUSE_PIRATE_LAYOUT, SmokehousePirateRig, createSmokehousePirateRig
} from "./SmokehousePirate";

const INPUT_MAX = getBuildingDef(BuildingType.Smokehouse).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Smokehouse).outputBufferMax;
const TAU = Math.PI * 2;

const DECK_Y = 0.1;
const WALL_BASE = 0.12;
const SHED_X = -0.64;
const SHED_Z = -0.52;
const SHED_W = 1.34;
const SHED_D = 1.16;
const SHED_FRONT_Z = SHED_Z + SHED_D * 0.5;
const WALL_TOP = 1.12;
const DOOR_X = -0.63;
const DOOR_W = 0.42;
const DOOR_H = 0.72;
const DOOR_HINGE_X = DOOR_X - DOOR_W * 0.5;
const DOOR_OPEN_ANGLE = 1.2;
const BARREL_X = 0.42;
const BARREL_Z = -0.38;
const SMOKE_ORIGIN = new THREE.Vector3(BARREL_X + 0.02, 1.07, BARREL_Z + 0.01);
const RAIL_Y = 1.09;
const RAIL_Z = 0.32;
const FRESH_HOOK_X = 0.62;

const WORKER_SCALE = 0.92;
const WALK_SPEED = 0.76;
const DOOR_SEC = 0.28;
const ENTER_SEC = 0.24;
const PICK_SEC = 0.62;
const HANG_SEC = 0.76;
const TEND_SEC = 1.45;
const PLACE_SEC = 0.6;

const DOOR_THRESHOLD = { x: DOOR_X, z: 0.27 };
const INPUT_SPOT = { x: -0.73, z: 0.66 };
const INPUT_CRATE = { x: -1.1, z: 0.69 };
const RAIL_SPOT = { x: FRESH_HOOK_X, z: 0.65 };
const SMOKE_SPOT = { x: 0.45, z: 0.31 };
const OUTPUT_SPOT = { x: 0.72, z: 0.68 };
const OUTPUT_STACK = { x: 1.1, z: 0.66 };

const BOARD_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.018);
const SKEWER_GEO = new THREE.CylinderGeometry(0.011, 0.011, 0.2, 5);
const SALT_GEO = new THREE.SphereGeometry(0.1, 9, 6);
const SAUSAGE_GEO = new THREE.CapsuleGeometry(0.028, 0.075, 3, 6);
const LOG_BLOCK_GEO = new THREE.CylinderGeometry(0.16, 0.17, 0.24, 10);
const BONE_GEO = new THREE.CylinderGeometry(0.014, 0.018, 0.08, 5);

// Local palette: tarred boards, soot, salt, cured meat and warm hearth fire.
const TAR = standardMaterial(0x2e2926, 0.94, 0.02, true, true);
const TAR_LIGHT = standardMaterial(0x493f37, 0.93, 0.02, true, true);
const CHAR_WOOD = standardMaterial(0x36271f, 0.96, 0.03, true, true);
const SOOT = standardMaterial(0x1d1917, 0.98, 0.01, true, true);
const DARK_INNER = standardMaterial(0x120e0c, 0.98, 0.0);
const SALT = standardMaterial(0xf2e8d5, 0.95, 0.0, false, true);
const BURLAP = standardMaterial(0xbf9d68, 0.95, 0.01, true, true);
const BURLAP_DARK = standardMaterial(0x987a4d, 0.96, 0.01, true, true);
const CURED_MEAT = standardMaterial(0xa8433a, 0.86, 0.02, false, true);
const CURED_RIND = standardMaterial(0x762d27, 0.9, 0.02, false, true);
const CURED_FAT = standardMaterial(0xe7cfad, 0.9, 0.01, false, true);
const SAUSAGE = standardMaterial(0x8c3a30, 0.88, 0.02, false, true);
const SAUSAGE_PALE = standardMaterial(0xa64f40, 0.88, 0.02, false, true);
const WINDOW_GLOW = WINDOW_LIT.clone();
const IRON_DARK = standardMaterial(0x2a303a, 0.5, 0.55, false, true);
const CURED_STEEL = standardMaterial(0xa8b2bd, 0.34, 0.55, false, true);

interface SwayPart {
  readonly pivot: THREE.Group;
  readonly phase: number;
  readonly amplitude: number;
}

interface ActorPoint { readonly x: number; readonly z: number; }

enum ActorState {
  Inside, Opening, ToInput, Picking, ToRail, Hanging, ToSmoke, Tending, ToOutput, Placing,
  Returning, Entering, Closing
}

function smooth01(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

function lerpAngle(a: number, b: number, t: number): number {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
}

function board(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number,
  w: number, h: number, d: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, BOARD_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(w, h, d);
  return mesh;
}

function makeHangingHam(vertical = true): THREE.Group {
  const ham = makeSaltPork(0);
  ham.scale.setScalar(0.56);
  if (vertical) ham.rotation.z = Math.PI / 2 + 0.08;
  const hanger = new THREE.Group();
  hanger.add(ham);
  return hanger;
}

function makeSausageString(count: number): THREE.Group {
  const group = new THREE.Group();
  const rope = part(group, SKEWER_GEO, WOOD_DARK, 0, -count * 0.085 - 0.02, 0);
  rope.scale.y = count * 0.9;
  for (let i = 0; i < count; i++) {
    const y = -0.1 - i * 0.095;
    const link = part(group, SAUSAGE_GEO, i % 2 === 0 ? SAUSAGE : SAUSAGE_PALE,
      (i % 2 === 0 ? 1 : -1) * 0.035, y, 0.01 * ((i % 3) - 1), 0, 0, 1.15);
    link.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.55;
  }
  const knot = part(group, new THREE.CylinderGeometry(0.012, 0.016, 0.11, 5), ROPE,
    0, -0.045, 0);
  knot.rotation.z = 0.04;
  return group;
}

/**
 * Smokehouse (3x3): a crooked tarred shed and patched lean-to canopy wrapped around
 * an iron-banded smoking barrel on a glowing stone hearth. The barrel's thick smoke
 * column is the constant anchor; hams, sausage strings and a ham sign sway under the
 * roof. The pig pens feed the input crate and cured hams grow on the output bench with
 * the buffers. A soot-stained pirate smoker emerges with his gaff, hangs a pig, stokes
 * the fire and carries a finished ham to the bench while the Workshop runs; in idle
 * he stays inside, the door closes and the smoke settles to a lazy wisp.
 */
export class SmokehouseModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly inputPigs = new PigPile(INPUT_MAX);
  private readonly outputPile = new SaltPorkPile(OUTPUT_MAX);
  private readonly inputRoot = new THREE.Group();
  private readonly outputRoot = new THREE.Group();
  private readonly doorPivot = new THREE.Group();
  private readonly swayParts: SwayPart[] = [];
  private readonly smoke = new SmokehouseSmoke(SMOKE_ORIGIN);
  private readonly smokeGroup = new THREE.Group();
  private readonly freshCatch = new THREE.Group();
  private readonly emberMaterial = EMBER.clone();
  private readonly fireLight = new THREE.PointLight(0xff6a1f, 0.5, 3.2, 2);
  private readonly pirate: SmokehousePirateRig = createSmokehousePirateRig();
  private readonly barrelGroup = new THREE.Group();

  private lastTime: number | null = null;
  private windPhase = 0;
  private firePhase = 0;
  private actorState = ActorState.Inside;
  private stateElapsed = 0;
  private actorX = DOOR_THRESHOLD.x;
  private actorZ = DOOR_THRESHOLD.z - 0.06;
  private heading = 0;
  private route: readonly ActorPoint[] = [];
  private routeIndex = 0;
  private walkPhase = 0;
  private workPhase = 0;
  private doorOpen = 0;
  private tending = false;

  public constructor() {
    addCrookedDeck(this.root, 11, WOOD_DARK, WOOD, 2.86, 2.86);
    this.addShed();
    this.addCanopy();
    this.addSmoker();
    this.addHangingGarlands();
    this.addSign();
    this.addInputCrate();
    this.addOutputBench();
    this.addBrineAndFuel();
    this.addFreshCatch();
    this.addPirate();

    this.root.add(this.smokeGroup);
    this.smokeGroup.add(this.smoke.root);
    this.root.add(this.fireLight);
    this.fireLight.position.set(BARREL_X + 0.05, DECK_Y + 0.26, BARREL_Z + 0.32);

    enableShadows(this.root);
    disableShadows(this.inputRoot);
    disableShadows(this.outputRoot);
    disableShadows(this.doorPivot);
    disableShadows(this.smokeGroup);
    disableShadows(this.freshCatch);
    disableShadows(this.pirate.root);
    for (const sway of this.swayParts) disableShadows(sway.pivot);
    disableShadows(this.barrelGroup);
  }

  // --- Crooked shed and its open door ---

  private addShed(): void {
    board(this.root, DARK_INNER, SHED_X, WALL_BASE + 0.48, SHED_Z, SHED_W - 0.1, 0.96, SHED_D - 0.1);
    const wallH = WALL_TOP - WALL_BASE;
    // Back wall: six uneven tarred boards.
    for (let i = 0; i < 6; i++) {
      const x = -1.29 + (i + 0.5) * (SHED_W / 6);
      const h = wallH + ((i * 7) % 5 - 2) * 0.018;
      board(this.root, i % 2 === 0 ? WOOD_DARK : TAR_LIGHT,
        x, WALL_BASE + h * 0.5, SHED_Z - SHED_D * 0.5 - 0.02,
        SHED_W / 6 - 0.012, h, 0.055, (i % 3 - 1) * 0.014, 0, (i % 3 - 1) * 0.018);
    }
    // Left wall: five boards along z.
    for (let i = 0; i < 5; i++) {
      const z = SHED_Z - SHED_D * 0.5 + (i + 0.5) * (SHED_D / 5);
      const h = wallH + ((i * 5) % 4 - 1.5) * 0.02;
      board(this.root, i % 2 === 0 ? WOOD_DARK : TAR,
        SHED_X - SHED_W * 0.5 - 0.02, WALL_BASE + h * 0.5, z,
        0.055, h, SHED_D / 5 - 0.012, (i % 3 - 1) * 0.022, 0, 0.012 * (i - 2));
    }
    // Right wall under the canopy, mostly hidden by the smoker.
    for (let i = 0; i < 5; i++) {
      const z = SHED_Z - SHED_D * 0.5 + (i + 0.5) * (SHED_D / 5);
      const h = wallH - 0.06 + ((i * 3) % 3) * 0.02;
      board(this.root, i % 2 === 0 ? TAR_LIGHT : WOOD_DARK,
        SHED_X + SHED_W * 0.5 + 0.015, WALL_BASE + h * 0.5, z,
        0.05, h, SHED_D / 5 - 0.014, (i % 2) * 0.015, 0, -0.015);
    }
    // Front wall: planks left and right of the doorway, plus a lintel.
    const frontZ = SHED_FRONT_Z + 0.025;
    for (let i = 0; i < 2; i++) {
      const x = -1.29 + (i + 0.5) * 0.22;
      board(this.root, i % 2 === 0 ? WOOD_DARK : TAR_LIGHT,
        x, WALL_BASE + wallH * 0.5, frontZ, 0.2, wallH, 0.055, 0.01, 0, (i - 0.5) * 0.03);
    }
    for (let i = 0; i < 2; i++) {
      const x = -0.41 + (i + 0.5) * 0.215;
      board(this.root, i % 2 === 0 ? TAR : WOOD_DARK,
        x, WALL_BASE + wallH * 0.5, frontZ, 0.195, wallH, 0.055, -0.015, 0, (i - 0.5) * 0.025);
    }
    board(this.root, WOOD_DARK, DOOR_X, WALL_BASE + DOOR_H + 0.1, frontZ, 0.52, 0.15, 0.06, 0, 0, 0.02);
    board(this.root, WOOD, DOOR_HINGE_X - 0.035, WALL_BASE + DOOR_H * 0.5, frontZ + 0.01,
      0.055, DOOR_H + 0.05, 0.075, 0, 0, 0.015);
    board(this.root, WOOD_DARK, DOOR_HINGE_X + DOOR_W + 0.035, WALL_BASE + DOOR_H * 0.5, frontZ + 0.01,
      0.06, DOOR_H + 0.06, 0.075, 0, 0, -0.02);
    // Patched battens, soot streaks and a leaning gaff break up the tarred back and left walls.
    board(this.root, WOOD, SHED_X - 0.02, WALL_BASE + 0.5, SHED_Z - SHED_D * 0.5 - 0.055, 1.24, 0.075, 0.03, 0, 0, 0.03);
    board(this.root, WOOD_DARK, SHED_X + 0.03, WALL_BASE + 0.86, SHED_Z - SHED_D * 0.5 - 0.054, 1.16, 0.06, 0.028, 0, 0, -0.025);
    board(this.root, WOOD, SHED_X - 0.34, WALL_BASE + 0.27, SHED_Z - SHED_D * 0.5 - 0.057, 0.26, 0.34, 0.028, 0, 0, 0.12);
    board(this.root, TAR_LIGHT, SHED_X + 0.3, WALL_BASE + 0.68, SHED_Z - SHED_D * 0.5 - 0.058, 0.36, 0.26, 0.026, 0, 0, -0.08);
    board(this.root, SOOT, SHED_X - 0.72, WALL_BASE + 0.66, SHED_Z - SHED_D * 0.5 - 0.06, 0.17, 0.42, 0.02, 0, 0, -0.2);
    addBeam(this.root, new THREE.Vector3(SHED_X - SHED_W * 0.5 - 0.06, WALL_BASE + 0.14, -1.02),
      new THREE.Vector3(SHED_X - SHED_W * 0.5 - 0.06, WALL_BASE + 0.88, 0.0), 0.065, WOOD);
    board(this.root, WOOD, SHED_X - SHED_W * 0.5 - 0.06, WALL_BASE + 0.48, -0.48, 0.035, 0.32, 0.32, 0.08, 0, 0.02);
    board(this.root, TAR_LIGHT, SHED_X - SHED_W * 0.5 - 0.062, WALL_BASE + 0.76, -0.72, 0.032, 0.2, 0.2, -0.06, 0, 0.1);
    addBeam(this.root, new THREE.Vector3(-1.47, DECK_Y + 0.02, -0.18),
      new THREE.Vector3(-1.4, 1.05, -0.3), 0.025, WOOD_DARK);
    part(this.root, new THREE.TorusGeometry(0.05, 0.013, 5, 8, Math.PI * 1.3), IRON,
      -1.39, 1.09, -0.31, 0, 0.3, 0.4);
    // Corner posts and a crooked ridge beam.
    for (const [x, z] of [[-1.3, -1.1], [0.02, -1.1], [-1.3, 0.06], [0.02, 0.06]]) {
      addBeam(this.root, new THREE.Vector3(x, DECK_Y, z), new THREE.Vector3(x + 0.02, WALL_TOP + 0.05, z - 0.01), 0.075, WOOD_DARK);
    }
    addBeam(this.root, new THREE.Vector3(-1.31, WALL_TOP + 0.08, -1.1),
      new THREE.Vector3(-1.29, WALL_TOP + 0.15, 0.09), 0.07, WOOD_DARK);

    // Sagging single-slope roof with overlapping boards and tar patches.
    const roofPieces = 4;
    for (let i = 0; i < roofPieces; i++) {
      const z = -0.94 + i * 0.37;
      board(this.root, i % 2 === 0 ? TAR : WOOD_DARK,
        SHED_X + 0.03, 1.26 - (i % 2) * 0.012, z, 1.62, 0.07, 0.4, -0.02 + (i % 2) * 0.03, 0.015 * (i - 1.5), -0.17);
    }
    board(this.root, TAR_LIGHT, -0.8, 1.315, -0.35, 0.58, 0.025, 0.44, 0.015, 0.14, -0.17);
    board(this.root, RUST, 0.15, 1.245, -0.57, 0.38, 0.024, 0.32, -0.02, -0.1, -0.17);
    board(this.root, CANVAS_DARK, -0.25, 1.275, 0.1, 0.44, 0.028, 0.3, 0.03, 0.06, -0.17);
    addRope(this.root, new THREE.Vector3(-0.75, 1.36, 0.12), new THREE.Vector3(-0.62, 1.38, -0.12), 0.018);
    addRope(this.root, new THREE.Vector3(0.16, 1.25, 0.09), new THREE.Vector3(0.1, 1.29, 0.02), 0.016);

    // Open doorway, door leaf and a warm little window in the front wall.
    this.addDoor(frontZ);
    this.addWindow(-0.215, WALL_BASE + 0.58, frontZ + 0.04);
  }

  private addDoor(frontZ: number): void {
    this.doorPivot.position.set(DOOR_HINGE_X, WALL_BASE + DOOR_H * 0.5, frontZ + 0.04);
    this.root.add(this.doorPivot);
    const leaf = new THREE.Group();
    this.doorPivot.add(leaf);
    for (let i = 0; i < 3; i++) {
      const w = DOOR_W / 3 - 0.008;
      board(leaf, i % 2 === 0 ? WOOD_DARK : TAR_LIGHT,
        DOOR_W * 0.5 + (i - 1) * (DOOR_W / 3), 0, 0.02 + (i % 2) * 0.012,
        w, DOOR_H - 0.02, 0.05, 0, 0, 0.02 * (i - 1));
    }
    board(leaf, WOOD_DARK, DOOR_W * 0.5, 0.16, 0.06, DOOR_W * 0.94, 0.07, 0.035, 0, 0, -0.05);
    board(leaf, WOOD_DARK, DOOR_W * 0.5, -0.14, 0.06, DOOR_W * 0.94, 0.065, 0.035, 0, 0, 0.04);
    board(leaf, IRON_DARK, DOOR_W * 0.1, 0.2, 0.07, 0.1, 0.045, 0.02);
    board(leaf, IRON_DARK, DOOR_W * 0.1, -0.16, 0.07, 0.1, 0.045, 0.02);
    part(leaf, new THREE.TorusGeometry(0.035, 0.011, 5, 9), IRON,
      DOOR_W - 0.065, 0.02, 0.075, Math.PI / 2);
    board(leaf, SOOT, -DOOR_W * 0.27, 0.06, 0.052, 0.085, 0.19, 0.018, 0, 0, -0.08);
  }

  private addWindow(x: number, y: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    this.root.add(group);
    board(group, WOOD_DARK, 0, 0, 0, 0.3, 0.33, 0.06);
    board(group, WINDOW_GLOW, 0, 0, 0.038, 0.2, 0.23, 0.018);
    board(group, WOOD_PALE, 0, 0, 0.054, 0.025, 0.24, 0.02);
    board(group, WOOD_PALE, 0, 0.0, 0.054, 0.21, 0.025, 0.02);
    board(group, PLANK, 0, 0.175, 0.07, 0.34, 0.045, 0.13, -0.22);
    board(group, TAR_LIGHT, -0.2, 0.015, 0.04, 0.1, 0.28, 0.035, 0, 0.32, 0.06);
    board(group, TAR_LIGHT, 0.2, 0.015, 0.04, 0.1, 0.28, 0.035, 0, -0.32, -0.06);
  }

  // --- Patched lean-to canopy with a smoke hole over the barrel ---

  private addCanopy(): void {
    const posts: readonly (readonly [number, number, number])[] = [
      [0.08, -1.03, 1.22], [1.23, -0.98, 1.38], [0.1, 0.4, 1.2], [1.2, 0.36, 1.36]
    ];
    for (let i = 0; i < posts.length; i++) {
      const [x, z, top] = posts[i];
      addBeam(this.root, new THREE.Vector3(x, DECK_Y, z),
        new THREE.Vector3(x + (i % 2 === 0 ? -0.045 : 0.055), top, z - 0.02), 0.07, WOOD_DARK);
      part(this.root, new THREE.TorusGeometry(0.062, 0.018, 5, 9), ROPE,
        x, top - 0.13, z, Math.PI / 2, 0, 0.1 * (i - 1.5));
    }
    addBeam(this.root, new THREE.Vector3(0.04, 1.2, 0.4), new THREE.Vector3(1.28, 1.37, 0.36), 0.07, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.04, 1.22, -1.03), new THREE.Vector3(1.28, 1.39, -0.98), 0.065, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(1.23, 1.11, -1.0), new THREE.Vector3(1.2, 1.09, 0.38), 0.065, WOOD_DARK);
    for (let i = 0; i < 4; i++) {
      const z = -0.98 + i * 0.44;
      addBeam(this.root, new THREE.Vector3(0.02, 1.17 + i * 0.012, z),
        new THREE.Vector3(1.29, 1.35 + i * 0.012, z - 0.02 + (i % 2) * 0.03), 0.045, WOOD);
    }
    // Roof strips leave an irregular open vent around z = -0.3 above the smoke barrel.
    const panels: readonly (readonly [number, number, number, THREE.Material])[] = [
      [-0.89, 1.27, 0.36, TAR],
      [-0.6, 1.3, 0.3, WOOD_DARK],
      [0.14, 1.34, 0.32, TAR_LIGHT],
      [0.39, 1.36, 0.24, TAR_LIGHT]
    ];
    for (let i = 0; i < panels.length; i++) {
      const [z, y, depth, mat] = panels[i];
      board(this.root, mat, 0.64, y, z, 1.42 + (i % 2) * 0.06, 0.06, depth,
        -0.02 + (i % 2) * 0.025, 0.025 * (i - 1.5), 0.13);
    }
    // Charred splintered boards framing the smoke hole.
    board(this.root, CHAR_WOOD, 0.44, 1.3, -0.41, 0.52, 0.05, 0.13, 0.03, 0.03, 0.13);
    board(this.root, CHAR_WOOD, 0.88, 1.33, -0.4, 0.34, 0.05, 0.12, 0.04, -0.08, 0.2);
    board(this.root, CANVAS_DARK, 0.86, 1.36, 0.02, 0.66, 0.025, 0.26, 0.015, 0.08, 0.14);
    board(this.root, RUST, 0.93, 1.4, 0.35, 0.38, 0.022, 0.19, 0.03, 0.05, 0.14);
    board(this.root, PLANK, 0.3, 1.33, 0.37, 0.26, 0.03, 0.12, 0.01, -0.08, 0.16);
    board(this.root, CANVAS_DARK, 0.62, 1.4, 0.3, 0.5, 0.022, 0.16, 0.02, -0.04, 0.14);
    board(this.root, TAR, 0.22, 1.28, 0.21, 0.34, 0.05, 0.2, -0.02, 0.12, 0.08);
    addRope(this.root, new THREE.Vector3(0.12, 1.26, 0.38), new THREE.Vector3(0.78, 1.38, 0.24), 0.017);
    addRope(this.root, new THREE.Vector3(0.8, 1.38, 0.25), new THREE.Vector3(1.2, 1.31, 0.39), 0.017);
    // Sagging rail under the canopy front, carrying the ham garlands.
    addBeam(this.root, new THREE.Vector3(0.07, RAIL_Y, RAIL_Z),
      new THREE.Vector3(1.24, RAIL_Y - 0.04, RAIL_Z - 0.02), 0.055, WOOD_DARK);
    addRope(this.root, new THREE.Vector3(0.2, RAIL_Y + 0.02, RAIL_Z), new THREE.Vector3(0.15, 1.28, 0.37), 0.014);
    addRope(this.root, new THREE.Vector3(1.05, RAIL_Y - 0.02, RAIL_Z), new THREE.Vector3(1.16, 1.32, 0.33), 0.014);
  }

  // --- The hulking smoking barrel on its stone hearth ---

  private addSmoker(): void {
    // Stone hearth blocks around a glowing ember bed.
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * TAU + 0.25;
      if (Math.cos(angle) > 0.75) continue;
      const x = BARREL_X + Math.sin(angle) * 0.4;
      const z = BARREL_Z + Math.cos(angle) * 0.37;
      const block = board(this.root, i % 2 === 0 ? STONE : STONE_DARK,
        x, DECK_Y + 0.07 + (i % 2) * 0.015, z, 0.24, 0.14, 0.18,
        0.05 * (i % 3 - 1), angle, 0.06 * (i % 2));
      block.scale.y += (i % 3) * 0.016;
    }
    const bed = part(this.root, new THREE.CylinderGeometry(0.23, 0.29, 0.11, 9), SOOT,
      BARREL_X, DECK_Y + 0.12, BARREL_Z + 0.05);
    bed.scale.z = 0.9;
    const embers = part(this.root, new THREE.SphereGeometry(0.15, 9, 5), this.emberMaterial,
      BARREL_X, DECK_Y + 0.14, BARREL_Z + 0.24, 0, 0, 0);
    embers.scale.set(1.05, 0.34, 0.7);
    for (let i = 0; i < 5; i++) {
      part(this.root, new THREE.SphereGeometry(0.038, 6, 4), this.emberMaterial,
        BARREL_X - 0.18 + i * 0.09, DECK_Y + 0.175, BARREL_Z + 0.28 + (i % 2) * 0.07);
    }

    // Iron-banded barrel smoker: open-topped, leaning slightly, charred wood.
    const profile: readonly (readonly [number, number])[] = [
      [0.25, 0], [0.305, 0.2], [0.33, 0.42], [0.315, 0.63], [0.265, 0.79]
    ];
    const barrelGeo = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)), 14
    );
    this.barrelGroup.position.set(BARREL_X, DECK_Y + 0.17, BARREL_Z);
    this.barrelGroup.rotation.set(-0.035, 0.12, 0.055);
    this.root.add(this.barrelGroup);
    part(this.barrelGroup, barrelGeo, CHAR_WOOD, 0, 0, 0);
    part(this.barrelGroup, new THREE.CircleGeometry(0.25, 14), CHAR_WOOD,
      0, 0.012, 0, -Math.PI / 2);
    part(this.barrelGroup, new THREE.CircleGeometry(0.258, 14), SOOT,
      0, 0.71, 0, -Math.PI / 2);
    part(this.barrelGroup, new THREE.SphereGeometry(0.19, 9, 5), this.emberMaterial,
      0, 0.56, 0.09, 0.3, 0, 0.08).scale.set(1, 0.35, 0.72);
    const hoops: readonly (readonly [number, number, number])[] = [
      [0.2, 0.307, 0.021], [0.43, 0.333, 0.024], [0.66, 0.315, 0.022]
    ];
    for (const [y, r, tube] of hoops) {
      part(this.barrelGroup, new THREE.TorusGeometry(r, tube, 6, 18), IRON,
        0, y, 0, Math.PI / 2);
    }
    part(this.barrelGroup, new THREE.TorusGeometry(0.265, 0.026, 6, 18), IRON_DARK,
      0, 0.79, 0, Math.PI / 2);
    // Vertical stave seams make the low-poly silhouette read as a wooden barrel.
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.12;
      const seam = board(this.barrelGroup, i % 3 === 0 ? SOOT : WOOD_DARK,
        Math.sin(a) * 0.315, 0.4, Math.cos(a) * 0.315, 0.04, 0.72, 0.03,
        0, a, 0.018 * Math.sin(a * 2));
      seam.scale.x = 0.8;
    }
    // Askew lid leaning on the hearth side.
    const lid = new THREE.Group();
    lid.position.set(BARREL_X + 0.48, DECK_Y + 0.24, BARREL_Z - 0.37);
    lid.rotation.set(0.1, 0.3, -0.34);
    this.root.add(lid);
    part(lid, new THREE.CylinderGeometry(0.29, 0.29, 0.055, 12), WOOD_DARK, 0, 0, 0);
    part(lid, new THREE.TorusGeometry(0.24, 0.022, 5, 14), IRON, 0, 0.035, 0, Math.PI / 2);
    part(lid, new THREE.BoxGeometry(0.09, 0.075, 0.09), IRON_DARK, 0, 0.06, 0);
    // A hand bellows beside the hearth and a soot-stained poker leaning on it.
    board(this.root, WOOD, BARREL_X - 0.45, DECK_Y + 0.19, BARREL_Z + 0.18, 0.25, 0.025, 0.16, 0.1, 0.35, -0.25);
    board(this.root, CANVAS_DARK, BARREL_X - 0.45, DECK_Y + 0.17, BARREL_Z + 0.17, 0.22, 0.12, 0.1, 0.1, 0.35, -0.25);
    addBeam(this.root, new THREE.Vector3(BARREL_X - 0.28, DECK_Y + 0.15, BARREL_Z + 0.29),
      new THREE.Vector3(BARREL_X - 0.38, DECK_Y + 0.48, BARREL_Z + 0.2), 0.025, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(BARREL_X - 0.38, DECK_Y + 0.48, BARREL_Z + 0.2),
      new THREE.Vector3(BARREL_X - 0.31, DECK_Y + 0.58, BARREL_Z + 0.17), 0.028, IRON);
  }

  private addHangingGarlands(): void {
    const positions: readonly (readonly [number, number, number, boolean])[] = [
      [0.17, 0.34, 0.42, true], [0.31, 0.3, 0.34, false], [0.91, 0.4, 0.46, true],
      [1.08, 0.36, 0.38, false], [0.79, 0.25, 0.3, true]
    ];
    for (let i = 0; i < positions.length; i++) {
      const [x, drop, amplitude, ham] = positions[i];
      const pivot = new THREE.Group();
      pivot.position.set(x, RAIL_Y - 0.02, RAIL_Z + 0.04);
      this.root.add(pivot);
      const cord = part(pivot, SKEWER_GEO, ROPE, 0, -drop * 0.45, 0);
      cord.scale.y = drop * 0.9;
      if (ham) {
        const cluster = new THREE.Group();
        cluster.position.y = -drop;
        cluster.add(makeHangingHam(true));
        const second = makeHangingHam(true);
        second.scale.setScalar(0.8);
        second.position.set(0.06, -0.14, 0.02);
        second.rotation.z = 0.16;
        cluster.add(second);
        pivot.add(cluster);
      } else {
        const sausages = makeSausageString(3);
        sausages.position.y = -drop + 0.05;
        pivot.add(sausages);
        const sausages2 = makeSausageString(2);
        sausages2.position.set(0.065, -drop + 0.02, 0);
        pivot.add(sausages2);
      }
      this.swayParts.push({ pivot, phase: i * 1.37, amplitude });
    }
    // Two extra garlands strung from the shed roof corner to the canopy.
    for (let i = 0; i < 2; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(-0.03, 1.12, -0.3 + i * 0.52);
      this.root.add(pivot);
      for (let j = 0; j < 3; j++) {
        const sausage = makeSausageString(2);
        sausage.position.set(0.11 + j * 0.12, -0.05 - Math.sin(j * 1.4) * 0.04, 0);
        pivot.add(sausage);
      }
      this.swayParts.push({ pivot, phase: 3.4 + i * 1.9, amplitude: 0.2 });
    }
  }

  private addSign(): void {
    addBeam(this.root, new THREE.Vector3(-0.25, 1.01, SHED_FRONT_Z + 0.08),
      new THREE.Vector3(-0.24, 1.05, SHED_FRONT_Z + 0.34), 0.035, IRON_DARK);
    const pivot = new THREE.Group();
    pivot.position.set(-0.24, 1.02, SHED_FRONT_Z + 0.32);
    this.root.add(pivot);
    const chain = part(pivot, SKEWER_GEO, IRON, 0, -0.09, 0);
    chain.scale.y = 0.85;
    const boardMesh = board(pivot, WOOD_DARK, 0, -0.33, 0, 0.36, 0.3, 0.045, 0, 0.02, 0.06);
    boardMesh.rotation.y = 0.06;
    board(pivot, WOOD_PALE, 0.005, -0.33, 0.03, 0.29, 0.23, 0.022, 0, 0.04, 0.06);
    // Painted bone-in ham emblem.
    const ham = makeSaltPork(2);
    ham.scale.setScalar(0.58);
    ham.position.set(-0.01, -0.38, 0.055);
    ham.rotation.set(0, 0.06, 0.06);
    pivot.add(ham);
    part(pivot, BONE_GEO, CURED_FAT, 0.045, -0.29, 0.07, 0, 0, -0.5).scale.setScalar(0.8);
    this.swayParts.push({ pivot, phase: 0.8, amplitude: 0.16 });
  }

  private addInputCrate(): void {
    const crate = makeOpenCrate(WOOD, WOOD_DARK);
    crate.scale.setScalar(1.08);
    crate.position.set(INPUT_CRATE.x, DECK_Y, INPUT_CRATE.z);
    crate.rotation.y = 0.16;
    this.root.add(crate);
    this.inputRoot.position.set(INPUT_CRATE.x - 0.01, DECK_Y + 0.1, INPUT_CRATE.z - 0.01);
    this.inputRoot.rotation.y = 0.16;
    this.inputPigs.root.scale.setScalar(0.66);
    this.inputRoot.add(this.inputPigs.root);
    this.root.add(this.inputRoot);
    board(this.root, PLANK, INPUT_CRATE.x + 0.02, DECK_Y + 0.345, INPUT_CRATE.z, 0.39, 0.035, 0.05, 0, 0.16, 0.02);
    // A little chalk tally board leaning against the crate.
    board(this.root, CHARCOAL, INPUT_CRATE.x + 0.33, DECK_Y + 0.25, INPUT_CRATE.z - 0.05, 0.22, 0.28, 0.03, -0.28, 0.2, 0.05);
    for (let i = 0; i < 3; i++) {
      board(this.root, SALT, INPUT_CRATE.x + 0.325, DECK_Y + 0.2 + i * 0.055, INPUT_CRATE.z - 0.023,
        0.11 - i * 0.015, 0.014, 0.01, -0.28, 0.2, 0.02);
    }
  }

  private addOutputBench(): void {
    // Crooked display bench: crate foot, wide plank top and a salt-dusted label slat.
    const base = makeCrate(WOOD, WOOD_DARK);
    base.scale.set(0.92, 0.82, 0.92);
    base.position.set(OUTPUT_STACK.x, DECK_Y, OUTPUT_STACK.z);
    base.rotation.y = -0.12;
    this.root.add(base);
    const topY = DECK_Y + 0.285;
    board(this.root, WOOD_PALE, OUTPUT_STACK.x, topY, OUTPUT_STACK.z, 0.44, 0.055, 0.4, 0.02, -0.12, -0.03);
    board(this.root, WOOD_DARK, OUTPUT_STACK.x, topY - 0.04, OUTPUT_STACK.z + 0.16, 0.36, 0.06, 0.06, 0.02, -0.12, 0.02);
    this.outputRoot.position.set(OUTPUT_STACK.x + 0.005, topY + 0.032, OUTPUT_STACK.z - 0.005);
    this.outputRoot.rotation.y = -0.08;
    this.outputPile.root.scale.setScalar(0.78);
    this.outputRoot.add(this.outputPile.root);
    this.root.add(this.outputRoot);
    // Empty salt trough beside the bench.
    board(this.root, WOOD, OUTPUT_STACK.x - 0.32, DECK_Y + 0.14, OUTPUT_STACK.z + 0.26, 0.3, 0.13, 0.26, 0.05, 0.25, 0.04);
    part(this.root, SALT_GEO, SALT, OUTPUT_STACK.x - 0.32, DECK_Y + 0.2, OUTPUT_STACK.z + 0.26).scale.set(1.25, 0.38, 1.05);
  }

  private addBrineAndFuel(): void {
    // Brine barrel and salt sacks at the front-left corner.
    const brine = new THREE.Group();
    brine.position.set(-1.14, DECK_Y, 1.17);
    brine.rotation.y = 0.22;
    this.root.add(brine);
    part(brine, new THREE.CylinderGeometry(0.21, 0.185, 0.36, 10), WOOD_DARK, 0, 0.18, 0);
    for (const y of [0.09, 0.28]) {
      part(brine, new THREE.TorusGeometry(0.2, 0.018, 5, 12), IRON, 0, y, 0, Math.PI / 2);
    }
    part(brine, new THREE.CylinderGeometry(0.175, 0.175, 0.02, 10), SALT, 0, 0.355, 0);
    const saltMound = part(brine, SALT_GEO, SALT, 0.01, 0.375, 0.01);
    saltMound.scale.set(1.2, 0.45, 1.1);
    board(brine, WOOD_PALE, 0.06, 0.42, 0.02, 0.2, 0.025, 0.045, 0.08, 0.5, 0.1);

    const sackSpot: readonly (readonly [number, number, number])[] = [
      [-1.27, 0.3, 0.28], [-0.6, 1.16, -0.32]
    ];
    for (let i = 0; i < sackSpot.length; i++) {
      const [x, z, ry] = sackSpot[i];
      const sack = new THREE.Group();
      sack.position.set(x, DECK_Y, z);
      sack.rotation.y = ry;
      this.root.add(sack);
      const body = part(sack, new THREE.SphereGeometry(0.13, 9, 6), i === 0 ? BURLAP : BURLAP_DARK, 0, 0.14, 0);
      body.scale.set(1, 1.1, 0.86);
      part(sack, new THREE.CylinderGeometry(0.06, 0.075, 0.07, 7), i === 0 ? BURLAP : BURLAP_DARK, 0, 0.28, 0);
      part(sack, new THREE.TorusGeometry(0.06, 0.013, 5, 9), ROPE, 0, 0.265, 0, Math.PI / 2);
      part(sack, SALT_GEO, SALT, 0, 0.305, 0).scale.set(0.85, 0.35, 0.85);
      board(sack, SALT, 0.09, 0.16, 0.07, 0.06, 0.035, 0.01, 0.1, 0.4, 0.2);
    }

    // Stacked firewood and kindling under the rear canopy.
    const logs = new LogPile(6);
    logs.root.position.set(0.96, DECK_Y + 0.02, -0.83);
    logs.root.rotation.y = 0.2;
    logs.root.scale.setScalar(0.9);
    logs.setCount(6);
    this.root.add(logs.root);
    for (let i = 0; i < 4; i++) {
      part(this.root, new THREE.CylinderGeometry(0.025, 0.03, 0.34, 5), i % 2 === 0 ? WOOD : WOOD_PALE,
        0.62 + i * 0.035, DECK_Y + 0.15 + (i % 2) * 0.03, -0.92 + (i % 2) * 0.04,
        Math.PI / 2 - 0.1, 0.4 + i * 0.32, 0.18);
    }
    // Chopping stump with a cleaver buried in it at the front-right corner.
    const stump = new THREE.Group();
    stump.position.set(1.13, DECK_Y, 1.12);
    stump.rotation.y = 0.3;
    this.root.add(stump);
    part(stump, LOG_BLOCK_GEO, WOOD, 0, 0.12, 0);
    part(stump, new THREE.CylinderGeometry(0.165, 0.165, 0.025, 10), LOG_END, 0, 0.245, 0);
    board(stump, CURED_STEEL, 0.03, 0.36, 0.01, 0.03, 0.26, 0.2, 0.1, 0.15, -0.56);
    part(stump, new THREE.CylinderGeometry(0.025, 0.025, 0.2, 6), WOOD_DARK,
      0.115, 0.49, 0.02, 0.1, 0.15, 0.65);
    // Tar bucket and a coil of rope by the shed.
    part(this.root, new THREE.CylinderGeometry(0.075, 0.095, 0.2, 8), CHAR_WOOD,
      -0.14, DECK_Y + 0.11, 0.52);
    part(this.root, new THREE.TorusGeometry(0.088, 0.03, 5, 10), TAR,
      -0.14, DECK_Y + 0.21, 0.52, Math.PI / 2);
  }

  private addFreshCatch(): void {
    this.freshCatch.position.set(FRESH_HOOK_X, RAIL_Y - 0.02, RAIL_Z + 0.02);
    this.root.add(this.freshCatch);
    part(this.freshCatch, SKEWER_GEO, ROPE, 0, -0.12, 0).scale.y = 1.2;
    part(this.freshCatch, new THREE.TorusGeometry(0.035, 0.011, 5, 8), IRON,
      0, -0.25, 0.015, 0, 0.2, 0.2);
    const ham = makeHangingHam(true);
    ham.position.set(0.01, -0.43, 0.01);
    ham.scale.setScalar(0.94);
    this.freshCatch.add(ham);
    this.freshCatch.visible = false;
  }

  private addPirate(): void {
    this.pirate.root.scale.setScalar(WORKER_SCALE);
    this.pirate.root.visible = false;
    this.root.add(this.pirate.root);
  }

  // --- Smoker worker route and poses ---

  private startRoute(state: ActorState, points: readonly ActorPoint[]): void {
    this.actorState = state;
    this.stateElapsed = 0;
    this.route = points;
    this.routeIndex = 0;
  }

  private faceTowards(target: ActorPoint): void {
    this.heading = Math.atan2(target.x - this.actorX, target.z - this.actorZ);
  }

  private moveRoute(dt: number, speed: number): boolean {
    let remaining = speed * dt;
    let moved = 0;
    while (remaining > 0 && this.routeIndex < this.route.length) {
      const target = this.route[this.routeIndex];
      const dx = target.x - this.actorX;
      const dz = target.z - this.actorZ;
      const dist = Math.hypot(dx, dz);
      if (dist <= remaining || dist < 0.0001) {
        this.actorX = target.x;
        this.actorZ = target.z;
        remaining -= dist;
        moved += dist;
        this.routeIndex++;
        continue;
      }
      this.actorX += (dx / dist) * remaining;
      this.actorZ += (dz / dist) * remaining;
      this.heading = lerpAngle(this.heading, Math.atan2(dx, dz), Math.min(1, dt * 10));
      moved += remaining;
      remaining = 0;
    }
    this.walkPhase += moved * 13 + dt * 1.1;
    return this.routeIndex >= this.route.length;
  }

  private updateActor(dt: number, working: boolean): void {
    this.workPhase += dt;
    const active = this.actorState !== ActorState.Inside && this.actorState !== ActorState.Closing;
    if (!working && active && this.actorState !== ActorState.Returning &&
      this.actorState !== ActorState.Entering) {
      this.tending = false;
      this.freshCatch.visible = false;
      this.pirate.carriedPig.visible = false;
      this.pirate.carriedHam.visible = false;
      this.faceTowards(DOOR_THRESHOLD);
      this.startRoute(ActorState.Returning, [DOOR_THRESHOLD]);
    }
    this.stateElapsed += dt;

    switch (this.actorState) {
      case ActorState.Inside:
        this.pirate.root.visible = false;
        if (working) {
          this.actorX = DOOR_THRESHOLD.x;
          this.actorZ = DOOR_THRESHOLD.z - 0.05;
          this.heading = 0;
          this.walkPhase = 0;
          this.pirate.root.visible = true;
          this.pirate.carriedPig.visible = false;
          this.pirate.carriedHam.visible = false;
          this.freshCatch.visible = false;
          this.startRoute(ActorState.Opening, []);
        }
        break;
      case ActorState.Opening:
        if (this.stateElapsed >= DOOR_SEC * 0.75) {
          this.startRoute(ActorState.ToInput, [INPUT_SPOT]);
        }
        break;
      case ActorState.ToInput:
        if (this.moveRoute(dt, WALK_SPEED)) {
          this.startRoute(ActorState.Picking, []);
          this.faceTowards(INPUT_CRATE);
        }
        break;
      case ActorState.Picking: {
        const k = Math.min(1, this.stateElapsed / PICK_SEC);
        this.heading = lerpAngle(this.heading, Math.atan2(INPUT_CRATE.x - INPUT_SPOT.x, INPUT_CRATE.z - INPUT_SPOT.z), Math.min(1, dt * 9));
        if (k > 0.38) this.pirate.carriedPig.visible = true;
        if (k >= 1) {
          this.startRoute(ActorState.ToRail, [RAIL_SPOT]);
          this.faceTowards(RAIL_SPOT);
        }
        break;
      }
      case ActorState.ToRail: {
        const arrived = this.moveRoute(dt, WALK_SPEED);
        this.pirate.carriedPig.visible = true;
        if (arrived) {
          this.startRoute(ActorState.Hanging, []);
          this.faceTowards({ x: FRESH_HOOK_X, z: RAIL_Z });
        }
        break;
      }
      case ActorState.Hanging: {
        const k = Math.min(1, this.stateElapsed / HANG_SEC);
        this.heading = lerpAngle(this.heading, 0, Math.min(1, dt * 9));
        if (k > 0.36) {
          this.pirate.carriedPig.visible = false;
          this.freshCatch.visible = true;
        }
        if (k >= 1) {
          this.startRoute(ActorState.ToSmoke, [SMOKE_SPOT]);
          this.faceTowards(SMOKE_SPOT);
        }
        break;
      }
      case ActorState.ToSmoke: {
        const arrived = this.moveRoute(dt, WALK_SPEED);
        if (arrived) {
          this.startRoute(ActorState.Tending, []);
          this.faceTowards({ x: BARREL_X, z: BARREL_Z });
        }
        break;
      }
      case ActorState.Tending: {
        this.tending = true;
        this.heading = lerpAngle(this.heading, Math.atan2(BARREL_X - SMOKE_SPOT.x, BARREL_Z - SMOKE_SPOT.z), Math.min(1, dt * 10));
        const k = Math.min(1, this.stateElapsed / TEND_SEC);
        if (k >= 0.86) this.freshCatch.visible = false;
        if (k >= 1) {
          this.tending = false;
          this.pirate.carriedHam.visible = true;
          this.startRoute(ActorState.ToOutput, [OUTPUT_SPOT]);
          this.faceTowards(OUTPUT_SPOT);
        }
        break;
      }
      case ActorState.ToOutput: {
        const arrived = this.moveRoute(dt, WALK_SPEED);
        this.pirate.carriedHam.visible = true;
        if (arrived) {
          this.startRoute(ActorState.Placing, []);
          this.faceTowards(OUTPUT_STACK);
        }
        break;
      }
      case ActorState.Placing: {
        const k = Math.min(1, this.stateElapsed / PLACE_SEC);
        this.heading = lerpAngle(this.heading, Math.atan2(OUTPUT_STACK.x - OUTPUT_SPOT.x, OUTPUT_STACK.z - OUTPUT_SPOT.z), Math.min(1, dt * 10));
        if (k > 0.34) this.pirate.carriedHam.visible = false;
        if (k >= 1) {
          this.startRoute(ActorState.Returning, [DOOR_THRESHOLD]);
          this.faceTowards(DOOR_THRESHOLD);
        }
        break;
      }
      case ActorState.Returning:
        if (this.moveRoute(dt, WALK_SPEED)) {
          this.actorState = ActorState.Entering;
          this.stateElapsed = 0;
          this.heading = Math.PI;
        }
        break;
      case ActorState.Entering:
        this.heading = lerpAngle(this.heading, Math.PI, Math.min(1, dt * 10));
        this.actorZ -= dt * 0.42;
        if (this.stateElapsed >= ENTER_SEC) {
          this.actorZ = DOOR_THRESHOLD.z - 0.1;
          this.pirate.root.visible = false;
          this.actorState = ActorState.Closing;
          this.stateElapsed = 0;
        }
        break;
      case ActorState.Closing:
        if (this.stateElapsed > 0.2) {
          this.actorState = ActorState.Inside;
          this.stateElapsed = 0;
        }
        break;
    }

    const doorTarget = this.actorState === ActorState.Inside || this.actorState === ActorState.Closing ? 0 : 1;
    this.doorOpen += (doorTarget - this.doorOpen) * Math.min(1, dt * 12);
    this.doorPivot.rotation.y = -this.doorOpen * DOOR_OPEN_ANGLE;
    this.pirate.root.position.set(this.actorX, DECK_Y, this.actorZ);
    this.pirate.root.rotation.y = this.heading;
    this.posePirate();
  }

  private posePirate(): void {
    const P = this.pirate;
    const L = SMOKEHOUSE_PIRATE_LAYOUT;
    const moving = this.actorState === ActorState.ToInput || this.actorState === ActorState.ToRail ||
      this.actorState === ActorState.ToSmoke || this.actorState === ActorState.ToOutput ||
      this.actorState === ActorState.Returning || this.actorState === ActorState.Entering;
    const swing = moving ? Math.sin(this.walkPhase) : 0;
    P.torso.rotation.set(0, 0, 0);
    P.torso.position.y = L.hipY + (moving ? Math.abs(Math.sin(this.walkPhase * 2)) * 0.008 : 0);
    P.legLeft.rotation.x = swing * 0.62;
    P.legRight.rotation.x = -swing * 0.62;
    P.head.rotation.set(0, 0, 0);
    P.tool.rotation.set(1.15, 0, 0.18);

    const carryPig = P.carriedPig.visible;
    const carryHam = P.carriedHam.visible;
    let armLUpper = -swing * 0.42;
    let armLFore = -0.16;
    let armRUpper = swing * 0.42;
    let armRFore = -0.18;
    let torsoLean = 0;
    let torsoTwist = 0;

    if (carryPig) {
      armLUpper = -1.16;
      armLFore = -0.72;
      armRUpper = -1.08;
      armRFore = -0.6;
      torsoLean = -0.05;
    } else if (this.actorState === ActorState.Picking) {
      const k = Math.sin(Math.min(1, this.stateElapsed / PICK_SEC) * Math.PI);
      torsoLean = 0.28 + k * 0.12;
      armLUpper = -0.78 - k * 0.42;
      armLFore = -0.3 - k * 0.25;
      armRUpper = -0.7 - k * 0.35;
      armRFore = -0.28;
    } else if (this.actorState === ActorState.Hanging) {
      const k = Math.sin(Math.min(1, this.stateElapsed / HANG_SEC) * Math.PI);
      torsoLean = -0.1;
      armRUpper = -1.72 - k * 0.5;
      armRFore = -0.28 + k * 0.2;
      armLUpper = -0.88;
      armLFore = -0.5;
      P.tool.rotation.x = 0.75;
    } else if (this.actorState === ActorState.Tending) {
      const stomp = Math.sin(this.workPhase * 13);
      const thrust = Math.sin(this.workPhase * 10);
      torsoLean = 0.16 + thrust * 0.06;
      torsoTwist = stomp * 0.08;
      armRUpper = -1.05 + thrust * 0.34;
      armRFore = -0.52 - thrust * 0.24;
      armLUpper = -0.72 + Math.cos(this.workPhase * 10) * 0.28;
      armLFore = -0.42;
      P.tool.rotation.x = 0.9 + thrust * 0.16;
      P.head.rotation.x = 0.16;
    } else if (carryHam) {
      armLUpper = -0.76;
      armLFore = -1.08;
      armRUpper = 0.28 + swing * 0.2;
      armRFore = -0.2;
      torsoLean = 0.05;
    } else if (this.actorState === ActorState.Placing) {
      const k = Math.sin(Math.min(1, this.stateElapsed / PLACE_SEC) * Math.PI);
      torsoLean = 0.18 + k * 0.14;
      armLUpper = -0.85 - k * 0.26;
      armLFore = -0.35;
      armRUpper = -0.38;
      armRFore = -0.3;
    }
    P.armLeftUpper.rotation.set(armLUpper, 0, 0.12);
    P.armLeftFore.rotation.set(armLFore, 0, 0);
    P.armRightUpper.rotation.set(armRUpper, 0, -0.12);
    P.armRightFore.rotation.set(armRFore, 0, 0);
    P.torso.rotation.x = torsoLean;
    P.torso.rotation.y = torsoTwist;
    if (!carryPig && !carryHam && this.actorState !== ActorState.Hanging) {
      P.tool.rotation.x = 1.15 + (this.actorState === ActorState.Picking ? 0.2 : 0);
    }
  }

  // --- Buffer sync and idle / fire / smoke animation ---

  public sync(building: Building): void {
    const inputFill = Math.min(1, Math.max(0, building.getInputFill()));
    const outputFill = Math.min(1, Math.max(0, building.getOutputFill()));
    this.inputPigs.setCount(Math.round(inputFill * INPUT_MAX));
    this.outputPile.setCount(Math.round(outputFill * OUTPUT_MAX));
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsedTicks = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    const dt = Math.min(0.25, elapsedTicks * 0.1);
    this.windPhase += dt;
    this.firePhase += dt * (working ? 3.1 : 1.2);
    this.updateActor(dt, working);
    this.smoke.update(dt, working, this.tending);

    const swayStrength = working ? 1.55 : 1;
    const gust = Math.sin(this.windPhase * 0.63) * 0.25 + 0.75;
    for (let i = 0; i < this.swayParts.length; i++) {
      const sway = this.swayParts[i];
      const amp = sway.amplitude * swayStrength * gust;
      sway.pivot.rotation.x = Math.sin(this.windPhase * 1.25 + sway.phase) * amp;
      sway.pivot.rotation.z = Math.sin(this.windPhase * 1.7 + sway.phase * 1.4) * amp * 0.7;
    }
    if (this.freshCatch.visible) {
      this.freshCatch.rotation.z = Math.sin(this.windPhase * 2.1) * 0.09 * swayStrength;
    }
    const pulse = Math.sin(this.firePhase * 1.9) * 0.16 + Math.sin(this.firePhase * 3.7) * 0.08;
    const emberBase = working ? (this.tending ? 1.55 : 1.05) : 0.52;
    this.emberMaterial.emissiveIntensity = Math.max(0.3, emberBase + pulse);
    const lightBase = working ? (this.tending ? 2.4 : 1.45) : 0.55;
    this.fireLight.intensity = Math.max(0.25, lightBase + pulse * 1.4);
    const barrelShake = this.tending ? Math.sin(this.workPhase * 34) * 0.012 : 0;
    this.barrelGroup.rotation.z = 0.055 + barrelShake;
  }
}

export function createSmokehouseModel(): SmokehouseModel {
  return new SmokehouseModel();
}
