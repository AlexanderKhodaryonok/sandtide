import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BONE, GLASS_GREEN, IRON, ROPE, RUM, SCARLET, SMOKE, STONE, STONE_DARK, TURQUOISE,
  UNIT_BOX_GEO, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck,
  addRope, disableShadows, enableShadows, makeBarrel, makeGableRoof, makeOpenCrate,
  part, standardMaterial
} from "./BuildingParts";
import { makeFish } from "./ResourceProps";
import {
  PIRATE_LOOKS, TavernPirateRig, createTavernPirateRig, makeRumMug
} from "./TavernPirate";

const TAVERN_DEF = getBuildingDef(BuildingType.Tavern);
/** Total Rum + Fish units the tavern input buffer holds (shown by 3 barrels + 3 crates). */
export const TAVERN_INPUT_MAX = TAVERN_DEF.inputBufferMax;
/** Recruitment queue capacity: one waiting corsair per output unit. */
export const TAVERN_OUTPUT_MAX = TAVERN_DEF.outputBufferMax;

const DECK_Y = 0.09;
const HALF_PI = Math.PI / 2;

// Ground floor footprint and storey heights.
const HX0 = -1.25;
const HX1 = -0.07;
const HXC = -0.66;
const HW = 1.18;
const HZ0 = -0.96;
const HZ1 = 0.14;
const HZC = -0.41;
const HD = 1.1;
const GROUND_H = 0.6;
const GROUND_TOP = DECK_Y + GROUND_H;

// Jettied upper gallery, roof and chimney.
const UX0 = -1.33;
const UX1 = 0.05;
const UXC = -0.64;
const UW = 1.38;
const UZ0 = -0.99;
const UZ1 = 0.33;
const UZC = -0.33;
const UD = 1.32;
const UPPER_BASE = GROUND_TOP + 0.065;
const UPPER_H = 0.6;
const UPPER_TOP = UPPER_BASE + UPPER_H;
const ROOF_BASE = UPPER_TOP + 0.06;
const ROOF_WIDTH = 1.48;
const ROOF_RISE = 0.38;
const ROOF_LENGTH = 1.62;
const ROOF_SLOPE = Math.atan2(ROOF_RISE, ROOF_WIDTH * 0.5);
const CHIMNEY_X = -1.02;
const CHIMNEY_Z = -0.5;
const CHIMNEY_TOP_Y = 1.93;

// The giant swinging sign.
const SIGN_X = 0.52;
const SIGN_Y = 1.42;
const SIGN_Z = 0.37;
const SIGN_BOARD_Y = -0.34;
const SIGN_BOTTLE_Y = -0.545;

// Yard furniture and supply.
const SEAT_BARREL_SCALE = 0.55;
const SEAT_HEIGHT = 0.36 * SEAT_BARREL_SCALE;
const TABLE_TOP_LOCAL_Y = 0.322;
const TABLE_A = { x: 0.48, z: -0.3 };
const TABLE_B = { x: 0.88, z: 0.46 };
const TABLE_STOOLS: readonly number[] = [
  -0.31, 0.1, 0.12, 0.32, 0.36, -0.06, // around table A
  -0.33, 0.02, 0.08, 0.33, 0.3, -0.08 // around table B
];
const QUEUE_PATH: readonly number[] = [
  -0.38, 0.38, -0.13, 0.41, 0.11, 0.47, 0.02, 0.7, -0.25, 0.76, -0.52, 0.78
];
const QUEUE_LOOKS = [0, 1, 2, 3, 4, 5];
const YARD_LOOKS = [6, 7, 8, 9, 10, 11];
const BAR_LOOKS = [12, 13, 14];
const BARTENDER_LOOK = 15;
const GALLERY_SEATED_LOOKS = [16, 17, 18];
const GALLERY_TOAST_LOOK = 19;

const ROOF_MATERIAL = standardMaterial(0x7c3f2c, 0.9, 0.02, false, true);
const ROOF_GABLE = standardMaterial(0x6b3526, 0.9, 0.02, true, true);
const ROOF_TRIM = standardMaterial(0x3f2a1c, 0.88, 0.02, false, true);
const PLASTER = standardMaterial(0xd8b378, 0.9, 0.02, false, true);
const PLASTER_PATCH = standardMaterial(0xc1955b, 0.9, 0.02, false, true);
const SIGN_PANEL = standardMaterial(0xe8c27a, 0.88, 0.02, false, true);
const SIGN_FACE = standardMaterial(0x4a2f1b, 0.86, 0.02, false, true);
const PATCH_WOOD = standardMaterial(0x9a6a3c, 0.86, 0.02, false, true);
const BOTTLE_PROP_MATERIALS: readonly THREE.Material[] = [
  RUM, GLASS_GREEN, TURQUOISE, WOOD_DARK, RUM
];

const TABLE_TOP_GEO = new THREE.CylinderGeometry(0.27, 0.27, 0.042, 8);
const TABLE_LEG_GEO = new THREE.BoxGeometry(0.045, 0.36, 0.055);
const TABLE_STRETCHER_GEO = new THREE.BoxGeometry(0.34, 0.04, 0.045);
const BOTTLE_PROP_GEO = new THREE.CylinderGeometry(0.017, 0.022, 0.085, 6);
const SMOKE_PUFF_GEO = new THREE.SphereGeometry(0.06, 6, 4);
const LANTERN_TOP_GEO = new THREE.ConeGeometry(0.06, 0.05, 4);
const LANTERN_CORE_GEO = new THREE.CylinderGeometry(0.042, 0.05, 0.075, 6);
const LANTERN_BASE_GEO = new THREE.CylinderGeometry(0.055, 0.04, 0.03, 6);
const SIGN_BOARD_GEO = new RoundedBoxGeometry(0.42, 0.46, 0.045, 2, 0.022);
const SIGN_PANEL_GEO = new RoundedBoxGeometry(0.33, 0.37, 0.014, 2, 0.01);
const SIGN_RING_GEO = new THREE.TorusGeometry(0.028, 0.01, 5, 8);
const SIGN_BOTTLE_BODY_GEO = new THREE.CylinderGeometry(0.072, 0.084, 0.19, 8);
const SIGN_BOTTLE_SHOULDER_GEO = new THREE.CylinderGeometry(0.034, 0.072, 0.06, 8);
const SIGN_BOTTLE_NECK_GEO = new THREE.CylinderGeometry(0.029, 0.032, 0.07, 8);
const SIGN_BOTTLE_CORK_GEO = new THREE.CylinderGeometry(0.026, 0.03, 0.03, 8);
const SIGN_BOTTLE_RUM_GEO = new THREE.CylinderGeometry(0.062, 0.066, 0.13, 8);
const SIGN_LABEL_GEO = new THREE.BoxGeometry(0.115, 0.1, 0.016);
const SIGN_SEAL_GEO = new THREE.CylinderGeometry(0.021, 0.021, 0.02, 8);

function addBox(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number, w: number, h: number, d: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(w, h, d);
  return mesh;
}

function faceYaw(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

function makeSignBottle(glass: THREE.Material): THREE.Group {
  const bottle = new THREE.Group();
  part(bottle, SIGN_BOTTLE_BODY_GEO, glass, 0, 0.095, 0);
  part(bottle, SIGN_BOTTLE_SHOULDER_GEO, glass, 0, 0.22, 0);
  part(bottle, SIGN_BOTTLE_NECK_GEO, glass, 0, 0.285, 0);
  part(bottle, SIGN_BOTTLE_CORK_GEO, WOOD_PALE, 0, 0.34, 0);
  part(bottle, SIGN_BOTTLE_RUM_GEO, RUM, 0, 0.082, 0);
  part(bottle, SIGN_LABEL_GEO, BONE, 0, 0.11, 0.084);
  part(bottle, SIGN_SEAL_GEO, SCARLET, 0, 0.11, 0.096, HALF_PI, 0, 0);
  return bottle;
}

function makeFishCrate(): THREE.Group {
  const crate = makeOpenCrate();
  for (const side of [-1, 1]) {
    const fish = makeFish(side < 0 ? 0 : 1);
    fish.position.set(side * 0.02, 0.232, side * 0.058);
    fish.rotation.set(0.08, side * 0.22, side * 0.14);
    fish.scale.setScalar(0.72);
    crate.add(fish);
  }
  return crate;
}

interface QueueSlot {
  readonly rig: TavernPirateRig;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

interface Stander {
  readonly rig: TavernPirateRig;
  readonly base: THREE.Vector3;
  readonly kind: "patron" | "bartender" | "toast";
  readonly index: number;
}

/**
 * The tavern: a tall crooked two-storey corsair house with a jettied open gallery,
 * a bar counter on the ground floor and a giant swinging rum-bottle sign. The
 * fenced courtyard holds barrel-seat tables, a hiring queue and rum/fish supplies.
 */
class TavernModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly windowGlow = WINDOW_LIT.clone();
  private readonly lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xffd27a, emissive: 0xff9d2e, emissiveIntensity: 1.05, roughness: 0.5, flatShading: true
  });
  private readonly interiorGlow = new THREE.MeshStandardMaterial({
    color: 0xd39a5e, emissive: 0x9a5418, emissiveIntensity: 0.34, roughness: 0.94, flatShading: true
  });
  private readonly signGlass = standardMaterial(0xc2620f, 0.3, 0.05, true, true);
  private readonly signPivot = new THREE.Group();
  private readonly doorPivot = new THREE.Group();
  private doorAngle = 0;
  private lastDoorTick = 0;
  private readonly lanterns: { pivot: THREE.Group; phase: number }[] = [];
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly inputItems: THREE.Object3D[] = [];
  private readonly queue: QueueSlot[] = [];
  private readonly seated: TavernPirateRig[] = [];
  private readonly standers: Stander[] = [];
  private readonly animated: THREE.Object3D[] = [];
  private working = true;
  private recruits = 0;

  public constructor() {
    this.signGlass.transparent = true;
    this.signGlass.opacity = 0.84;
    this.signGlass.depthWrite = false;
    this.signGlass.emissive.setHex(0x7c2d12);
    this.signGlass.emissiveIntensity = 0.35;

    this.addDeck();
    this.addHouse();
    this.addBar();
    this.addUpperGallery();
    this.addRoof();
    this.addSign();
    this.addFence();
    this.addTables();
    this.addSupply();
    this.addQueue();
    this.addBarCrowd();
    this.addGalleryCrowd();
    this.addLanterns();

    enableShadows(this.root);
    for (const object of this.animated) disableShadows(object);
  }

  private addDeck(): void {
    const deck = new THREE.Group();
    addCrookedDeck(deck, 14, WOOD, WOOD_PALE, 2.74, 2.12, false);
    this.root.add(deck);
    addBox(this.root, WOOD_DARK, 0.01, 0.035, -0.94, 2.52, 0.07, 0.1, 0, 0.008, 0.014);
    addBox(this.root, WOOD_DARK, 0.01, 0.035, 0.94, 2.56, 0.07, 0.1, 0, -0.006, -0.01);
    addBox(this.root, WOOD_DARK, -1.27, 0.035, 0, 0.1, 0.07, 1.94, 0.01, 0, 0.012);
    addBox(this.root, WOOD_DARK, 1.28, 0.035, 0, 0.1, 0.07, 1.96, -0.008, 0, -0.016);
  }

  private addHouse(): void {
    // Ground floor shell: dark back/left walls, warm plaster on the courtyard side.
    addBox(this.root, WOOD_DARK, HXC, DECK_Y + GROUND_H / 2, HZ0 + 0.035, HW, GROUND_H, 0.07, 0, 0, 0.008);
    addBox(this.root, this.interiorGlow, HXC, DECK_Y + GROUND_H / 2, HZ0 + 0.078, HW - 0.12, GROUND_H - 0.08, 0.014);
    addBox(this.root, WOOD, HX0 + 0.035, DECK_Y + GROUND_H / 2, HZC, 0.07, GROUND_H, HD, 0, 0, 0.012);
    addBox(this.root, PLASTER, HX1 - 0.035, DECK_Y + GROUND_H / 2, HZC, 0.07, GROUND_H, HD, 0, 0, -0.012);
    addBox(this.root, PLASTER_PATCH, HX1 - 0.004, DECK_Y + 0.2, -0.12, 0.02, 0.14, 0.2, 0.06, 0, 0.02);
    // Crooked half-timber framing on the courtyard wall of the ground floor.
    addBox(this.root, WOOD_DARK, HX1 + 0.012, DECK_Y + GROUND_H - 0.06, HZC, 0.032, 0.07, 1.08, 0, 0, 0.01);
    addBox(this.root, WOOD_DARK, HX1 + 0.012, DECK_Y + 0.09, HZC, 0.032, 0.06, 1.1, 0, 0, 0.008);
    addBox(this.root, WOOD_DARK, HX1 + 0.012, DECK_Y + 0.33, -0.79, 0.03, 0.46, 0.055, 0.02, 0, 0.02);
    addBox(this.root, WOOD_DARK, HX1 + 0.012, DECK_Y + 0.33, 0.03, 0.03, 0.46, 0.055, -0.015, 0, -0.018);

    // Crooked timber frame around the open serving hatch and the door bay.
    addBox(this.root, WOOD_DARK, HXC, DECK_Y + GROUND_H - 0.03, HZ1 + 0.01, HW + 0.06, 0.08, 0.09, 0, 0, -0.014);
    for (const [x, rz] of [[-1.215, 0.018], [-0.62, -0.012], [-0.075, 0.02]] as const) {
      addBox(this.root, WOOD_DARK, x, DECK_Y + GROUND_H / 2, HZ1 - 0.015, 0.075, GROUND_H, 0.085, 0, 0, rz);
    }
    addBox(this.root, WOOD_DARK, HX0 + 0.035, DECK_Y + GROUND_H / 2, HZ0 + 0.05, 0.085, GROUND_H, 0.085, 0, 0, 0.02);

    // Front wall with the doorway and one warm window.
    addBox(this.root, PLASTER, -0.347, DECK_Y + GROUND_H / 2, HZ1 - 0.035, 0.535, GROUND_H, 0.07, 0, 0, 0.009);
    addBox(this.root, WOOD_DARK, -0.39, DECK_Y + 0.24, HZ1 - 0.002, 0.23, 0.47, 0.025, 0, 0, 0.009);
    addBox(this.root, WOOD_DARK, -0.528, DECK_Y + 0.255, HZ1 + 0.012, 0.052, 0.5, 0.075, 0, 0, 0.025);
    addBox(this.root, WOOD_DARK, -0.252, DECK_Y + 0.25, HZ1 + 0.012, 0.052, 0.49, 0.075, 0, 0, -0.018);
    addBox(this.root, WOOD_DARK, -0.39, DECK_Y + 0.505, HZ1 + 0.012, 0.34, 0.06, 0.08, 0, 0, 0.02);
    addBox(this.root, WOOD_DARK, -0.39, DECK_Y + 0.035, HZ1 + 0.04, 0.28, 0.045, 0.16, 0, 0, 0.01);

    // Plank door on iron hinges: swings open while the tavern works and shuts when idle.
    this.doorPivot.position.set(-0.512, DECK_Y + 0.035, HZ1 + 0.012);
    this.root.add(this.doorPivot);
    addBox(this.doorPivot, WOOD, 0.116, 0.22, 0, 0.232, 0.44, 0.045, 0, 0, 0.015);
    for (const y of [0.1, 0.34]) addBox(this.doorPivot, IRON, 0.11, y, 0.028, 0.19, 0.028, 0.02, 0, 0, 0.015);
    addBox(this.doorPivot, IRON, 0.2, 0.215, 0.03, 0.03, 0.03, 0.03);
    addBox(this.doorPivot, WOOD_DARK, 0.12, 0.22, 0.026, 0.03, 0.4, 0.018, 0, 0, 0.015);

    this.addWindow(-0.168, DECK_Y + 0.35, HZ1 + 0.012, 0.095, 0.15, 0.03);
    this.addWindow(HX1 + 0.006, DECK_Y + 0.35, -0.55, 0.2, 0.2, HALF_PI);
    this.addWindow(HX0 - 0.006, DECK_Y + 0.36, -0.5, 0.2, 0.19, -HALF_PI);
  }

  private addWindow(x: number, y: number, z: number, w: number, h: number, rotY: number): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    this.root.add(group);
    addBox(group, WOOD_DARK, 0, 0, 0, w + 0.07, h + 0.07, 0.03, 0, 0, 0.03);
    addBox(group, this.windowGlow, 0, 0, 0.02, w, h, 0.02, 0, 0, 0.03);
    addBox(group, WOOD_DARK, 0, 0, 0.034, 0.022, h, 0.03, 0, 0, 0.03);
    addBox(group, WOOD_DARK, 0, 0, 0.034, w, 0.022, 0.03, 0, 0, 0.03);
  }

  private addBar(): void {
    // Bar counter tucked inside the open serving hatch.
    addBox(this.root, WOOD_PALE, -0.925, DECK_Y + 0.3, -0.1, 0.52, 0.045, 0.16, 0, 0.02, -0.018);
    addBox(this.root, WOOD, -0.925, DECK_Y + 0.145, -0.045, 0.5, 0.28, 0.05, 0, 0, 0.016);
    addBox(this.root, WOOD_DARK, -0.925, DECK_Y + 0.055, -0.04, 0.52, 0.07, 0.07, 0, 0, 0.02);
    for (const x of [-1.06, -0.79]) {
      const mug = makeRumMug();
      mug.position.set(x, DECK_Y + 0.322, -0.09);
      mug.rotation.y = x * 5;
      this.root.add(mug);
    }
    part(this.root, BOTTLE_PROP_GEO, GLASS_GREEN, -0.99, DECK_Y + 0.365, -0.13);

    // Back shelves with glowing bottles behind the bartender.
    for (const y of [0.34, 0.47]) {
      addBox(this.root, WOOD, -0.925, DECK_Y + y, HZ0 + 0.15, 0.5, 0.026, 0.1, 0, 0, 0.02);
      for (let i = 0; i < 6; i++) {
        const bottle = part(
          this.root, BOTTLE_PROP_GEO, BOTTLE_PROP_MATERIALS[(i + (y > 0.4 ? 2 : 0)) % 5],
          -1.13 + i * 0.082, DECK_Y + y + 0.056, HZ0 + 0.15, 0.04, 0, i % 2 === 0 ? 0.06 : -0.05
        );
        bottle.scale.setScalar(0.85 + (i % 3) * 0.12);
      }
    }
  }

  private addUpperGallery(): void {
    // Jettied floor slab overhanging the bar and front yard.
    addBox(this.root, WOOD_DARK, UXC, GROUND_TOP + 0.032, UZC, UW + 0.06, 0.075, UD + 0.06, 0.005, 0.008, -0.012);
    addBox(this.root, WOOD, UXC, GROUND_TOP - 0.014, UZ1 + 0.005, UW + 0.04, 0.075, 0.055, 0, 0, 0.015);

    // Upper storey: plaster side walls, warm back wall and a timbered open front.
    addBox(this.root, WOOD_DARK, UXC, UPPER_BASE + UPPER_H / 2, UZ0 + 0.035, UW, UPPER_H, 0.07, 0, 0, 0.01);
    addBox(this.root, this.interiorGlow, UXC, UPPER_BASE + UPPER_H / 2, UZ0 + 0.08, UW - 0.14, UPPER_H - 0.08, 0.014);
    addBox(this.root, WOOD, UX0 + 0.035, UPPER_BASE + UPPER_H / 2, UZC, 0.07, UPPER_H, UD, 0, 0, 0.016);
    addBox(this.root, PLASTER, UX1 - 0.035, UPPER_BASE + UPPER_H / 2, UZC, 0.07, UPPER_H, UD, 0, 0, -0.014);
    addBox(this.root, PLASTER_PATCH, UX1 - 0.004, UPPER_BASE + 0.16, -0.68, 0.02, 0.13, 0.18, -0.05, 0, 0.03);
    // Half-timber framing around the gallery's courtyard window.
    addBox(this.root, WOOD_DARK, UX1 + 0.012, UPPER_BASE + 0.075, UZC, 0.032, 0.065, UD - 0.05, 0, 0, -0.01);
    addBox(this.root, WOOD_DARK, UX1 + 0.012, UPPER_TOP - 0.07, UZC, 0.032, 0.07, UD - 0.02, 0, 0, 0.012);
    addBox(this.root, WOOD_DARK, UX1 + 0.012, UPPER_BASE + 0.31, -0.79, 0.03, 0.44, 0.055, 0.02, 0, 0.015);
    addBox(this.root, WOOD_DARK, UX1 + 0.012, UPPER_BASE + 0.31, -0.03, 0.03, 0.44, 0.055, -0.015, 0, -0.018);

    // Front open gallery: knee wall, rail and crooked posts up to the eave beam.
    addBox(this.root, WOOD, UXC, UPPER_BASE + 0.085, UZ1 - 0.045, UW - 0.08, 0.17, 0.05, 0, 0, 0.012);
    addBox(this.root, WOOD_DARK, UXC, UPPER_BASE + 0.2, UZ1 - 0.03, UW + 0.02, 0.05, 0.075, 0, 0, 0.018);
    addBox(this.root, WOOD_DARK, UXC, UPPER_TOP - 0.035, UZ1 - 0.04, UW + 0.1, 0.085, 0.09, 0, 0, -0.012);
    for (const [x, rz] of [[UX0 + 0.04, 0.02], [-0.89, -0.014], [-0.44, 0.018], [UX1 - 0.04, -0.02]] as const) {
      addBox(this.root, WOOD_DARK, x, UPPER_BASE + UPPER_H / 2, UZ1 - 0.04, 0.075, UPPER_H + 0.02, 0.085, 0, 0, rz);
    }
    // Broken baluster stubs and a patched shutter board.
    addBox(this.root, WOOD_PALE, -0.67, UPPER_BASE + 0.11, UZ1 - 0.012, 0.045, 0.17, 0.03, 0, 0, 0.08);
    addBox(this.root, WOOD_PALE, -0.24, UPPER_BASE + 0.12, UZ1 - 0.014, 0.05, 0.16, 0.03, 0, 0, -0.06);
    addBox(this.root, PATCH_WOOD, UXC + 0.12, UPPER_BASE + 0.09, UZ1 - 0.016, 0.2, 0.11, 0.022, 0, 0, 0.06);

    // Upper shelves with bottles behind the long table.
    for (const y of [0.24, 0.4]) {
      addBox(this.root, WOOD, -0.64, UPPER_BASE + y, UZ0 + 0.16, 0.86, 0.026, 0.09, 0, 0, -0.014);
      for (let i = 0; i < 9; i++) {
        const bottle = part(
          this.root, BOTTLE_PROP_GEO, BOTTLE_PROP_MATERIALS[(i + (y > 0.3 ? 1 : 0)) % 5],
          -1.02 + i * 0.095, UPPER_BASE + y + 0.055, UZ0 + 0.16, 0.04, 0, i % 2 === 0 ? -0.05 : 0.07
        );
        bottle.scale.setScalar(0.8 + (i % 3) * 0.1);
      }
    }
    this.addWindow(UX1 + 0.008, UPPER_BASE + 0.32, -0.38, 0.2, 0.22, HALF_PI);
    this.addWindow(UX0 - 0.008, UPPER_BASE + 0.32, -0.42, 0.2, 0.22, -HALF_PI);
  }

  private addRoof(): void {
    const roof = makeGableRoof(ROOF_LENGTH, ROOF_WIDTH, ROOF_RISE, 0.07, ROOF_MATERIAL, ROOF_GABLE, ROOF_TRIM);
    roof.position.set(UXC, ROOF_BASE, UZC);
    roof.rotation.z = -0.02;
    roof.rotation.y = 0.012;
    this.root.add(roof);
    // Overlapping shingle patches and a bent ridge plank on the front slope.
    const patch = part(this.root, UNIT_BOX_GEO, PATCH_WOOD, -0.52, ROOF_BASE + 0.225, UZC + 0.38, ROOF_SLOPE + 0.025, 0.04, 0.1);
    patch.scale.set(0.32, 0.028, 0.22);
    const patch2 = part(this.root, UNIT_BOX_GEO, WOOD_DARK, -0.86, ROOF_BASE + 0.17, UZC + 0.49, ROOF_SLOPE + 0.02, -0.05, -0.12);
    patch2.scale.set(0.24, 0.026, 0.17);
    const patch3 = part(this.root, UNIT_BOX_GEO, ROOF_TRIM, 0.02, ROOF_BASE + 0.3, UZC + 0.23, ROOF_SLOPE + 0.03, 0, 0.08);
    patch3.scale.set(0.2, 0.024, 0.15);

    // Crooked stone chimney with a soot-stained cap.
    const chimney = new THREE.Group();
    chimney.position.set(CHIMNEY_X, 0, CHIMNEY_Z);
    this.root.add(chimney);
    addBox(chimney, STONE, 0, ROOF_BASE + 0.18, 0, 0.17, 0.36, 0.15, 0, 0.05, 0.035);
    addBox(chimney, STONE_DARK, 0.012, ROOF_BASE + 0.39, 0.004, 0.15, 0.14, 0.135, 0.02, -0.03, -0.03);
    addBox(chimney, STONE, 0.018, ROOF_BASE + 0.475, 0.006, 0.2, 0.045, 0.18, 0.03, 0.04, 0.05);
    addBox(chimney, WOOD_DARK, 0.018, ROOF_BASE + 0.505, 0.004, 0.12, 0.03, 0.1, 0.03, 0.2, 0.05);

    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(SMOKE_PUFF_GEO, SMOKE);
      puff.position.set(CHIMNEY_X, CHIMNEY_TOP_Y, CHIMNEY_Z);
      puff.visible = true;
      this.root.add(puff);
      this.smokePuffs.push(puff);
      this.animated.push(puff);
    }
  }

  private addSign(): void {
    // Crooked timber gallows bracket on the upper right corner post.
    addBeam(this.root, new THREE.Vector3(0.04, 1.36, 0.3), new THREE.Vector3(0.56, 1.425, 0.375), 0.055, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.04, 1.14, 0.315), new THREE.Vector3(0.3, 1.405, 0.36), 0.04, WOOD_DARK);
    addBox(this.root, ROPE, 0.075, 1.375, 0.308, 0.06, 0.075, 0.07, 0.02, 0.25, 0.05);
    part(this.root, SIGN_RING_GEO, IRON, SIGN_X, SIGN_Y + 0.01, SIGN_Z, 0, 0.4, 0);

    this.signPivot.position.set(SIGN_X, SIGN_Y, SIGN_Z);
    this.root.add(this.signPivot);
    part(this.signPivot, SIGN_RING_GEO, IRON, 0, 0, 0, 0, 0.2, 0);
    addRope(this.signPivot, new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.135, -0.13, 0), 0.012, ROPE);
    addRope(this.signPivot, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.135, -0.13, 0), 0.012, ROPE);
    part(this.signPivot, SIGN_BOARD_GEO, SIGN_FACE, 0, SIGN_BOARD_Y, 0);
    for (const side of [-1, 1]) {
      part(this.signPivot, SIGN_PANEL_GEO, SIGN_PANEL, 0, SIGN_BOARD_Y, side * 0.025, 0, 0, 0.012);
      const bottle = makeSignBottle(this.signGlass);
      bottle.position.set(0, SIGN_BOTTLE_Y, side * 0.058);
      if (side < 0) bottle.rotation.y = Math.PI;
      this.signPivot.add(bottle);
    }
    this.animated.push(this.signPivot);
  }

  private addFence(): void {
    this.addFenceRun([-0.98, -0.5, -0.04, 0.42, 0.92], 1.27, false);
    this.addFenceRun([0.14, 0.52, 0.9, 1.26], -0.98, true);
    this.addFenceRun([0.9, 1.25], 0.98, true);
  }

  private addFenceRun(positions: readonly number[], fixed: number, alongX: boolean): void {
    for (let i = 0; i < positions.length; i++) {
      const p = positions[i];
      const tilt = ((i % 2) * 2 - 1) * 0.055;
      const height = 0.32 + (i % 3) * 0.025;
      if (alongX) {
        addBox(this.root, i % 2 === 0 ? WOOD : WOOD_PALE, p, DECK_Y + height / 2, fixed, 0.055, height, 0.055, 0.04 * (i % 2), i * 0.3, tilt);
      } else {
        addBox(this.root, i % 2 === 0 ? WOOD : WOOD_PALE, fixed, DECK_Y + height / 2, p, 0.055, height, 0.055, tilt, i * 0.3, 0.04 * (i % 2));
      }
    }
    for (let i = 0; i < positions.length - 1; i++) {
      const a = positions[i];
      const b = positions[i + 1];
      const span = b - a;
      const mid = (a + b) * 0.5;
      const broken = i === 1;
      for (let row = 0; row < 2; row++) {
        const y = DECK_Y + (row === 0 ? 0.115 : 0.235) + (i % 2) * 0.012;
        const length = broken && row === 1 ? span * 0.52 : span + 0.02;
        const offset = broken && row === 1 ? (i % 2 === 0 ? -1 : 1) * (span - length) * 0.5 : 0;
        const material = row === 0 ? WOOD_DARK : i % 2 === 0 ? WOOD_PALE : WOOD;
        const rx = ((i + row) % 2 === 0 ? 1 : -1) * 0.028;
        const rz = ((i % 3) - 1) * 0.024;
        if (alongX) {
          addBox(this.root, material, mid + offset, y, fixed + (row === 0 ? 0.006 : -0.004), length, 0.055, 0.034, rz, 0.02, rx);
        } else {
          addBox(this.root, material, fixed - (row === 0 ? 0.006 : -0.004), y, mid + offset, 0.034, 0.055, length, rx, 0.02, rz);
        }
      }
    }
  }

  private addTables(): void {
    this.addYardTable(TABLE_A.x, DECK_Y, TABLE_A.z, 0.22);
    this.addYardTable(TABLE_B.x, DECK_Y, TABLE_B.z, -0.2);
    this.addYardTable(UXC, UPPER_BASE, -0.2, 0.05);

    for (let i = 0; i < 6; i++) {
      const center = i < 3 ? TABLE_A : TABLE_B;
      const dx = TABLE_STOOLS[i * 2];
      const dz = TABLE_STOOLS[i * 2 + 1];
      const px = center.x + dx;
      const pz = center.z + dz;
      this.addSeatedPirate(YARD_LOOKS[i], DECK_Y, px, pz, faceYaw(px, pz, center.x, center.z));
    }
  }

  private addYardTable(x: number, baseY: number, z: number, yaw: number): void {
    const table = new THREE.Group();
    table.position.set(x, baseY, z);
    table.rotation.y = yaw;
    this.root.add(table);
    part(table, TABLE_TOP_GEO, WOOD_PALE, 0, 0.3, 0, 0.02, 0.1, 0.025);
    for (const side of [-1, 1]) {
      part(table, TABLE_LEG_GEO, WOOD_DARK, side * 0.15, 0.15, 0, 0.42, 0, 0.04);
      part(table, TABLE_LEG_GEO, WOOD_DARK, side * 0.15, 0.15, 0, -0.42, 0, -0.03);
    }
    part(table, TABLE_STRETCHER_GEO, WOOD, 0, 0.125, 0, 0, 0, 0.03);
    const mugA = makeRumMug();
    mugA.position.set(-0.09, TABLE_TOP_LOCAL_Y, 0.05);
    mugA.rotation.y = 0.6;
    table.add(mugA);
    const mugB = makeRumMug();
    mugB.position.set(0.085, TABLE_TOP_LOCAL_Y, -0.02);
    mugB.rotation.y = 2.1;
    table.add(mugB);
    part(table, BOTTLE_PROP_GEO, GLASS_GREEN, 0.02, TABLE_TOP_LOCAL_Y + 0.04, -0.11, 0.05, 0, -0.08);
  }

  private addSupply(): void {
    const barrelSpots: readonly number[] = [
      0.22, -0.79, 0.1, 0.4, -0.81, -0.15, 0.57, -0.79, 0.25
    ];
    for (let i = 0; i < 3; i++) {
      const barrel = makeBarrel(true);
      barrel.position.set(barrelSpots[i * 3], DECK_Y, barrelSpots[i * 3 + 1]);
      barrel.rotation.y = barrelSpots[i * 3 + 2];
      barrel.rotation.z = ((i % 2) * 2 - 1) * 0.025;
      barrel.scale.setScalar(0.8);
      this.root.add(barrel);
      this.inputItems.push(barrel);
    }
    const crateSpots: readonly number[] = [
      0.87, -0.79, 0, 0.16, 1.05, -0.78, 0, -0.12, 0.88, -0.78, 0.24, 0.24
    ];
    for (let i = 0; i < 3; i++) {
      const crate = makeFishCrate();
      crate.position.set(crateSpots[i * 4], DECK_Y + crateSpots[i * 4 + 2], crateSpots[i * 4 + 1]);
      crate.rotation.y = crateSpots[i * 4 + 3];
      crate.rotation.z = i === 2 ? 0.05 : 0;
      crate.scale.setScalar(0.8);
      this.root.add(crate);
      this.inputItems.push(crate);
    }
  }

  private addQueue(): void {
    for (let i = 0; i < QUEUE_PATH.length / 2; i++) {
      const x = QUEUE_PATH[i * 2];
      const z = QUEUE_PATH[i * 2 + 1];
      const targetX = i === 0 ? -0.39 : QUEUE_PATH[(i - 1) * 2];
      const targetZ = i === 0 ? 0.2 : QUEUE_PATH[(i - 1) * 2 + 1];
      const yaw = faceYaw(x, z, targetX, targetZ);
      const rig = createTavernPirateRig(PIRATE_LOOKS[QUEUE_LOOKS[i]], "stand");
      rig.root.position.set(x, DECK_Y, z);
      rig.root.rotation.y = yaw;
      this.root.add(rig.root);
      this.queue.push({ rig, x, z, yaw });
      this.animated.push(rig.root);
    }
  }

  private addSeatedPirate(lookIndex: number, baseY: number, x: number, z: number, yaw: number): void {
    const look = PIRATE_LOOKS[lookIndex];
    const barrel = makeBarrel(false);
    barrel.scale.setScalar(SEAT_BARREL_SCALE);
    barrel.position.set(x, baseY, z);
    barrel.rotation.y = lookIndex * 0.7;
    barrel.rotation.z = ((lookIndex % 3) - 1) * 0.03;
    this.root.add(barrel);
    const rig = createTavernPirateRig(look, "sit");
    rig.root.position.set(x, baseY + SEAT_HEIGHT - 0.25 * look.scale + 0.006, z);
    rig.root.rotation.y = yaw;
    this.root.add(rig.root);
    this.seated.push(rig);
    this.animated.push(rig.root);
  }

  private addStander(lookIndex: number, x: number, baseY: number, z: number, yaw: number, kind: Stander["kind"], index: number): Stander {
    const rig = createTavernPirateRig(PIRATE_LOOKS[lookIndex], "stand");
    rig.root.position.set(x, baseY, z);
    rig.root.rotation.y = yaw;
    this.root.add(rig.root);
    const stander: Stander = { rig, base: new THREE.Vector3(x, baseY, z), kind, index };
    this.standers.push(stander);
    this.animated.push(rig.root);
    return stander;
  }

  private addBarCrowd(): void {
    const barX = -0.925;
    const barZ = -0.1;
    const patrons: readonly number[] = [
      -1.08, 0.06, 0.012, -0.875, 0.032, 0.008, -0.712, 0.062, 0.01
    ];
    for (let i = 0; i < 3; i++) {
      const x = patrons[i * 3];
      const z = patrons[i * 3 + 1];
      const yaw = faceYaw(x, z, barX, barZ);
      this.addStander(BAR_LOOKS[i], x, DECK_Y, z, yaw, "patron", i);
    }
    this.addStander(BARTENDER_LOOK, barX, DECK_Y, -0.27, 0.06, "bartender", 0);
  }

  private addGalleryCrowd(): void {
    const spots: readonly number[] = [
      -0.88, -0.37, 16, -0.4, -0.36, 17, -0.67, 0.13, 18
    ];
    for (let i = 0; i < 3; i++) {
      const x = spots[i * 3];
      const z = spots[i * 3 + 1];
      this.addSeatedPirate(spots[i * 3 + 2], UPPER_BASE, x, z, faceYaw(x, z, UXC, -0.2));
    }
    this.addStander(GALLERY_TOAST_LOOK, -0.25, UPPER_BASE, 0.05, faceYaw(-0.25, 0.05, UXC, -0.2), "toast", 0);
  }

  private addLanterns(): void {
    // Wall lantern on the house corner, hung from an iron bracket.
    addBeam(this.root, new THREE.Vector3(-0.04, DECK_Y + 0.57, HZ1 + 0.02), new THREE.Vector3(-0.04, DECK_Y + 0.585, HZ1 + 0.11), 0.025, IRON);
    this.addHangingLantern(-0.04, DECK_Y + 0.58, HZ1 + 0.095, 0.05, 0.3);

    // Crooked yard lamp post at the front-right fence corner.
    const postX = 1.21;
    const postZ = 0.9;
    addBox(this.root, WOOD_DARK, postX, DECK_Y + 0.39, postZ, 0.06, 0.78, 0.06, 0.02, 0, -0.035);
    addBox(this.root, WOOD_DARK, postX - 0.09, DECK_Y + 0.77, postZ, 0.24, 0.045, 0.045, 0, 0, 0.07);
    addBeam(this.root, new THREE.Vector3(postX, DECK_Y + 0.6, postZ), new THREE.Vector3(postX - 0.11, DECK_Y + 0.76, postZ), 0.03, WOOD_DARK);
    addBox(this.root, WOOD_PALE, postX + 0.12, DECK_Y + 0.2, postZ, 0.05, 0.34, 0.055, 0.06, 0.2, 0.03);
    this.addHangingLantern(postX - 0.17, DECK_Y + 0.74, postZ, 0.06, 1.9);
  }

  private addHangingLantern(x: number, y: number, z: number, stringLen: number, phase: number): void {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    this.root.add(pivot);
    addRope(pivot, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -stringLen, 0), 0.01, ROPE);
    const bodyY = -stringLen - 0.06;
    part(pivot, LANTERN_TOP_GEO, IRON, 0, bodyY + 0.052, 0);
    part(pivot, LANTERN_CORE_GEO, this.lanternGlow, 0, bodyY, 0);
    part(pivot, LANTERN_BASE_GEO, IRON, 0, bodyY - 0.048, 0);
    this.lanterns.push({ pivot, phase });
    this.animated.push(pivot);
  }

  public sync(building: Building): void {
    const supplies = Math.min(
      this.inputItems.length,
      Math.max(0, Math.round(building.getInputFill() * this.inputItems.length))
    );
    for (let i = 0; i < this.inputItems.length; i++) this.inputItems[i].visible = i < supplies;
    this.recruits = Math.min(
      this.queue.length,
      Math.max(0, Math.round(building.getOutputFill() * TAVERN_OUTPUT_MAX))
    );
    this.applyCrowdVisibility();
  }

  /** An idle tavern is empty: no pirates anywhere and no chimney smoke. */
  private applyCrowdVisibility(): void {
    for (let i = 0; i < this.queue.length; i++) {
      this.queue[i].rig.root.visible = this.working && i < this.recruits;
    }
    for (let i = 0; i < this.seated.length; i++) this.seated[i].root.visible = this.working;
    for (let i = 0; i < this.standers.length; i++) this.standers[i].rig.root.visible = this.working;
    for (let i = 0; i < this.smokePuffs.length; i++) this.smokePuffs[i].visible = this.working;
  }

  public animate(timeTicks: number, working: boolean): void {
    const t = timeTicks;
    if (this.working !== working) {
      this.working = working;
      this.applyCrowdVisibility();
    }
    const doorDt = Math.min(Math.max(t - this.lastDoorTick, 0), 2);
    this.lastDoorTick = t;
    this.doorAngle += ((working ? -0.52 : 0) - this.doorAngle) * (1 - Math.exp(-doorDt * 1.4));
    this.doorPivot.rotation.y = this.doorAngle + (working ? Math.sin(t * 0.12) * 0.025 : 0);
    // Constant tavern life: sign sway, lantern swing and flicker, window glow and chimney smoke.
    this.signPivot.rotation.x = Math.sin(t * 0.075) * 0.24 + Math.sin(t * 0.031 + 1.3) * 0.07
      + (working ? Math.sin(t * 0.17) * 0.07 : 0);
    this.signPivot.rotation.z = Math.sin(t * 0.043 + 0.4) * 0.025;
    const flicker = Math.sin(t * 0.23) * 0.5 + Math.sin(t * 0.41 + 1.7) * 0.3 + Math.sin(t * 0.13 + 0.4) * 0.2;
    this.lanternGlow.emissiveIntensity = 1.08 + flicker * 0.16;
    this.windowGlow.emissiveIntensity = 0.56 + Math.sin(t * 0.05 + 0.6) * 0.07;
    this.interiorGlow.emissiveIntensity = 0.34 + Math.sin(t * 0.037 + 1.1) * 0.03;
    for (let i = 0; i < this.lanterns.length; i++) {
      const lantern = this.lanterns[i];
      lantern.pivot.rotation.x = Math.sin(t * 0.11 + lantern.phase) * 0.11;
      lantern.pivot.rotation.z = Math.cos(t * 0.083 + lantern.phase) * 0.08;
    }
    if (working) for (let i = 0; i < this.smokePuffs.length; i++) {
      const puff = this.smokePuffs[i];
      const phase = (t * 0.022 + i / this.smokePuffs.length) % 1;
      puff.position.set(
        CHIMNEY_X + phase * 0.24 + Math.sin(phase * 5 + i * 1.7) * 0.045,
        CHIMNEY_TOP_Y + phase * 0.56,
        CHIMNEY_Z + Math.cos(phase * 4 + i * 2.1) * 0.045
      );
      const grow = Math.min(1, phase * 8);
      puff.scale.setScalar((0.35 + phase * 1.05) * grow * (1 - phase));
    }
    for (let i = 0; i < this.seated.length; i++) this.animateSeated(this.seated[i], i, t, working);
    for (let i = 0; i < this.queue.length; i++) this.animateQueue(this.queue[i], i, t, working);
    for (let i = 0; i < this.standers.length; i++) this.animateStander(this.standers[i], t, working);
  }

  private animateSeated(rig: TavernPirateRig, index: number, t: number, working: boolean): void {
    const k = working ? 1 : 0;
    const phase = index * 1.73;
    const sway = Math.sin(t * 0.085 + phase) * k;
    const rawCheer = Math.max(0, Math.sin(t * 0.145 + phase * 1.3));
    const cheer = rawCheer * rawCheer * rawCheer * k;
    rig.root.rotation.x = sway * 0.012;
    rig.root.rotation.z = sway * 0.03;
    rig.torso.rotation.set(0.045 - cheer * 0.08 + Math.abs(sway) * 0.025, sway * 0.07, sway * 0.055);
    rig.head.rotation.set(-0.05 - cheer * 0.2, sway * 0.32, sway * 0.05);
    rig.armRight.rotation.set(-0.55 - cheer * 0.9 + sway * 0.06, 0, -0.28 - cheer * 0.32);
    rig.foreRight.rotation.x = -1.15 - cheer * 0.22;
    rig.armLeft.rotation.set(-0.35 + sway * 0.12, 0, 0.24);
    rig.foreLeft.rotation.x = -0.85 - cheer * 0.18;
  }

  private animateQueue(slot: QueueSlot, index: number, t: number, working: boolean): void {
    const k = working ? 1 : 0;
    const rig = slot.rig;
    const phase = index * 1.61;
    const shuffle = Math.sin(t * 0.12 + phase) * k;
    const bob = Math.abs(Math.sin(t * 0.24 + phase)) * k;
    rig.root.rotation.x = 0;
    rig.root.rotation.z = 0;
    rig.torso.rotation.set(bob * 0.03, shuffle * 0.09, shuffle * 0.045);
    rig.head.rotation.set(-0.02 + bob * 0.04, Math.sin(t * 0.07 + phase * 1.9) * 0.45 * k, shuffle * 0.05);
    rig.armLeft.rotation.set(0.03 + shuffle * 0.15, 0, 0.17 + bob * 0.05);
    rig.foreLeft.rotation.x = -0.14 - bob * 0.12;
    if (rig.mug !== null) {
      rig.armRight.rotation.set(-0.55 + shuffle * 0.1, 0, -0.28);
      rig.foreRight.rotation.x = -1.15 - Math.max(0, Math.sin(t * 0.18 + phase)) * 0.3 * k;
    } else {
      rig.armRight.rotation.set(0.03 - shuffle * 0.15, 0, -0.17 - bob * 0.05);
      rig.foreRight.rotation.x = -0.14 - bob * 0.12;
    }
    const step = index === 0 ? Math.max(0, Math.sin(t * 0.13)) * 0.07 * k : 0;
    rig.root.position.set(slot.x + Math.sin(slot.yaw) * step, DECK_Y, slot.z + Math.cos(slot.yaw) * step);
  }

  private animateStander(stander: Stander, t: number, working: boolean): void {
    const k = working ? 1 : 0;
    const rig = stander.rig;
    const phase = stander.index * 1.61 + 0.4;
    rig.root.rotation.x = 0;
    rig.root.rotation.z = 0;
    if (stander.kind === "bartender") {
      const wipe = Math.max(0, Math.sin(t * 0.16)) * k;
      rig.root.position.set(stander.base.x + Math.sin(t * 0.07) * 0.085 * k, stander.base.y, stander.base.z);
      rig.torso.rotation.set(0.04 + wipe * 0.05, Math.sin(t * 0.07) * 0.25 * k, 0);
      rig.head.rotation.set(0.02, -Math.sin(t * 0.07) * 0.3 * k + Math.sin(t * 0.11) * 0.1 * k, 0);
      rig.armLeft.rotation.set(-0.35 - wipe * 0.35, 0, 0.2 + Math.sin(t * 0.16 + 0.8) * 0.2 * k);
      rig.foreLeft.rotation.x = -0.85 - wipe * 0.25;
      rig.armRight.rotation.set(-0.55 - Math.sin(t * 0.09) * 0.12 * k, 0, -0.28);
      rig.foreRight.rotation.x = -1.15;
      return;
    }
    const sway = Math.sin(t * 0.09 + phase) * k;
    const bob = Math.abs(Math.sin(t * 0.2 + phase)) * k;
    if (stander.kind === "patron") {
      const rawDrink = Math.max(0, Math.sin(t * 0.13 + phase));
      const cheer = rawDrink * rawDrink * rawDrink * k;
      rig.torso.rotation.set(0.03 + bob * 0.02 + cheer * 0.06, sway * 0.12, sway * 0.05);
      rig.head.rotation.set(0.02 - cheer * 0.15, sway * 0.35 + Math.sin(t * 0.06 + phase) * 0.25 * k, sway * 0.04);
      rig.armLeft.rotation.set(0.03 + sway * 0.12, 0, 0.17 + bob * 0.04);
      rig.foreLeft.rotation.x = -0.14 - bob * 0.1;
      rig.armRight.rotation.set(-0.55 - cheer * 0.75 + sway * 0.06, 0, -0.28 - cheer * 0.3);
      rig.foreRight.rotation.x = -1.15 - cheer * 0.35;
      return;
    }
    // Gallery toastmaster raising his mug over the crowd.
    const rawRaise = Math.max(0, Math.sin(t * 0.12));
    const raise = rawRaise * rawRaise * k;
    rig.root.position.set(stander.base.x, stander.base.y + bob * 0.018, stander.base.z);
    rig.torso.rotation.set(-0.04 * raise + Math.sin(t * 0.09) * 0.03 * k, sway * 0.1, sway * 0.06);
    rig.head.rotation.set(-0.1 * raise, Math.sin(t * 0.07) * 0.3 * k, sway * 0.05);
    rig.armLeft.rotation.set(-0.5 * raise, 0, 0.5 + raise * 0.55);
    rig.foreLeft.rotation.x = -0.4 - raise * 0.5;
    rig.armRight.rotation.set(-0.55 - raise * 1.25, 0, -0.28 - raise * 0.4);
    rig.foreRight.rotation.x = -1.15 - raise * 0.1;
  }
}

export function createTavernModel(): BuildingModel {
  return new TavernModel();
}
