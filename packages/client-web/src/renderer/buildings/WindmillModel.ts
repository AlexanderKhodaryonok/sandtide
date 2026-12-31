import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  IRON, RUST, SCARLET, SLATE_DARK, STONE, STONE_DARK, TUNNEL_DARK, UNIT_BOX_GEO,
  WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck, addRope, disableShadows,
  enableShadows, makeBarrel, makeOpenCrate, part, standardMaterial
} from "./BuildingParts";
import { FlourSackPile, GrainPile, makeFlourSack } from "./ResourceProps";
import { WindmillMechanism, createWindmillMechanism } from "./WindmillMechanism";
import {
  WINDMILL_MILLER_LAYOUT, WindmillMillerRig, createWindmillMillerRig
} from "./WindmillMiller";
import {
  VANE_ROD_GEO, createSkullWeathervane, createWindmillSailRotor
} from "./WindmillSails";

const INPUT_MAX = getBuildingDef(BuildingType.Windmill).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Windmill).outputBufferMax;
const TAU = Math.PI * 2;
const DECK_Y = 0.095;
const PIRATE_Y = DECK_Y + 0.012;

const TOWER_X = -0.28;
const TOWER_Z = -0.24;
const HUB_X = -0.14;
const HUB_Y = 1.97;
/** Far enough in front of the roof eaves, sign and awning that the sails never cut them. */
const HUB_Z = 0.94;

const DOOR_X = 0.02;
const DOOR_Z = 0.53;

const HOPPER_X = 0.56;
const HOPPER_Z = 0.22;
const HOPPER_TOP_Y = 0.94;
const SPOUT_END = new THREE.Vector3(1.0, 0.74, 0.68);
const FILL_SACK_X = 1.02;
const FILL_SACK_Z = 0.68;
const OUTPUT_X = -0.44;
const OUTPUT_Z = 1.04;
const GRAIN_BIN_X = 1.05;
const GRAIN_BIN_Z = 0.1;

const DOOR_OUTSIDE = { x: 0.03, z: 0.91 };
const DOOR_INSIDE = { x: 0.01, z: 0.4 };
const GRAIN_STAND = { x: 0.75, z: 0.38 };
const GRAIN_BIN = { x: GRAIN_BIN_X, z: GRAIN_BIN_Z };
const HOPPER_STAND = { x: HOPPER_X, z: 0.7 };
const SPOUT_STAND = { x: 0.78, z: 0.82 };

const MILLER_SCALE = 0.9;
const WALK_SPEED = 0.62;
const TURN_SPEED = 9;
const PICK_TIME = 0.65;
const TIP_TIME = 1.05;
const FILL_TIME = 1.5;
const SAIL_IDLE_SPEED = 0.22;
const SAIL_WORK_SPEED = 0.95;
const DOOR_SPEED = 2.2;

const STONE_WARM = standardMaterial(0x9e8d72, 0.94, 0.01, false, true);
const STONE_PALE = standardMaterial(0xbba98a, 0.93, 0.01, false, true);
const STONE_MOSS = standardMaterial(0x7e7c63, 0.95, 0.01, false, true);
const ROOF_SLATE = standardMaterial(0x4a5363, 0.92, 0.04, false, true);
const ROOF_SLATE_LIGHT = standardMaterial(0x657082, 0.9, 0.04, false, true);
const DOOR_WOOD = standardMaterial(0x684022, 0.88, 0.03, false, true);
const DOOR_WOOD_PALE = standardMaterial(0x916035, 0.86, 0.03, false, true);
const SACK = standardMaterial(0xcdb68b, 0.94, 0.01, false, true);
const FLOUR_WHITE = standardMaterial(0xf5eddc, 0.95, 0.01, false, true);
const GRAIN = standardMaterial(0xe2b64d, 0.9, 0.02, false, true);
const PENNANT_RED = standardMaterial(0xa84a36, 0.9, 0.02, true, true);
const GLOW_WINDOW = WINDOW_LIT.clone();
GLOW_WINDOW.emissiveIntensity = 0.75;
const LANTERN_GLASS = WINDOW_LIT.clone();
LANTERN_GLASS.emissiveIntensity = 1.05;
const FLOUR_STREAM_MAT = new THREE.MeshBasicMaterial({
  color: 0xfffbf0, transparent: true, opacity: 0.72, depthWrite: false
});
const FLOUR_PUFF_GEO = new THREE.SphereGeometry(0.042, 6, 4);
const GRAIN_FALL_GEO = new THREE.SphereGeometry(0.017, 5, 4);
const GRAIN_FALL = new THREE.MeshBasicMaterial({ color: 0xf7df96, toneMapped: false });

enum MillerState {
  Inside,
  Opening,
  Exiting,
  WalkingToGrain,
  Picking,
  WalkingToHopper,
  Tipping,
  WalkingToSpout,
  Filling,
  ReturningHome,
  Entering,
  Closing
}

interface Swayer {
  readonly node: THREE.Object3D;
  readonly amplitude: number;
  readonly speed: number;
  readonly offset: number;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function smooth01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function stepToward(current: number, target: number, maxStep: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

function approachAngle(current: number, target: number, maxStep: number): number {
  let delta = (target - current) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  if (Math.abs(delta) <= maxStep) return current + delta;
  return current + Math.sign(delta) * maxStep;
}

function box(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(width, height, depth);
  return mesh;
}

/** Faceted, slightly lumpy shell sampled from a (radius, y) profile. */
function shell(
  profile: readonly (readonly [number, number])[],
  material: THREE.Material,
  centerX: number, centerZ: number, lump: number, phase: number
): THREE.Mesh {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius, y));
  const geometry = new THREE.LatheGeometry(points, 10);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const wobble = 1 + lump * (
      Math.sin(angle * 3 + y * 4.7 + phase) * 0.62 +
      Math.sin(angle * 5 - y * 6.3 + phase * 1.9) * 0.38
    );
    position.setXYZ(i, x * wobble, y, z * wobble);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(centerX, 0, centerZ);
  return mesh;
}

function towerShift(y: number): { x: number; z: number } {
  const t = clamp01((y - 1.22) / 1.05);
  return { x: TOWER_X + 0.045 * t, z: TOWER_Z + 0.015 * t };
}

function towerRadiusAt(y: number): number {
  if (y <= 1.3) return lerp(0.83, 0.7, clamp01((y - 0.14) / 1.2));
  return lerp(0.74, 0.62, clamp01((y - 1.27) / 1.0));
}

/** Front (+Z) face of the stone drum at a given x and height. */
function towerFrontZ(x: number, y: number): number {
  const center = towerShift(y);
  const radius = towerRadiusAt(y) + 0.015;
  const dx = x - center.x;
  return center.z + Math.sqrt(Math.max(0, radius * radius - dx * dx));
}

function addChute(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  width: number, bottom: THREE.Material, side: THREE.Material
): void {
  addBeam(parent, from, to, 0.045, bottom);
  const direction = to.clone().sub(from);
  const sideDir = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
  if (sideDir.lengthSq() < 0.001) return;
  const offset = sideDir.multiplyScalar(width * 0.5);
  addBeam(parent, from.clone().add(offset), to.clone().add(offset), 0.032, side);
  addBeam(parent, from.clone().sub(offset), to.clone().sub(offset), 0.032, side);
}

/**
 * Windmill: a leaning stone tower under a bent slate cap, carrying four huge torn
 * canvas sails on a crooked timber lattice. A skull weathervane creaks on the tip,
 * a single flour-dusted pirate miller ferries grain sacks to the hopper and tends the
 * flour spout, and the sack pile tracks the output buffer. The sails turn in the wind
 * even while idle and speed up while a batch of Grain is being milled into Flour.
 */
export class WindmillModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly rotor = createWindmillSailRotor();
  private readonly vane = createSkullWeathervane();
  private readonly doorLeaf = new THREE.Group();
  private readonly signPivot = new THREE.Group();
  private readonly pennant = new THREE.Group();
  private readonly inputPile = new GrainPile(INPUT_MAX);
  private readonly outputPile = new FlourSackPile(OUTPUT_MAX, 0.12, 0.115);
  private readonly outputRoot = new THREE.Group();
  private readonly fillingSack = makeFlourSack(4);
  private readonly grainMound: THREE.Mesh;
  private readonly mechanism: WindmillMechanism;
  private readonly miller: WindmillMillerRig = createWindmillMillerRig();
  private stream!: THREE.Mesh;
  private readonly puffs: THREE.Mesh[] = [];
  private readonly puffMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly grainFall: THREE.Mesh[] = [];
  private readonly swayers: Swayer[] = [];

  private millerState = MillerState.Inside;
  private stateElapsed = 0;
  private walkPhase = 0;
  private doorOpen = 0;
  private sailAngle = 0.24;
  private sailSpeed = SAIL_IDLE_SPEED;
  private effectPhase = 0;
  private lastTime: number | null = null;
  private flourActive = false;
  private grainPour = false;

  public constructor() {
    this.addDeck();
    this.addTower();
    this.addRoofAndVane();
    this.addDoor();
    this.addSignAndLantern();
    this.addWindows();
    this.addGallery();
    this.addMillingYard();

    this.grainMound = new THREE.Mesh(new THREE.SphereGeometry(0.215, 10, 6), GRAIN);
    this.grainMound.position.set(HOPPER_X, HOPPER_TOP_Y - 0.08, HOPPER_Z);
    this.grainMound.scale.set(1, 0.34, 1);
    this.root.add(this.grainMound);

    this.mechanism = createWindmillMechanism(HOPPER_X, HOPPER_Z, HOPPER_TOP_Y);
    this.root.add(this.mechanism.root);
    this.addSails();
    this.addDust();
    this.addMiller();

    enableShadows(this.root);
    disableShadows(this.rotor);
    disableShadows(this.vane);
    disableShadows(this.doorLeaf);
    disableShadows(this.signPivot);
    disableShadows(this.pennant);
    disableShadows(this.inputPile.root);
    disableShadows(this.outputRoot);
    disableShadows(this.grainMound);
    disableShadows(this.mechanism.root);
    disableShadows(this.miller.root);
    disableShadows(this.stream);
    for (const puff of this.puffs) disableShadows(puff);
    for (const grain of this.grainFall) disableShadows(grain);
  }

  private addDeck(): void {
    const deck = new THREE.Group();
    deck.position.set(0.01, 0, -0.01);
    this.root.add(deck);
    addCrookedDeck(deck, 8, WOOD_DARK, WOOD, 2.74, 2.66);
    // Heavy rim stones and corner feet under the tower plinth.
    for (const [x, z] of [[-1.16, -0.72], [-0.22, -1.13], [0.66, -0.62], [-1.06, 0.8]]) {
      const stone = part(this.root, new RoundedBoxGeometry(0.28, 0.14, 0.24, 2, 0.035),
        STONE_DARK, x, 0.055, z, 0.04, (x + z) * 0.2, 0.03);
      stone.castShadow = true;
    }
  }

  private addTower(): void {
    const addShell = (
      profile: readonly (readonly [number, number])[], material: THREE.Material,
      x: number, z: number, lump: number, phase: number
    ): THREE.Mesh => {
      const mesh = shell(profile, material, x, z, lump, phase);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    addShell([[0.01, 0.085], [0.93, 0.085], [0.89, 0.19], [0.84, 0.29]], STONE_DARK,
      TOWER_X, TOWER_Z, 0.015, 0.4);
    addShell([[0.83, 0.14], [0.81, 0.44], [0.77, 0.8], [0.72, 1.17], [0.7, 1.33]], STONE_WARM,
      TOWER_X, TOWER_Z, 0.026, 1.1);
    addShell([[0.745, 1.27], [0.715, 1.62], [0.67, 1.96], [0.62, 2.27]], STONE,
      TOWER_X + 0.045, TOWER_Z + 0.015, 0.026, 2.7);
    addShell([[0.735, 2.18], [0.79, 2.25], [0.73, 2.35], [0.58, 2.39]], STONE_DARK,
      TOWER_X + 0.06, TOWER_Z + 0.02, 0.02, 0.2);

    const blockGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.03);
    const materials: readonly THREE.Material[] = [STONE_PALE, STONE_MOSS, STONE_WARM, STONE];
    const courses: readonly { y: number; count: number; phase: number; skipDoor: boolean }[] = [
      { y: 0.47, count: 10, phase: 0.2, skipDoor: true },
      { y: 0.79, count: 9, phase: 0.5, skipDoor: true },
      { y: 1.09, count: 9, phase: 0.1, skipDoor: false },
      { y: 1.53, count: 9, phase: 0.35, skipDoor: false },
      { y: 1.9, count: 8, phase: 0.55, skipDoor: false }
    ];
    for (let c = 0; c < courses.length; c++) {
      const course = courses[c];
      const center = towerShift(course.y);
      const radius = towerRadiusAt(course.y) + 0.01;
      for (let i = 0; i < course.count; i++) {
        const angle = (i / course.count) * TAU + course.phase;
        if (course.skipDoor) {
          const doorAngle = Math.atan2(DOOR_X - center.x, DOOR_Z - center.z);
          const diff = Math.abs(Math.atan2(Math.sin(angle - doorAngle), Math.cos(angle - doorAngle)));
          if (diff < 0.43) continue;
        }
        if ((i * 7 + c * 3) % 11 === 0) continue;
        const wobble = Math.sin(i * 4.7 + c * 2.3);
        const stone = part(
          this.root, blockGeo, materials[(i + c * 2) % materials.length],
          center.x + Math.sin(angle) * radius,
          course.y + wobble * 0.018,
          center.z + Math.cos(angle) * radius,
          0.06 * Math.sin(i * 2.1), angle, 0.09 * wobble
        );
        stone.scale.set(0.2 + 0.035 * Math.sin(i * 1.9 + c), 0.1, 0.075);
      }
    }

    // Two crooked iron-bound timber rings brace the stone drum.
    for (const y of [1.18, 1.58]) {
      const center = towerShift(y);
      const radius = towerRadiusAt(y) + 0.028;
      const band = part(this.root, new THREE.TorusGeometry(radius, 0.028, 5, 10), WOOD_DARK,
        center.x, y, center.z, Math.PI / 2, 0.06, 0.035);
      band.castShadow = true;
    }
    // Leaning buttresses at the base, one per flank, each made of rough stones.
    for (const angle of [-0.92, 2.35, 3.82]) {
      const top = towerShift(0.95);
      const inner = new THREE.Vector3(
        top.x + Math.sin(angle) * 0.68, 0.92, top.z + Math.cos(angle) * 0.68
      );
      const outer = new THREE.Vector3(
        TOWER_X + Math.sin(angle) * 0.94, 0.1, TOWER_Z + Math.cos(angle) * 0.94
      );
      addBeam(this.root, outer, inner, 0.2, STONE_DARK);
      part(this.root, blockGeo, STONE_WARM, outer.x, 0.16, outer.z, 0.02, angle, 0.04)
        .scale.set(0.32, 0.2, 0.28);
    }
  }

  private addRoofAndVane(): void {
    const addShell = (
      profile: readonly (readonly [number, number])[], material: THREE.Material,
      x: number, z: number, lump: number, phase: number
    ): void => {
      const mesh = shell(profile, material, x, z, lump, phase);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
    };
    addShell([[0.89, 2.3], [0.86, 2.37], [0.67, 2.56], [0.4, 2.76], [0.17, 2.9]], ROOF_SLATE,
      TOWER_X + 0.06, TOWER_Z + 0.02, 0.032, 0.6);
    addShell([[0.25, 2.86], [0.16, 2.96], [0.075, 3.04], [0.022, 3.11]], SLATE_DARK,
      TOWER_X + 0.12, TOWER_Z + 0.06, 0.03, 1.7);
    part(this.root, new THREE.TorusGeometry(0.82, 0.036, 5, 12), WOOD_DARK,
      TOWER_X + 0.055, 2.33, TOWER_Z + 0.018, Math.PI / 2 + 0.03, 0.03, 0.055);
    // Copper ridge cap and rope bindings.
    part(this.root, new THREE.TorusGeometry(0.49, 0.026, 5, 12), RUST,
      TOWER_X + 0.085, 2.68, TOWER_Z + 0.035, Math.PI / 2 - 0.02, 0.1, 0.04);
    addRope(this.root, new THREE.Vector3(TOWER_X + 0.2, 2.36, 0.55),
      new THREE.Vector3(TOWER_X + 0.3, 2.7, 0.19), 0.024);

    // Mismatched shingle plates and one rusted sheet nailed over a leak.
    const plates: readonly { a: number; y: number; w: number; h: number; m: THREE.Material }[] = [
      { a: 0.35, y: 2.48, w: 0.3, h: 0.28, m: ROOF_SLATE_LIGHT },
      { a: 1.6, y: 2.55, w: 0.26, h: 0.24, m: SLATE_DARK },
      { a: 2.9, y: 2.49, w: 0.32, h: 0.27, m: ROOF_SLATE_LIGHT },
      { a: 4.35, y: 2.6, w: 0.27, h: 0.25, m: RUST },
      { a: 5.45, y: 2.47, w: 0.25, h: 0.26, m: SLATE_DARK }
    ];
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i];
      const radius = 0.88 - (p.y - 2.32) * 0.96;
      const holder = new THREE.Group();
      holder.rotation.y = p.a;
      this.root.add(holder);
      const plate = box(holder, p.m, 0, p.y, radius + 0.035,
        p.w, p.h, 0.035, -0.64, 0.02, 0.05 * (i % 2 === 0 ? 1 : -1));
      plate.castShadow = true;
    }

    const vaneBase = new THREE.Vector3(TOWER_X + 0.12, 3.04, TOWER_Z + 0.06);
    const rod = part(this.root, VANE_ROD_GEO, IRON, vaneBase.x, vaneBase.y + 0.11, vaneBase.z, 0, 0, -0.1);
    rod.castShadow = true;
    const collar = part(this.root, new THREE.TorusGeometry(0.055, 0.018, 5, 9), IRON,
      vaneBase.x, vaneBase.y + 0.02, vaneBase.z, Math.PI / 2);
    collar.castShadow = true;
    this.vane.position.set(vaneBase.x - 0.02, vaneBase.y + 0.28, vaneBase.z);
    this.root.add(this.vane);
  }

  private addDoor(): void {
    const baseY = DECK_Y + 0.005;
    const doorH = 0.65;
    // Recessed dark doorway and a crooked timber surround.
    box(this.root, TUNNEL_DARK, DOOR_X, baseY + doorH * 0.5, DOOR_Z - 0.045, 0.4, doorH, 0.07);
    for (const side of [-1, 1]) {
      box(this.root, WOOD_DARK, DOOR_X + side * 0.225, baseY + doorH * 0.5 + 0.015, DOOR_Z + 0.005,
        0.07, doorH + 0.1, 0.1, 0, 0, side * 0.018);
    }
    box(this.root, WOOD, DOOR_X, baseY + doorH + 0.072, DOOR_Z + 0.006, 0.58, 0.09, 0.12, 0, 0, 0.02);
    box(this.root, WOOD_PALE, DOOR_X + 0.02, baseY + doorH + 0.14, DOOR_Z - 0.004, 0.64, 0.055, 0.15, 0, 0, -0.045);
    for (let i = 0; i < 3; i++) {
      const x = DOOR_X - 0.22 + i * 0.22;
      box(this.root, i === 0 ? WOOD_PALE : ROOF_SLATE, x, baseY + doorH + 0.185, DOOR_Z + 0.025,
        0.21, 0.045, 0.23, 0.12, 0, -0.13 + i * 0.11);
    }

    this.doorLeaf.position.set(DOOR_X - 0.175, baseY, DOOR_Z + 0.022);
    this.root.add(this.doorLeaf);
    const leafW = 0.34;
    const leafH = doorH - 0.04;
    for (let i = 0; i < 3; i++) {
      box(this.doorLeaf, i === 1 ? DOOR_WOOD_PALE : DOOR_WOOD, 0.032 + i * 0.108, leafH * 0.5, 0,
        0.106, leafH, 0.035, 0, 0, (i - 1) * 0.012);
    }
    box(this.doorLeaf, WOOD_DARK, leafW * 0.5, 0.11, 0.026, leafW - 0.025, 0.06, 0.024, 0, 0, 0.02);
    box(this.doorLeaf, WOOD_DARK, leafW * 0.5, leafH - 0.11, 0.026, leafW - 0.025, 0.06, 0.024, 0, 0, -0.02);
    box(this.doorLeaf, WOOD_DARK, leafW * 0.5, leafH * 0.52, 0.027, 0.05, leafH * 0.78, 0.022, 0, 0, 0.56);
    for (const y of [0.17, leafH - 0.16]) {
      box(this.doorLeaf, IRON, 0.09, y, 0.03, 0.14, 0.03, 0.022);
    }
    part(this.doorLeaf, new THREE.TorusGeometry(0.028, 0.008, 5, 9), IRON, leafW - 0.055, leafH * 0.48, 0.049);
  }

  private addSignAndLantern(): void {
    // Swinging flour-sack trade sign above the door.
    const signY = DECK_Y + 0.93;
    addBeam(this.root, new THREE.Vector3(DOOR_X - 0.24, signY, DOOR_Z + 0.03),
      new THREE.Vector3(DOOR_X + 0.38, signY, DOOR_Z + 0.03), 0.04, IRON);
    this.signPivot.position.set(DOOR_X + 0.03, signY, DOOR_Z + 0.04);
    this.root.add(this.signPivot);
    addRope(this.signPivot, new THREE.Vector3(-0.09, 0, 0), new THREE.Vector3(-0.11, -0.09, 0.02), 0.012);
    addRope(this.signPivot, new THREE.Vector3(0.14, 0, 0), new THREE.Vector3(0.11, -0.09, 0.02), 0.012);
    const board = box(this.signPivot, WOOD_PALE, 0, -0.18, 0.025, 0.38, 0.17, 0.032, 0, 0, -0.04);
    board.castShadow = true;
    box(this.signPivot, WOOD_DARK, 0, -0.18, 0.044, 0.4, 0.028, 0.012, 0, 0, -0.04);
    part(this.signPivot, new THREE.SphereGeometry(0.052, 7, 5), FLOUR_WHITE,
      -0.045, -0.176, 0.058, 0, 0, 0.12).scale.set(0.9, 1.15, 0.35);
    part(this.signPivot, new THREE.CylinderGeometry(0.02, 0.032, 0.035, 6), FLOUR_WHITE,
      -0.057, -0.124, 0.058, 0, 0, 0.3);
    part(this.signPivot, new THREE.ConeGeometry(0.027, 0.085, 6), GRAIN,
      0.075, -0.176, 0.058, 0, 0, -0.15);
    this.swayers.push({ node: this.signPivot, amplitude: 0.07, speed: 0.11, offset: 0.4 });

    // Lantern on an iron hook to the right of the door.
    addBeam(this.root, new THREE.Vector3(0.37, 0.75, 0.4), new THREE.Vector3(0.43, 0.75, 0.63), 0.035, IRON);
    addRope(this.root, new THREE.Vector3(0.42, 0.74, 0.62), new THREE.Vector3(0.42, 0.66, 0.62), 0.012, IRON);
    box(this.root, IRON, 0.42, 0.605, 0.62, 0.1, 0.025, 0.1);
    box(this.root, LANTERN_GLASS, 0.42, 0.56, 0.62, 0.075, 0.1, 0.075);
    box(this.root, IRON, 0.42, 0.505, 0.62, 0.11, 0.025, 0.11);
    const light = new THREE.PointLight(0xffb347, 0.5, 1.5, 2);
    light.position.set(0.42, 0.6, 0.7);
    this.root.add(light);
  }

  private addTowerWindow(angle: number, y: number, lit: boolean): void {
    const center = towerShift(y);
    const radius = towerRadiusAt(y) + 0.025;
    const holder = new THREE.Group();
    holder.position.set(center.x + Math.sin(angle) * radius, y, center.z + Math.cos(angle) * radius);
    holder.rotation.y = angle;
    this.root.add(holder);
    box(holder, lit ? GLOW_WINDOW : TUNNEL_DARK, 0, 0, 0, 0.13, 0.19, 0.05);
    for (const side of [-1, 1]) {
      box(holder, WOOD_DARK, side * 0.085, 0, 0.02, 0.038, 0.26, 0.07, 0, 0, side * 0.015);
    }
    box(holder, WOOD_DARK, 0, 0.113, 0.022, 0.2, 0.042, 0.075, 0, 0, 0.02);
    box(holder, WOOD_PALE, 0, -0.115, 0.028, 0.23, 0.045, 0.085, 0, 0, -0.02);
    box(holder, WOOD, 0, 0, 0.032, 0.025, 0.19, 0.025);
    box(holder, WOOD, 0, 0.02, 0.036, 0.13, 0.025, 0.025);
    if (!lit) {
      box(holder, DOOR_WOOD, 0.13, 0.01, 0.04, 0.09, 0.22, 0.035, 0, 0.5, 0.08);
    }
  }

  private addWindows(): void {
    this.addTowerWindow(-0.85, 1.03, true);
    this.addTowerWindow(1.35, 1.16, false);
    this.addTowerWindow(2.55, 1.66, true);
    this.addTowerWindow(-2.2, 1.78, false);
  }

  private addGallery(): void {
    const floorY = 1.45;
    // Back-left arc only: the right flank belongs to the exposed mill drive.
    const start = 2.45;
    const step = 0.3;
    const count = 6;
    const plankGeo = new RoundedBoxGeometry(0.32, 0.05, 0.27, 2, 0.016);
    const posts: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const angle = start + i * step;
      const center = towerShift(floorY);
      const radius = 0.83 - Math.max(0, i - 4) * 0.008;
      const x = center.x + Math.sin(angle) * radius;
      const z = center.z + Math.cos(angle) * radius;
      const plank = part(this.root, plankGeo, i % 2 === 0 ? WOOD : WOOD_PALE,
        x, floorY + (i % 2) * 0.012, z, 0.015 * ((i % 3) - 1), angle, 0.03 * ((i % 2) * 2 - 1));
      plank.castShadow = true;
      plank.receiveShadow = true;
      if (i % 3 === 0) {
        const outerRadius = radius + 0.14;
        const p = new THREE.Vector3(
          center.x + Math.sin(angle) * outerRadius, floorY + 0.02,
          center.z + Math.cos(angle) * outerRadius
        );
        posts.push(p);
        // Diagonal timber knee braces under the walkway.
        const inner = new THREE.Vector3(
          center.x + Math.sin(angle) * 0.65, floorY - 0.35,
          center.z + Math.cos(angle) * 0.65
        );
        addBeam(this.root, inner, p, 0.055, WOOD_DARK);
      }
    }
    for (let i = 0; i < posts.length; i++) {
      const p = posts[i];
      addBeam(this.root, p, new THREE.Vector3(p.x, floorY + 0.33, p.z), 0.048, WOOD_DARK);
    }
    // Sagging handrail and rope along the outer edge, linking the posts.
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i];
      const b = posts[i + 1];
      addBeam(this.root, new THREE.Vector3(a.x, floorY + 0.32, a.z),
        new THREE.Vector3(b.x, floorY + 0.3, b.z), 0.045, WOOD);
      addRope(this.root, new THREE.Vector3(a.x, floorY + 0.2, a.z),
        new THREE.Vector3(b.x, floorY + 0.18, b.z), 0.016);
    }

    // Ragged pennant on the walkway's outer post; it flutters even when idle.
    const poleBase = posts[0];
    const pole = new THREE.Group();
    pole.position.set(poleBase.x, floorY + 0.33, poleBase.z);
    this.root.add(pole);
    box(pole, WOOD_DARK, 0, 0.41, 0, 0.04, 0.82, 0.04);
    part(pole, new THREE.SphereGeometry(0.04, 6, 5), IRON, 0, 0.83, 0);
    this.pennant.position.set(0.01, 0.72, 0);
    pole.add(this.pennant);
    for (let i = 0; i < 3; i++) {
      box(this.pennant, i === 1 ? SCARLET : PENNANT_RED,
        0.09 + i * 0.14, -i * 0.022, 0, 0.15, 0.125 - i * 0.028, 0.016, 0, 0, -0.08 * i);
    }
    this.swayers.push({ node: this.pennant, amplitude: 0.42, speed: 0.12, offset: 1.2 });
  }

  private addMillingYard(): void {
    // Ground-level hopper on the tower's right flank.
    const funnel = part(this.root, new THREE.LatheGeometry([
      new THREE.Vector2(0.07, 0.0), new THREE.Vector2(0.11, 0.12), new THREE.Vector2(0.25, 0.36),
      new THREE.Vector2(0.29, 0.43)
    ], 9), DOOR_WOOD, HOPPER_X, 0.5, HOPPER_Z);
    funnel.castShadow = true;
    const funnelMat = standardMaterial(0x8a5d37, 0.9, 0.02, true, true);
    funnel.material = funnelMat;
    part(this.root, new THREE.TorusGeometry(0.29, 0.027, 5, 10), WOOD_PALE,
      HOPPER_X, HOPPER_TOP_Y, HOPPER_Z, Math.PI / 2, 0.12, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + 0.5;
      addBeam(this.root,
        new THREE.Vector3(HOPPER_X + Math.sin(a) * 0.24, HOPPER_TOP_Y, HOPPER_Z + Math.cos(a) * 0.24),
        new THREE.Vector3(HOPPER_X + Math.sin(a) * 0.22, 0.57, HOPPER_Z + Math.cos(a) * 0.22),
        0.036, DOOR_WOOD);
    }
    // Bracket fixing the hopper to the stone drum and its short feed chute.
    addBeam(this.root, new THREE.Vector3(0.43, 0.67, 0.16), new THREE.Vector3(0.23, 0.71, 0.02), 0.09, WOOD_DARK);
    addChute(this.root,
      new THREE.Vector3(HOPPER_X - 0.03, 0.57, HOPPER_Z - 0.02),
      new THREE.Vector3(0.35, 0.7, 0.04), 0.15, WOOD_DARK, WOOD);

    // High spout clears the hopper rim, the miller's cap and the sack station.
    const spoutStart = new THREE.Vector3(0.34, 1.16, 0.34);
    addChute(this.root, spoutStart, SPOUT_END, 0.17, WOOD_DARK, WOOD_PALE);
    const housing = box(this.root, WOOD_DARK, 0.39, 1.135, 0.36, 0.26, 0.22, 0.28, 0.14, 0.38, 0.04);
    housing.castShadow = true;
    box(this.root, IRON, spoutStart.x + 0.06, spoutStart.y + 0.045, spoutStart.z + 0.01,
      0.3, 0.055, 0.24, 0.16, 0.42, 0);
    // Sturdy corbel beams anchor the spout housing to the tower wall.
    addBeam(this.root, new THREE.Vector3(0.12, 1.08, 0.35), new THREE.Vector3(0.34, 1.1, 0.35), 0.095, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(0.19, 0.83, 0.35), new THREE.Vector3(0.33, 1.05, 0.35), 0.065, WOOD);
    box(this.root, FLOUR_WHITE, SPOUT_END.x + 0.01, SPOUT_END.y - 0.02, SPOUT_END.z,
      0.11, 0.025, 0.09, 0.2, 0, 0);
    // Worn flour at the lip, on the deck and around the filling sack.
    for (const [x, z, r] of [[1.02, 0.83, 0.12], [0.88, 0.78, 0.08], [1.16, 0.56, 0.07], [0.72, 0.58, 0.06]]) {
      part(this.root, new THREE.CylinderGeometry(r, r * 0.9, 0.012, 9), FLOUR_WHITE,
        x, DECK_Y + 0.035, z).scale.set(1, 0.35, 0.72);
    }
    this.fillingSack.scale.setScalar(0.86);
    this.fillingSack.position.set(FILL_SACK_X, DECK_Y + 0.02, FILL_SACK_Z);
    this.fillingSack.rotation.y = 0.3;
    this.root.add(this.fillingSack);
    // Small hopper-side stand under the filling sack.
    box(this.root, WOOD_PALE, FILL_SACK_X, DECK_Y + 0.03, FILL_SACK_Z, 0.26, 0.05, 0.24, 0, 0.14, 0.02);

    // Grain intake: an open tray with sheaves tracking the input buffer.
    this.inputPile.root.position.set(GRAIN_BIN_X, DECK_Y + 0.085, GRAIN_BIN_Z);
    this.inputPile.root.rotation.y = 0.35;
    this.inputPile.root.scale.setScalar(0.82);
    this.root.add(this.inputPile.root);
    const tray = box(this.root, WOOD_DARK, GRAIN_BIN_X, DECK_Y + 0.055, GRAIN_BIN_Z,
      0.48, 0.065, 0.4, 0, 0.35, 0.015);
    tray.castShadow = true;
    const trayFront = box(
      this.root, WOOD_PALE,
      GRAIN_BIN_X + Math.sin(0.35) * 0.19, DECK_Y + 0.1, GRAIN_BIN_Z + Math.cos(0.35) * 0.19,
      0.46, 0.07, 0.045, 0, 0.35, 0.02
    );
    trayFront.castShadow = true;

    // Finished flour sacks on a low pallet beside the door, at the front-left corner.
    this.outputRoot.position.set(OUTPUT_X, DECK_Y + 0.065, OUTPUT_Z);
    this.outputRoot.rotation.y = 0.14;
    this.root.add(this.outputRoot);
    const pallet = box(this.outputRoot, WOOD_DARK, 0, 0, 0, 0.5, 0.055, 0.4);
    pallet.castShadow = true;
    box(this.outputRoot, WOOD_PALE, 0, 0.03, 0.155, 0.48, 0.04, 0.05);
    this.outputPile.root.position.y = 0.04;
    this.outputRoot.add(this.outputPile.root);

    // A lidded barrel and a crate of empty sacks finish the yard.
    const barrel = makeBarrel(false, WOOD, IRON);
    barrel.scale.setScalar(0.58);
    barrel.position.set(-1.15, DECK_Y, 0.54);
    barrel.rotation.y = 0.3;
    this.root.add(barrel);
    const crate = makeOpenCrate(WOOD_PALE, WOOD_DARK);
    crate.scale.setScalar(0.54);
    crate.position.set(-1.08, DECK_Y, 1.08);
    crate.rotation.y = -0.2;
    this.root.add(crate);
    part(this.root, new THREE.SphereGeometry(0.075, 7, 5), SACK, -1.08, DECK_Y + 0.2, 1.08)
      .scale.set(1.1, 0.7, 0.85);
  }

  private addSails(): void {
    this.rotor.position.set(HUB_X, HUB_Y, HUB_Z);
    this.rotor.rotation.z = this.sailAngle;
    this.root.add(this.rotor);
    // Fixed wooden bearing housing on a short neck bolted into the tower face.
    box(this.root, WOOD_DARK, HUB_X, HUB_Y, HUB_Z - 0.46, 0.32, 0.34, 0.2, 0.02, 0.03, -0.02);
    const bearing = box(this.root, WOOD_DARK, HUB_X - 0.02, HUB_Y, HUB_Z - 0.3,
      0.36, 0.38, 0.26, 0.02, 0.04, -0.03);
    bearing.castShadow = true;
    const collar = part(this.root, new THREE.CylinderGeometry(0.2, 0.22, 0.11, 10), IRON,
      HUB_X, HUB_Y, HUB_Z - 0.17, Math.PI / 2, 0.04, 0);
    collar.castShadow = true;
    for (const side of [-1, 1]) {
      const footX = HUB_X + side * 0.21;
      const footZ = towerFrontZ(footX, HUB_Y - 0.52) - 0.02;
      addBeam(this.root,
        new THREE.Vector3(HUB_X + side * 0.13, HUB_Y - 0.16, HUB_Z - 0.24),
        new THREE.Vector3(footX, HUB_Y - 0.52, footZ), 0.06, WOOD_DARK);
    }
  }

  private addDust(): void {
    const start = SPOUT_END.clone().add(new THREE.Vector3(0, -0.01, 0));
    const end = new THREE.Vector3(FILL_SACK_X, DECK_Y + 0.22, FILL_SACK_Z);
    const streamGeo = new THREE.CylinderGeometry(0.014, 0.02, 1, 6);
    this.stream = new THREE.Mesh(streamGeo, FLOUR_STREAM_MAT);
    const direction = end.clone().sub(start);
    this.stream.position.copy(start).addScaledVector(direction, 0.5);
    this.stream.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    this.stream.scale.set(1, direction.length(), 1);
    this.stream.visible = false;
    this.root.add(this.stream);

    for (let i = 0; i < 7; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xfffbf0, transparent: true, opacity: 0.65, depthWrite: false
      });
      const puff = new THREE.Mesh(FLOUR_PUFF_GEO, material);
      puff.visible = false;
      this.root.add(puff);
      this.puffs.push(puff);
      this.puffMaterials.push(material);
    }
    for (let i = 0; i < 7; i++) {
      const grain = new THREE.Mesh(GRAIN_FALL_GEO, GRAIN_FALL);
      grain.visible = false;
      this.root.add(grain);
      this.grainFall.push(grain);
    }
  }

  private addMiller(): void {
    const rig = this.miller;
    rig.root.scale.setScalar(MILLER_SCALE);
    rig.root.visible = false;
    rig.root.position.set(DOOR_INSIDE.x, PIRATE_Y, DOOR_INSIDE.z);
    this.root.add(rig.root);
  }

  public sync(building: Building): void {
    const inputFill = building.getInputFill();
    const outputFill = building.getOutputFill();
    const inputCount = Math.min(INPUT_MAX, Math.max(0, Math.round(inputFill * INPUT_MAX)));
    const outputCount = Math.min(OUTPUT_MAX, Math.max(0, Math.round(outputFill * OUTPUT_MAX)));
    this.inputPile.setCount(inputCount);
    this.outputPile.setCount(outputCount);
    this.grainMound.visible = inputCount > 0;
    this.grainMound.scale.set(0.82 + inputFill * 0.18, 0.18 + inputFill * 0.3, 0.82 + inputFill * 0.18);
  }

  public animate(timeTicks: number, working: boolean): void {
    const dtTicks = this.lastTime === null ? 0 : Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    const dt = dtTicks * 0.1;
    this.effectPhase += dt;

    // The wind never stops: idle sails turn lazily, working sails speed up.
    const targetSpeed = working ? SAIL_WORK_SPEED : SAIL_IDLE_SPEED;
    this.sailSpeed = stepToward(this.sailSpeed, targetSpeed, dt * 0.55);
    this.sailAngle = (this.sailAngle + this.sailSpeed * dt) % TAU;
    this.rotor.rotation.z = this.sailAngle;
    this.mechanism.animate(this.sailAngle);

    // Creaky weathervane: it holds a bearing, then slips to the next with a wobble.
    const vaneTime = timeTicks * 0.0155;
    const step = Math.floor(vaneTime);
    const fraction = vaneTime - step;
    const creak = smooth01((fraction - 0.7) / 0.3);
    const bearingA = Math.sin(step * 1.73) * 0.95;
    const bearingB = Math.sin((step + 1) * 1.73) * 0.95;
    this.vane.rotation.y = lerp(bearingA, bearingB, creak) + Math.sin(timeTicks * 0.54) * 0.03;
    this.vane.rotation.z = Math.sin(timeTicks * 0.37) * 0.025;

    for (const swayer of this.swayers) {
      if (swayer.node === this.signPivot) {
        swayer.node.rotation.x = Math.sin(timeTicks * swayer.speed + swayer.offset) * swayer.amplitude;
      } else if (swayer.node === this.pennant) {
        swayer.node.rotation.y = Math.sin(timeTicks * swayer.speed + swayer.offset) * swayer.amplitude;
        swayer.node.rotation.z = Math.sin(timeTicks * swayer.speed * 0.7 + swayer.offset) * 0.16;
      }
    }

    this.updateMiller(dt, working);
    this.updateEffects();
  }

  private resetPose(carrying: boolean): void {
    const rig = this.miller;
    const L = WINDMILL_MILLER_LAYOUT;
    rig.torso.position.set(0, L.hipY, 0);
    rig.torso.rotation.set(0, 0, 0);
    rig.head.rotation.set(0, 0, 0);
    rig.armLeftUpper.rotation.set(0, 0, 0.13);
    rig.armLeftFore.rotation.set(0, 0, 0);
    rig.armRightUpper.rotation.set(0, 0, -0.13);
    rig.armRightFore.rotation.set(0, 0, 0);
    rig.legLeft.rotation.set(0, 0, 0);
    rig.legRight.rotation.set(0, 0, 0);
    rig.sack.visible = carrying;
    rig.sack.position.set(0.03, L.sackY, 0.18);
    rig.sack.rotation.set(-0.08, 0, 0.05);
  }

  private setState(state: MillerState): void {
    this.millerState = state;
    this.stateElapsed = 0;
  }

  private finishShift(working: boolean): boolean {
    if (working) return false;
    this.miller.sack.visible = false;
    this.setState(MillerState.ReturningHome);
    return true;
  }

  private moveTo(targetX: number, targetZ: number, speed: number, dt: number): boolean {
    const rig = this.miller;
    let dx = targetX - rig.root.position.x;
    let dz = targetZ - rig.root.position.z;
    let distance = Math.hypot(dx, dz);
    if (distance < 0.002) return true;
    rig.root.rotation.y = approachAngle(rig.root.rotation.y, Math.atan2(dx, dz), TURN_SPEED * dt);
    const step = speed * dt;
    if (distance <= step) {
      rig.root.position.x = targetX;
      rig.root.position.z = targetZ;
      return true;
    }
    dx /= distance;
    dz /= distance;
    rig.root.position.x += dx * step;
    rig.root.position.z += dz * step;
    return false;
  }

  private face(x: number, z: number, dt: number): void {
    const rig = this.miller;
    const dx = x - rig.root.position.x;
    const dz = z - rig.root.position.z;
    if (Math.abs(dx) + Math.abs(dz) < 0.001) return;
    rig.root.rotation.y = approachAngle(rig.root.rotation.y, Math.atan2(dx, dz), TURN_SPEED * dt);
  }

  private poseWalk(dt: number, carrying: boolean): void {
    this.resetPose(carrying);
    this.walkPhase += dt * 9.5;
    const s = Math.sin(this.walkPhase);
    const rig = this.miller;
    rig.legLeft.rotation.x = s * 0.58;
    rig.legRight.rotation.x = -s * 0.58;
    rig.torso.position.y += Math.abs(s) * 0.014;
    rig.torso.rotation.z = s * 0.075;
    rig.torso.rotation.x = carrying ? 0.08 : 0.03;
    rig.head.rotation.z = -s * 0.035;
    if (carrying) {
      rig.armLeftUpper.rotation.set(-0.98 - s * 0.03, 0, 0.1);
      rig.armLeftFore.rotation.x = -0.48;
      rig.armRightUpper.rotation.set(-0.98 + s * 0.03, 0, -0.1);
      rig.armRightFore.rotation.x = -0.48;
      rig.sack.position.y = WINDMILL_MILLER_LAYOUT.sackY + 0.004 * Math.abs(s);
    } else {
      rig.armLeftUpper.rotation.x = -s * 0.48;
      rig.armLeftFore.rotation.x = -0.2;
      rig.armRightUpper.rotation.x = s * 0.48;
      rig.armRightFore.rotation.x = -0.2;
    }
  }

  private posePicking(): void {
    const t = clamp01(this.stateElapsed / PICK_TIME);
    const reach = Math.sin(clamp01(t / 0.55) * Math.PI);
    const hold = smooth01((t - 0.48) / 0.28);
    const rig = this.miller;
    this.resetPose(t >= 0.52);
    rig.torso.rotation.x = 0.5 * reach;
    rig.torso.position.y -= 0.018 * reach;
    rig.head.rotation.x = 0.22 * reach - 0.08 * hold;
    rig.armLeftUpper.rotation.set(lerp(-0.7 * reach, -0.98, hold), 0, 0.12);
    rig.armLeftFore.rotation.x = lerp(-0.28 * reach, -0.48, hold);
    rig.armRightUpper.rotation.set(lerp(-0.7 * reach, -0.98, hold), 0, -0.12);
    rig.armRightFore.rotation.x = lerp(-0.28 * reach, -0.48, hold);
    rig.legLeft.rotation.x = -0.1 * reach;
    rig.legRight.rotation.x = 0.14 * reach;
  }

  private poseTipping(): void {
    const t = clamp01(this.stateElapsed / TIP_TIME);
    const lift = smooth01(t / 0.3);
    const tilt = smooth01((t - 0.22) / 0.3);
    const settle = smooth01((t - 0.7) / 0.3);
    const rig = this.miller;
    this.resetPose(t < 0.66);
    rig.torso.rotation.x = 0.12 + 0.2 * lift * (1 - settle * 0.6);
    rig.torso.position.y += 0.012 * lift * (1 - settle);
    rig.head.rotation.x = -0.18 * lift * (1 - settle);
    rig.armLeftUpper.rotation.set(-1.05 - lift * 0.85 + settle * 0.55, 0, 0.1);
    rig.armRightUpper.rotation.set(-1.05 - lift * 0.85 + settle * 0.55, 0, -0.1);
    rig.armLeftFore.rotation.x = -0.35 - lift * 0.18;
    rig.armRightFore.rotation.x = -0.35 - lift * 0.18;
    rig.legLeft.rotation.x = -0.12;
    rig.legRight.rotation.x = 0.16;
    const sack = rig.sack;
    sack.position.set(0.02, WINDMILL_MILLER_LAYOUT.sackY + lift * 0.2, 0.19);
    sack.rotation.set(-0.08, 0, 0.05 + tilt * 1.2);
  }

  private poseFilling(): void {
    const rig = this.miller;
    this.resetPose(false);
    const t = this.stateElapsed;
    const knead = Math.sin(t * 9.2);
    const pat = Math.sin(t * 9.2 + 1.4);
    rig.torso.rotation.x = 0.17 + 0.04 * Math.sin(t * 4.6);
    rig.torso.position.y -= 0.01;
    rig.head.rotation.x = 0.2;
    rig.head.rotation.z = 0.08 * knead;
    rig.armLeftUpper.rotation.set(-1.0 - 0.12 * knead, 0, 0.14);
    rig.armLeftFore.rotation.x = -0.6 + 0.16 * knead;
    rig.armRightUpper.rotation.set(-0.96 + 0.12 * pat, 0, -0.14);
    rig.armRightFore.rotation.x = -0.58 + 0.16 * pat;
    rig.legLeft.rotation.x = -0.12;
    rig.legRight.rotation.x = 0.16;
  }

  private updateMiller(dt: number, working: boolean): void {
    const rig = this.miller;
    const root = rig.root;
    const state = this.millerState;
    this.flourActive = false;
    this.grainPour = false;

    const wantsDoor = state === MillerState.Opening || state === MillerState.Exiting ||
      state === MillerState.WalkingToGrain || state === MillerState.Picking ||
      state === MillerState.WalkingToHopper || state === MillerState.Tipping ||
      state === MillerState.WalkingToSpout || state === MillerState.Filling ||
      state === MillerState.ReturningHome || state === MillerState.Entering;
    this.doorOpen = stepToward(this.doorOpen, wantsDoor ? 1 : 0, dt * DOOR_SPEED);
    this.doorLeaf.rotation.y = -this.doorOpen * 1.62 - Math.sin(this.doorOpen * Math.PI) * 0.045;
    this.stateElapsed += dt;

    switch (state) {
      case MillerState.Inside: {
        root.visible = false;
        if (working) {
          this.setState(MillerState.Opening);
        }
        break;
      }
      case MillerState.Opening: {
        root.visible = false;
        if (this.doorOpen >= 0.995) {
          if (!working) {
            this.setState(MillerState.Closing);
          } else {
            root.visible = true;
            root.position.set(DOOR_X, PIRATE_Y, DOOR_Z - 0.05);
            root.rotation.y = 0;
            this.walkPhase = 0;
            this.setState(MillerState.Exiting);
          }
        }
        break;
      }
      case MillerState.Exiting: {
        root.visible = true;
        if (this.finishShift(working)) break;
        if (this.moveTo(DOOR_OUTSIDE.x, DOOR_OUTSIDE.z, WALK_SPEED, dt)) {
          this.walkPhase = 0;
          this.setState(MillerState.WalkingToGrain);
        } else {
          this.poseWalk(dt, false);
        }
        break;
      }
      case MillerState.WalkingToGrain: {
        if (this.finishShift(working)) break;
        if (this.moveTo(GRAIN_STAND.x, GRAIN_STAND.z, WALK_SPEED, dt)) {
          this.face(GRAIN_BIN.x, GRAIN_BIN.z, dt);
          this.setState(MillerState.Picking);
        } else {
          this.poseWalk(dt, false);
        }
        break;
      }
      case MillerState.Picking: {
        this.resetPose(false);
        this.face(GRAIN_BIN.x, GRAIN_BIN.z, dt);
        this.posePicking();
        if (this.finishShift(working)) break;
        if (this.stateElapsed >= PICK_TIME) {
          this.walkPhase = 0;
          this.setState(MillerState.WalkingToHopper);
        }
        break;
      }
      case MillerState.WalkingToHopper: {
        if (this.finishShift(working)) break;
        if (this.moveTo(HOPPER_STAND.x, HOPPER_STAND.z, WALK_SPEED, dt)) {
          this.setState(MillerState.Tipping);
        } else {
          this.poseWalk(dt, true);
        }
        break;
      }
      case MillerState.Tipping: {
        this.resetPose(true);
        this.face(HOPPER_X, HOPPER_Z, dt);
        this.poseTipping();
        const t = this.stateElapsed / TIP_TIME;
        this.grainPour = t > 0.28 && t < 0.62;
        if (this.finishShift(working)) break;
        if (this.stateElapsed >= TIP_TIME) {
          this.walkPhase = 0;
          this.setState(MillerState.WalkingToSpout);
        }
        break;
      }
      case MillerState.WalkingToSpout: {
        if (this.finishShift(working)) break;
        if (this.moveTo(SPOUT_STAND.x, SPOUT_STAND.z, WALK_SPEED, dt)) {
          this.setState(MillerState.Filling);
        } else {
          this.poseWalk(dt, false);
        }
        break;
      }
      case MillerState.Filling: {
        this.resetPose(false);
        this.face(FILL_SACK_X, FILL_SACK_Z, dt);
        this.poseFilling();
        this.flourActive = true;
        if (this.finishShift(working)) break;
        if (this.stateElapsed >= FILL_TIME) {
          this.walkPhase = 0;
          this.setState(MillerState.WalkingToGrain);
        }
        break;
      }
      case MillerState.ReturningHome: {
        root.visible = true;
        rig.sack.visible = false;
        if (this.moveTo(DOOR_OUTSIDE.x, DOOR_OUTSIDE.z, WALK_SPEED * 1.05, dt)) {
          if (working) {
            this.setState(MillerState.WalkingToGrain);
          } else {
            this.walkPhase = 0;
            this.setState(MillerState.Entering);
          }
        } else {
          this.poseWalk(dt, false);
        }
        break;
      }
      case MillerState.Entering: {
        root.visible = true;
        rig.sack.visible = false;
        if (this.moveTo(DOOR_INSIDE.x, DOOR_INSIDE.z, WALK_SPEED * 0.85, dt)) {
          root.visible = false;
          this.setState(MillerState.Closing);
        } else {
          this.poseWalk(dt, false);
        }
        break;
      }
      case MillerState.Closing: {
        root.visible = false;
        if (this.doorOpen <= 0.005) {
          this.setState(MillerState.Inside);
        }
        break;
      }
    }
  }

  private updateEffects(): void {
    this.stream.visible = this.flourActive;
    for (let i = 0; i < this.puffs.length; i++) {
      const puff = this.puffs[i];
      if (!this.flourActive) {
        puff.visible = false;
        continue;
      }
      const t = (this.effectPhase * 1.4 + i / this.puffs.length) % 1;
      puff.visible = t < 0.82;
      const side = i % 2 === 0 ? 1 : -1;
      puff.position.set(
        FILL_SACK_X + Math.sin(i * 2.3 + t * 2.6) * 0.08 + t * 0.1,
        DECK_Y + 0.24 + t * 0.3,
        FILL_SACK_Z + side * 0.045 + t * 0.15
      );
      const scale = 0.55 + t * 1.35;
      puff.scale.setScalar(scale);
      this.puffMaterials[i].opacity = 0.68 * (1 - t);
    }

    for (let i = 0; i < this.grainFall.length; i++) {
      const grain = this.grainFall[i];
      if (!this.grainPour) {
        grain.visible = false;
        continue;
      }
      const t = (this.effectPhase * 2.3 + i / this.grainFall.length) % 1;
      grain.visible = true;
      grain.position.set(
        HOPPER_X + Math.sin(i * 1.9 + t * 4) * 0.08,
        1.2 - t * 0.28,
        HOPPER_Z + Math.cos(i * 2.7 + t * 3) * 0.07
      );
      grain.scale.setScalar(1.15 - t * 0.45);
    }
  }
}

function createWindmillModel(): WindmillModel {
  return new WindmillModel();
}

export { createWindmillModel };
