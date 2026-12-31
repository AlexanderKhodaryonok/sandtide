import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  COPPER, COPPER_DARK, GOLD, GOLD_DARK, IRON, IRON_LIGHT, LEATHER, ROPE, SLATE, SLATE_DARK,
  SLATE_LIGHT, STONE, STONE_DARK, UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE, WINDOW_LIT,
  addBeam, addChain, addCrookedDeck, addCurvedTube, disableShadows, enableShadows,
  makeGableRoof, part, standardMaterial
} from "./BuildingParts";
import { CoalPile, DoubloonPile, GoldNuggetPile } from "./ResourceProps";

const TAU = Math.PI * 2;
const FLOOR_Y = 0.10;
const INPUT_MAX = getBuildingDef(BuildingType.Mint).inputBufferMax;
const OUTPUT_MAX = getBuildingDef(BuildingType.Mint).outputBufferMax;

// Low stone workshop on the rear-left of the footprint.
const BODY_CX = -0.57;
const BODY_CZ = -0.61;
const BODY_W = 1.46;
const BODY_D = 1.34;
const BODY_BOTTOM = 0.26;
const BODY_H = 0.76;
const BODY_TOP = BODY_BOTTOM + BODY_H;
const BODY_FRONT_Z = 0.06;
const DOOR_X = -0.04;
const WINDOW_X = -0.86;
const ROOF_BASE = BODY_TOP + 0.04;
const ROOF_RISE = 0.30;

// Furnace, bellows and crooked chimney on the workshop's right flank.
const FURN_X = 0.30;
const FURN_Z = -0.42;
const FURN_BOTTOM = 0.12;
const FURN_H = 0.58;
const FURN_TOP = FURN_BOTTOM + FURN_H + 0.035;
const FURN_MOUTH_X = FURN_X + 0.215;
const BELLOWS_HINGE_X = 0.20;
const BELLOWS_HINGE_Y = 0.86;
const BELLOWS_Z = -0.48;
const BELLOWS_DRIVE_X = 0.20;
const CHIMNEY_X = 0.08;
const CHIMNEY_Z = -0.72;
const CHIMNEY_TOP_Y = 1.74;

// Press and drive shaft geometry. The camshaft makes exactly one turn per stamp.
const PRESS_X = 0.58;
const PRESS_Z = 0.48;
const ANVIL_TOP = 0.44;
const COIN_Y = 0.474;
const POST_TOP = 1.52;
const LEVER_Y = 1.62;
const LEVER_Z = 0.18;
const TAIL_Z = -0.33;
const FRONT_Z = 0.30;
const TAIL_DIST = LEVER_Z - TAIL_Z;
const FOLLOWER_R = 0.03;
const PINION_X = 0.72;
const PINION_PITCH = 0.10;
const PINION_TEETH = 10;
const GEAR_PITCH = 0.23;
const GEAR_TEETH = 23;
const GEAR_RATIO = GEAR_TEETH / PINION_TEETH;
const CAM_X = PRESS_X;
const CAM_R0 = 0.055;
const CAM_LIFT = 0.085;
const GEAR_X = 0.72;
const MAIN_Y = 0.85;
const MAIN_Z = 0.06;
const SECOND_Y = 1.10;
const SECOND_Z = -0.15;
const FOLLOWER_LEN = LEVER_Y - (SECOND_Y + CAM_R0) - FOLLOWER_R;
const FLYWHEEL_X = 1.16;
const FLYWHEEL_R = 0.37;
const CRANK_X = 0.51;
const CRANK_R = 0.045;
const RAM_REST_Y = 0.64;
const STAMP_TICKS = 18;
const CAM_RATE = TAU / STAMP_TICKS;
const WHEEL_RATE = CAM_RATE * GEAR_RATIO;

const FEED_STAR_X = 0.365;
const FEED_STAR_Y = 0.51;
const FEED_STAR_Z = 0.66;
const CHEST_X = 1.12;
const CHEST_Z = 0.91;
const SIGN_X = -0.47;
const SIGN_Y = 0.99;
const SIGN_Z = 0.27;

// Local palette. Shared BuildingParts materials stay immutable.
function glowMetal(color: number, emissive: number, intensity: number): THREE.MeshStandardMaterial {
  const material = standardMaterial(color, 0.36, 0.6, false, true);
  material.emissive.setHex(emissive);
  material.emissiveIntensity = intensity;
  return material;
}

const BRASS = glowMetal(0xdda63c, 0xdda63c, 0.22);
const BRASS_DARK = glowMetal(0xa66a25, 0xa66a25, 0.16);
const SOOT = standardMaterial(0x2c2825, 0.96, 0.02, false, true);
const STONE_PALE = standardMaterial(0xb9ab91, 0.93, 0.02, false, true);
const STONE_WARM = standardMaterial(0x8d7c64, 0.94, 0.02, false, true);
const ROOF_SLATE = standardMaterial(0x4c5564, 0.92, 0.04, false, true);
const COPPER_SHEET = standardMaterial(0xc26a2a, 0.5, 0.48, true, true);
const CHEST_WOOD = standardMaterial(0x6d3f20, 0.86, 0.03, false, true);
const CHEST_WOOD_PALE = standardMaterial(0x9a6333, 0.84, 0.03, false, true);
const FIRE_GLOW_BASE = new THREE.MeshStandardMaterial({
  color: 0xff9a2e, emissive: 0xff5a00, emissiveIntensity: 1.35, roughness: 0.6, flatShading: true
});
const FIRE_TONGUE_BASE = new THREE.MeshStandardMaterial({
  color: 0xffc247, emissive: 0xff6b00, emissiveIntensity: 1.5, roughness: 0.55, flatShading: true
});
const SPARK = new THREE.MeshBasicMaterial({ color: 0xffd36a, toneMapped: false });

// Reusable geometry.
const STONE_BLOCK_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.035);
const COIN_GEO = new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12);
const SPARK_GEO = new THREE.OctahedronGeometry(0.021, 0);
const SMOKE_GEO = new THREE.SphereGeometry(0.085, 7, 5);
const STEAM_GEO = new THREE.SphereGeometry(0.055, 7, 5);
const FLAME_GEO = new THREE.ConeGeometry(0.06, 0.2, 5).translate(0, 0.1, 0);
const BELLOWS_LEATHER = standardMaterial(0x8a4f2a, 0.92, 0.02, false, true);
const BELLOWS_LEATHER_DARK = standardMaterial(0x66371c, 0.94, 0.02, false, true);

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function smoothStep01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function createGearGeometry(
  pitchRadius: number, teeth: number, toothDepth: number, thickness: number
): THREE.ExtrudeGeometry {
  const root = pitchRadius - toothDepth * 0.55;
  const tip = pitchRadius + toothDepth * 0.55;
  const step = TAU / teeth;
  const shape = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const points: readonly (readonly [number, number])[] = [
      [0, root], [0.22, tip], [0.46, tip], [0.68, root], [0.9, root]
    ];
    for (let p = 0; p < points.length; p++) {
      const angle = a + points[p][0] * step;
      const radius = points[p][1];
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (i === 0 && p === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: false, curveSegments: 1
  });
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-thickness * 0.5, 0, 0);
  return geometry;
}

function createCamGeometry(
  baseRadius: number, lift: number, thickness: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 32;
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * TAU;
    const bump = Math.pow((Math.cos(angle) + 1) * 0.5, 2);
    const radius = baseRadius + lift * bump;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: false, curveSegments: 1
  });
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-thickness * 0.5, 0, 0);
  return geometry;
}

interface Point3 {
  x: number;
  y: number;
  z: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const CHIMNEY_TOP: Point3 = { x: 0.12, y: CHIMNEY_TOP_Y, z: CHIMNEY_Z - 0.01 };
const VENT_TOP: Point3 = { x: 0.46, y: 0.87, z: -0.27 };
const COIN_START: Point3 = { x: 0.66, y: 0.48, z: 0.5 };
const COIN_CONTROL: Point3 = { x: 0.85, y: 0.53, z: 0.62 };
const COIN_END: Point3 = { x: 1.11, y: 0.36, z: 0.88 };
const BLANK_START: Point3 = { x: 0.33, y: 0.525, z: 0.65 };
const BLANK_CONTROL: Point3 = { x: 0.45, y: 0.54, z: 0.57 };
const BLANK_END: Point3 = { x: PRESS_X, y: 0.495, z: PRESS_Z };

/**
 * Mint: a squat crooked stone workshop, a giant lever press and a chain of
 * clockwork mechanisms. The flywheel drives a pinion and a large gear; the same
 * shaft turns the cam that works the lever, the stamp, an eccentric bellows
 * pump and a ratcheted blank feeder. Spark bursts, fresh piastres sliding to
 * the chest, furnace glow, steam and chimney smoke keep the yard alive.
 */
class MintModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly fireGlowMaterial = FIRE_GLOW_BASE.clone();
  private readonly fireTongueMaterial = FIRE_TONGUE_BASE.clone();

  private readonly wheel = new THREE.Group();
  private readonly pinion = new THREE.Group();
  private readonly gear = new THREE.Group();
  private readonly cam = new THREE.Group();
  private readonly lever = new THREE.Group();
  private readonly ram = new THREE.Group();
  private readonly feedStar = new THREE.Group();
  private readonly bellowsTop = new THREE.Group();
  private readonly sign = new THREE.Group();
  private readonly bellowsCore: THREE.Mesh;
  private readonly ramRod: THREE.Mesh;
  private readonly bellowsRod: THREE.Mesh;
  private readonly freshCoin: THREE.Mesh;
  private readonly feedingBlank: THREE.Mesh;
  private readonly coins = new DoubloonPile(OUTPUT_MAX);
  private readonly goldPile = new GoldNuggetPile(3);
  private readonly coalPile = new CoalPile(3);
  private readonly sparks: THREE.Mesh[] = [];
  private readonly smokePuffs: THREE.Mesh[] = [];
  private readonly smokeMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly steamPuffs: THREE.Mesh[] = [];
  private readonly steamMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly flames: THREE.Mesh[] = [];
  private readonly tmpDir = new THREE.Vector3();

  private phase = STAMP_TICKS * 0.5;
  private idlePhase = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.addDeck();
    this.addYardPaving();
    this.addWorkshop();
    this.addFurnaceAndChimney();
    this.addPressFrame();
    this.addDriveTrain();
    this.bellowsCore = this.addBellows();
    this.addFeeder();
    this.addChuteAndChests();
    this.addCartAndCoalBin();
    this.addSignAndLantern();

    this.ramRod = new THREE.Mesh(UNIT_BOX_GEO, IRON_LIGHT);
    this.root.add(this.ramRod);
    this.bellowsRod = new THREE.Mesh(UNIT_BOX_GEO, BRASS_DARK);
    this.root.add(this.bellowsRod);

    this.freshCoin = part(this.root, COIN_GEO, GOLD, 0, -5, 0);
    this.freshCoin.visible = false;
    this.feedingBlank = part(this.root, COIN_GEO, GOLD, 0, -5, 0);
    this.feedingBlank.visible = false;

    this.addEffects();
    this.addFurnaceFlames();

    enableShadows(this.root);
    for (const animated of [
      this.wheel, this.pinion, this.gear, this.cam, this.lever, this.ram, this.feedStar,
      this.bellowsTop, this.bellowsCore, this.sign
    ]) {
      disableShadows(animated);
    }
    disableShadows(this.ramRod);
    disableShadows(this.bellowsRod);
    disableShadows(this.freshCoin);
    disableShadows(this.feedingBlank);
    disableShadows(this.coins.root);
    disableShadows(this.goldPile.root);
    disableShadows(this.coalPile.root);
    for (const flame of this.flames) disableShadows(flame);
  }

  public sync(building: Building): void {
    const input = clamp01(building.getInputFill());
    const goldCount = input > 0 ? Math.max(1, Math.ceil(input * 3 - 1e-6)) : 0;
    this.goldPile.setCount(goldCount);
    this.coalPile.setCount(goldCount);
    const output = Math.round(clamp01(building.getOutputFill()) * OUTPUT_MAX);
    this.coins.setCount(output);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, Math.min(4, timeTicks - this.lastTime));
    this.lastTime = timeTicks;
    this.idlePhase = (this.idlePhase + elapsed) % 100000;
    if (working) this.phase += elapsed;

    const u = mod(this.phase / STAMP_TICKS, 1);
    const camAngle = mod(this.phase * CAM_RATE, TAU);
    const wheelAngle = mod(this.phase * WHEEL_RATE, TAU);
    const secondAngle = -camAngle;
    this.wheel.rotation.x = wheelAngle;
    this.pinion.rotation.x = wheelAngle;
    this.gear.rotation.x = secondAngle;
    this.cam.rotation.x = secondAngle;

    // Cam -> lever -> vertical stamp.
    const lift = CAM_LIFT * Math.pow((Math.cos(camAngle) + 1) * 0.5, 2);
    const leverAngle = lift / TAIL_DIST;
    this.lever.rotation.x = leverAngle;
    const ramY = RAM_REST_Y - FRONT_Z * Math.sin(leverAngle);
    this.ram.position.y = ramY;
    const leverAttachY = LEVER_Y - FRONT_Z * Math.sin(leverAngle);
    const leverAttachZ = LEVER_Z + FRONT_Z * Math.cos(leverAngle);
    this.aimRod(
      this.ramRod, PRESS_X, ramY + 0.08, PRESS_Z, PRESS_X, leverAttachY, leverAttachZ, 0.034
    );

    // Eccentric on the camshaft pumps the furnace bellows.
    const pump = (Math.cos(camAngle) + 1) * 0.5;
    const boardAngle = 0.08 + 0.16 * pump;
    this.bellowsTop.rotation.z = boardAngle;
    this.bellowsCore.scale.y = 0.62 + 0.48 * pump;
    const pinY = SECOND_Y + CRANK_R * Math.cos(camAngle);
    const pinZ = SECOND_Z - CRANK_R * Math.sin(camAngle);
    const driveY = BELLOWS_HINGE_Y + Math.sin(boardAngle) * BELLOWS_DRIVE_X;
    const driveX = BELLOWS_HINGE_X + Math.cos(boardAngle) * BELLOWS_DRIVE_X;
    this.aimRod(this.bellowsRod, CRANK_X, pinY, pinZ, driveX, driveY, BELLOWS_Z, 0.026);

    // Ratcheted blank feeder advances one tooth per stamp.
    const feedStep = this.phase / STAMP_TICKS;
    const feedWhole = Math.floor(feedStep);
    const feedFrac = feedStep - feedWhole;
    const feedAdvance = feedWhole + smoothStep01(clamp01((feedFrac - 0.40) / 0.24));
    this.feedStar.rotation.z = -feedAdvance * (TAU / 6);

    // Loose blank slides from the hopper to the die while the stamp is lifted.
    if (working && u >= 0.43 && u <= 0.67) {
      const t = smoothStep01((u - 0.43) / 0.24);
      this.setBezier(this.feedingBlank, t, BLANK_START, BLANK_CONTROL, BLANK_END);
      this.feedingBlank.position.y += 0.02 * Math.sin(Math.PI * t);
      this.feedingBlank.scale.setScalar(1);
      this.feedingBlank.rotation.y = t * 1.2;
      this.feedingBlank.visible = true;
    } else {
      this.feedingBlank.visible = false;
    }

    // The freshly stamped piastre is pushed off the die and drops into the chest.
    if (working && u >= 0.015 && u < 0.33) {
      const t = clamp01((u - 0.015) / 0.30);
      this.setBezier(this.freshCoin, t, COIN_START, COIN_CONTROL, COIN_END);
      this.freshCoin.scale.setScalar(1 - t * 0.34);
      this.freshCoin.rotation.x = t * 3.8;
      this.freshCoin.rotation.y = t * 1.4 + 0.18 * Math.sin(u * 31);
      this.freshCoin.visible = true;
    } else {
      this.freshCoin.visible = false;
    }

    this.animateSparks(u, working);
    this.animateFurnace(u, working, camAngle);
    this.animateSign();
    this.animateSmoke(working);
    this.animateSteam(working);
  }

  private aimRod(
    mesh: THREE.Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    thickness: number
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const length = Math.max(0.001, Math.sqrt(dx * dx + dy * dy + dz * dz));
    mesh.position.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    this.tmpDir.set(dx / length, dy / length, dz / length);
    mesh.quaternion.setFromUnitVectors(UP, this.tmpDir);
    mesh.scale.set(thickness, length, thickness);
  }

  private setBezier(
    mesh: THREE.Mesh, t: number, p0: Point3, p1: Point3, p2: Point3
  ): void {
    const inv = 1 - t;
    const a = inv * inv;
    const b = 2 * inv * t;
    const c = t * t;
    mesh.position.set(
      a * p0.x + b * p1.x + c * p2.x,
      a * p0.y + b * p1.y + c * p2.y,
      a * p0.z + b * p1.z + c * p2.z
    );
  }

  private addDeck(): void {
    const deck = new THREE.Group();
    addCrookedDeck(deck, 12, WOOD, WOOD_PALE, 2.76, 2.76);
    this.root.add(deck);
  }

  private addYardPaving(): void {
    // Worn stone flags laid over the crooked deck: a readable stone courtyard that
    // hides the deck boards beneath the mechanisms while leaving planks at the rim.
    const slabs: readonly (readonly [number, number, number, number, number, number])[] = [
      [-1.06, 0.31, 0.52, 0.37, 0.03, 0], [-0.5, 0.29, 0.48, 0.34, -0.03, 1],
      [0.06, 0.31, 0.54, 0.35, 0.02, 2], [0.63, 0.28, 0.48, 0.34, -0.04, 0],
      [1.13, 0.31, 0.4, 0.35, 0.03, 1],
      [-1.05, 0.72, 0.5, 0.36, -0.02, 1], [-0.48, 0.7, 0.48, 0.34, 0.04, 2],
      [0.08, 0.71, 0.52, 0.35, -0.03, 0], [0.66, 0.7, 0.48, 0.34, 0.04, 1],
      [1.13, 0.72, 0.4, 0.34, -0.03, 2],
      [-1.04, 1.12, 0.54, 0.32, 0.03, 2], [-0.45, 1.11, 0.5, 0.32, -0.03, 0],
      [0.1, 1.12, 0.52, 0.3, 0.02, 1], [0.68, 1.12, 0.48, 0.3, -0.03, 2],
      [1.13, 1.12, 0.38, 0.3, 0.02, 0]
    ];
    for (const [x, z, w, d, rz, color] of slabs) {
      const material = color === 0 ? STONE_WARM : color === 1 ? STONE : STONE_PALE;
      const slab = part(
        this.root, STONE_BLOCK_GEO, material, x, FLOOR_Y - 0.004, z,
        0.01 * (z - 0.7), rz, 0.012 * (x + z)
      );
      slab.scale.set(w, 0.03, d);
    }
  }

  private addWorkshop(): void {
    // Stone plinth and squat, leaning body with individually laid corner stones.
    part(this.root, STONE_BLOCK_GEO, STONE_DARK, BODY_CX, FLOOR_Y + 0.085, BODY_CZ, 0, 0, 0)
      .scale.set(BODY_W + 0.12, 0.17, BODY_D + 0.12);
    part(this.root, STONE_BLOCK_GEO, STONE, BODY_CX, BODY_BOTTOM + BODY_H * 0.5, BODY_CZ, 0, 0, 0)
      .scale.set(BODY_W, BODY_H, BODY_D);

    // Mottled stone courses on the two visible walls.
    const frontZ = BODY_FRONT_Z + 0.006;
    const frontBlocks = [
      [-1.22, 0.36, 0.22], [-0.62, 0.35, 0.30], [-0.30, 0.37, 0.20],
      [-1.16, 0.52, 0.28], [-0.58, 0.51, 0.28], [-0.24, 0.53, 0.22],
      [-1.23, 0.68, 0.20], [-1.00, 0.80, 0.24], [-0.50, 0.86, 0.34]
    ];
    for (let i = 0; i < frontBlocks.length; i++) {
      const [x, y, w] = frontBlocks[i];
      const block = part(
        this.root, STONE_BLOCK_GEO, i % 2 === 0 ? STONE_WARM : STONE_PALE,
        x, y, frontZ, 0.035 * ((i % 3) - 1), 0, 0.02 * ((i % 2) * 2 - 1)
      );
      block.scale.set(w, 0.115, 0.055);
    }
    const sideX = BODY_CX + BODY_W * 0.5 + 0.006;
    const sideBlocks = [
      [-1.18, 0.37, 0.26], [-0.84, 0.36, 0.24], [-0.58, 0.47, 0.22],
      [-1.20, 0.55, 0.22], [-0.92, 0.58, 0.26], [-0.70, 0.70, 0.20]
    ];
    for (let i = 0; i < sideBlocks.length; i++) {
      const [z, y, w] = sideBlocks[i];
      const block = part(
        this.root, STONE_BLOCK_GEO, i % 2 === 0 ? STONE : STONE_PALE,
        sideX, y, z, 0, 0.02 * ((i % 3) - 1), 0.035 * ((i % 2) * 2 - 1)
      );
      block.scale.set(0.055, 0.115, w);
    }

    // Chamfered corner quoins, alternating long and short stones.
    for (let row = 0; row < 4; row++) {
      const y = 0.36 + row * 0.16;
      for (const x of [-1.28, 0.14]) {
        const q = part(
          this.root, STONE_BLOCK_GEO, row % 2 === 0 ? STONE_PALE : STONE_WARM,
          x, y, frontZ + 0.035, 0, 0, row % 2 === 0 ? 0.04 : -0.035
        );
        q.scale.set(row % 2 === 0 ? 0.19 : 0.15, 0.135, 0.19);
      }
    }

    // Crooked slate roof with copper patches and a sagging ridge.
    const roof = makeGableRoof(1.64, 1.50, ROOF_RISE, 0.06, ROOF_SLATE, STONE, COPPER);
    roof.position.set(BODY_CX, ROOF_BASE, BODY_CZ);
    roof.rotation.set(0.02, 0.025, -0.052);
    const slopeAngle = Math.atan2(ROOF_RISE, 0.75);
    const patchA = part(roof, UNIT_BOX_GEO, COPPER_SHEET, -0.38, 0.19, 0.35, slopeAngle, 0, 0.04);
    patchA.scale.set(0.34, 0.02, 0.25);
    const patchB = part(roof, UNIT_BOX_GEO, COPPER_DARK, 0.38, 0.17, 0.34, slopeAngle, 0, -0.03);
    patchB.scale.set(0.24, 0.02, 0.2);
    const patchC = part(roof, UNIT_BOX_GEO, WOOD_DARK, -0.15, 0.2, -0.36, -slopeAngle, 0, 0.02);
    patchC.scale.set(0.3, 0.024, 0.19);
    part(roof, UNIT_BOX_GEO, COPPER, 0.34, ROOF_RISE + 0.055, 0, 0, 0, 0.04)
      .scale.set(0.3, 0.035, 0.09);
    part(roof, new THREE.SphereGeometry(0.07, 8, 6), BRASS, 0.54, ROOF_RISE + 0.065, 0, 0, 0, 0)
      .scale.set(1, 1.25, 0.7);
    this.root.add(roof);

    // A patched wooden lean-to strip along the right eave.
    const eave = part(this.root, UNIT_BOX_GEO, WOOD_DARK, 0.2, 1.05, -0.4, 0.04, 0, -0.08);
    eave.scale.set(0.2, 0.045, 1.18);

    // Door, stone step, copper hinges and timber lintel.
    const door = part(this.root, UNIT_BOX_GEO, WOOD_DARK, DOOR_X, 0.54, frontZ + 0.035);
    door.scale.set(0.26, 0.54, 0.045);
    for (const y of [0.38, 0.68]) {
      part(this.root, UNIT_BOX_GEO, COPPER_DARK, DOOR_X - 0.08, y, frontZ + 0.064)
        .scale.set(0.09, 0.03, 0.018);
    }
    part(this.root, new THREE.SphereGeometry(0.022, 6, 5), GOLD, DOOR_X + 0.075, 0.52, frontZ + 0.07);
    for (const x of [DOOR_X - 0.155, DOOR_X + 0.155]) {
      const post = part(this.root, UNIT_BOX_GEO, WOOD_DARK, x, 0.57, frontZ + 0.045, 0, 0, x < DOOR_X ? 0.03 : -0.03);
      post.scale.set(0.065, 0.62, 0.075);
    }
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, DOOR_X, 0.9, frontZ + 0.055, 0, 0, -0.025)
      .scale.set(0.42, 0.075, 0.09);
    part(this.root, UNIT_BOX_GEO, STONE_PALE, DOOR_X, FLOOR_Y + 0.04, frontZ + 0.12, 0, 0.02, 0.02)
      .scale.set(0.34, 0.08, 0.2);
    part(this.root, UNIT_BOX_GEO, COPPER, DOOR_X, 0.935, frontZ + 0.1)
      .scale.set(0.12, 0.025, 0.04);

    // Warm window with crooked shutters and a stone sill.
    const winY = 0.65;
    part(this.root, UNIT_BOX_GEO, WINDOW_LIT, WINDOW_X, winY, frontZ + 0.03)
      .scale.set(0.25, 0.24, 0.03);
    for (const y of [winY - 0.14, winY + 0.14]) {
      part(this.root, UNIT_BOX_GEO, WOOD_DARK, WINDOW_X, y, frontZ + 0.05, 0, 0, y < winY ? 0.03 : -0.02)
        .scale.set(0.34, 0.045, 0.055);
    }
    for (const x of [WINDOW_X - 0.15, WINDOW_X + 0.15]) {
      part(this.root, UNIT_BOX_GEO, WOOD_DARK, x, winY, frontZ + 0.05, 0, 0, x < WINDOW_X ? 0.035 : -0.035)
        .scale.set(0.045, 0.31, 0.055);
    }
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, WINDOW_X, winY, frontZ + 0.052)
      .scale.set(0.026, 0.25, 0.04);
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, WINDOW_X, winY, frontZ + 0.052)
      .scale.set(0.26, 0.026, 0.04);
    part(this.root, UNIT_BOX_GEO, WOOD, WINDOW_X - 0.235, winY + 0.02, frontZ + 0.055, 0, 0.2, 0.1)
      .scale.set(0.11, 0.27, 0.035);
    part(this.root, UNIT_BOX_GEO, STONE_DARK, WINDOW_X, winY - 0.17, frontZ + 0.065, 0, 0, 0.015)
      .scale.set(0.36, 0.055, 0.10);
  }

  private addFurnaceAndChimney(): void {
    const cy = FURN_BOTTOM + FURN_H * 0.5;
    part(this.root, STONE_BLOCK_GEO, STONE_DARK, FURN_X, cy, FURN_Z, 0, 0, 0)
      .scale.set(0.42, FURN_H, 0.50);
    part(this.root, STONE_BLOCK_GEO, STONE_WARM, FURN_X - 0.02, FURN_BOTTOM + 0.09, FURN_Z, 0, 0.03, 0.02)
      .scale.set(0.46, 0.15, 0.54);
    const cap = part(this.root, STONE_BLOCK_GEO, STONE, FURN_X, FURN_BOTTOM + FURN_H + 0.02, FURN_Z, 0, 0, -0.02);
    cap.scale.set(0.48, 0.07, 0.55);
    part(this.root, UNIT_BOX_GEO, COPPER_DARK, FURN_MOUTH_X - 0.04, FURN_BOTTOM + 0.075, FURN_Z)
      .scale.set(0.46, 0.035, 0.51);

    // Arched firebox on the +X face: soot recess, glowing coals, bars and stone jambs.
    part(this.root, UNIT_BOX_GEO, SOOT, FURN_MOUTH_X + 0.006, 0.42, FURN_Z)
      .scale.set(0.035, 0.3, 0.32);
    part(this.root, UNIT_BOX_GEO, this.fireGlowMaterial, FURN_MOUTH_X + 0.022, 0.4, FURN_Z)
      .scale.set(0.014, 0.22, 0.25);
    for (const z of [-0.52, -0.32]) {
      part(this.root, STONE_BLOCK_GEO, STONE_WARM, FURN_MOUTH_X + 0.035, 0.42, z, 0, 0, 0.02)
        .scale.set(0.12, 0.42, 0.11);
    }
    part(this.root, STONE_BLOCK_GEO, STONE_PALE, FURN_MOUTH_X + 0.04, 0.65, FURN_Z, 0, 0, -0.03)
      .scale.set(0.15, 0.12, 0.44);
    for (const z of [-0.47, -0.42, -0.37]) {
      part(this.root, UNIT_BOX_GEO, IRON, FURN_MOUTH_X + 0.05, 0.42, z, 0.03 * (z + 0.42) * 20)
        .scale.set(0.024, 0.25, 0.022);
    }
    part(this.root, UNIT_BOX_GEO, COPPER_DARK, FURN_MOUTH_X + 0.055, 0.285, FURN_Z)
      .scale.set(0.06, 0.035, 0.34);

    // Crooked, soot-streaked chimney rising behind the furnace.
    const chimney: readonly (readonly [number, number, number, number, number])[] = [
      [CHIMNEY_X, 0.82, 0.24, 0.22, -0.05],
      [CHIMNEY_X - 0.01, 1.0, 0.22, 0.2, 0.04],
      [CHIMNEY_X + 0.015, 1.2, 0.24, 0.185, -0.03],
      [CHIMNEY_X + 0.04, 1.43, 0.25, 0.17, 0.05],
      [CHIMNEY_X + 0.045, 1.63, 0.16, 0.16, -0.02]
    ];
    for (let i = 0; i < chimney.length; i++) {
      const [x, y, h, w, tilt] = chimney[i];
      const segment = part(
        this.root, STONE_BLOCK_GEO, i < 2 ? STONE_DARK : SOOT, x, y, CHIMNEY_Z, 0, 0.04 * i, tilt
      );
      segment.scale.set(w, h, w);
    }
    part(this.root, UNIT_BOX_GEO, SOOT, CHIMNEY_X + 0.05, 1.72, CHIMNEY_Z, 0, 0, -0.04)
      .scale.set(0.25, 0.055, 0.25);
    part(this.root, UNIT_BOX_GEO, COPPER, CHIMNEY_X + 0.07, 1.58, CHIMNEY_Z, 0, 0, 0.02)
      .scale.set(0.23, 0.04, 0.23);

    // A little copper vent for steam next to the furnace mouth.
    part(this.root, new THREE.CylinderGeometry(0.032, 0.04, 0.2, 8), COPPER, VENT_TOP.x, 0.77, VENT_TOP.z);
    const elbow = part(
      this.root, new THREE.TorusGeometry(0.07, 0.028, 6, 9, Math.PI * 0.55), COPPER,
      VENT_TOP.x + 0.035, 0.86, VENT_TOP.z, 0, Math.PI / 2, 0.45
    );
    elbow.rotation.z = 0.5;
  }

  private addPressFrame(): void {
    // Heavy stone footing, anvil and brass die plate.
    part(this.root, STONE_BLOCK_GEO, STONE_DARK, PRESS_X, FLOOR_Y + 0.07, PRESS_Z)
      .scale.set(0.54, 0.14, 0.48);
    part(this.root, STONE_BLOCK_GEO, STONE, PRESS_X, 0.34, PRESS_Z, 0, 0.02, 0.015)
      .scale.set(0.38, 0.2, 0.31);
    part(this.root, UNIT_BOX_GEO, COPPER_DARK, PRESS_X, 0.375, PRESS_Z)
      .scale.set(0.41, 0.055, 0.34);
    part(this.root, UNIT_BOX_GEO, BRASS, PRESS_X, 0.452, PRESS_Z, 0, 0, 0.01)
      .scale.set(0.21, 0.024, 0.19);
    part(this.root, UNIT_BOX_GEO, SOOT, PRESS_X, 0.47, PRESS_Z, 0, 0, 0.01)
      .scale.set(0.125, 0.01, 0.115);

    // Two crooked uprights and a sagging crossbeam.
    addBeam(
      this.root, new THREE.Vector3(0.31, FLOOR_Y, 0.53), new THREE.Vector3(0.33, POST_TOP, 0.50),
      0.085, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.87, FLOOR_Y, 0.50), new THREE.Vector3(0.84, POST_TOP, 0.52),
      0.085, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.25, POST_TOP + 0.05, 0.515),
      new THREE.Vector3(0.92, POST_TOP + 0.01, 0.495), 0.095, WOOD_DARK
    );
    part(this.root, UNIT_BOX_GEO, COPPER, 0.77, POST_TOP + 0.03, 0.505, 0, 0, -0.05)
      .scale.set(0.055, 0.118, 0.112);
    part(this.root, UNIT_BOX_GEO, COPPER, 0.4, POST_TOP + 0.045, 0.512, 0, 0, -0.045)
      .scale.set(0.055, 0.118, 0.112);
    for (const x of [0.33, 0.84]) {
      part(this.root, new THREE.CylinderGeometry(0.075, 0.075, 0.045, 8), COPPER_DARK, x, POST_TOP + 0.07, 0.51);
    }
    for (const x of [PRESS_X - 0.095, PRESS_X + 0.095]) {
      part(this.root, new THREE.CylinderGeometry(0.04, 0.045, 0.07, 8), BRASS_DARK, x, POST_TOP + 0.015, PRESS_Z);
    }

    // Pivot post for the giant lever, braced back toward the furnace.
    addBeam(
      this.root, new THREE.Vector3(0.58, FLOOR_Y, 0.2), new THREE.Vector3(0.58, LEVER_Y + 0.055, 0.18),
      0.082, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.58, 1.02, 0.18), new THREE.Vector3(0.58, FLOOR_Y + 0.02, 0.02),
      0.055, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.58, LEVER_Y - 0.08, 0.19), new THREE.Vector3(0.34, POST_TOP - 0.04, 0.42),
      0.045, WOOD
    );
    part(this.root, new THREE.CylinderGeometry(0.06, 0.06, 0.13, 10), COPPER, PRESS_X, LEVER_Y, LEVER_Z, 0, 0, Math.PI / 2);
    part(this.root, new THREE.CylinderGeometry(0.04, 0.04, 0.15, 8), BRASS, PRESS_X, LEVER_Y, LEVER_Z, 0, 0, Math.PI / 2);

    // The long lever, with copper straps and a heavy counterweight.
    this.lever.position.set(PRESS_X, LEVER_Y, LEVER_Z);
    const beam = part(this.lever, UNIT_BOX_GEO, WOOD_PALE, 0, 0, -0.015);
    beam.scale.set(0.078, 0.07, 0.76);
    for (const z of [-0.34, -0.12, 0.13, 0.3]) {
      part(this.lever, UNIT_BOX_GEO, COPPER, 0, 0, z).scale.set(0.092, 0.082, 0.034);
    }
    const weight = part(this.lever, new RoundedBoxGeometry(0.16, 0.14, 0.14, 2, 0.03), IRON, 0, 0.1, 0.32, 0, 0.05, 0);
    weight.castShadow = true;
    part(this.lever, UNIT_BOX_GEO, GOLD_DARK, 0, 0.1, 0.32, 0, 0.05, 0).scale.set(0.17, 0.045, 0.15);

    // Roller follower hangs from the lever tail and rides on the cam.
    part(this.lever, UNIT_BOX_GEO, IRON_LIGHT, 0, -FOLLOWER_LEN * 0.5, TAIL_Z)
      .scale.set(0.034, FOLLOWER_LEN, 0.045);
    part(this.lever, new THREE.CylinderGeometry(FOLLOWER_R, FOLLOWER_R, 0.055, 10), BRASS, 0, -FOLLOWER_LEN, TAIL_Z, 0, 0, Math.PI / 2);
    this.root.add(this.lever);

    // The sliding stamp head on two long guide rods.
    this.ram.position.set(PRESS_X, RAM_REST_Y, PRESS_Z);
    part(this.ram, new RoundedBoxGeometry(0.25, 0.125, 0.22, 2, 0.03), IRON, 0, 0, 0);
    part(this.ram, UNIT_BOX_GEO, COPPER, 0, 0.01, 0).scale.set(0.27, 0.06, 0.24);
    part(this.ram, UNIT_BOX_GEO, BRASS, 0, -0.067, 0).scale.set(0.2, 0.026, 0.18);
    for (const x of [-0.095, 0.095]) {
      part(this.ram, new THREE.CylinderGeometry(0.018, 0.018, 1.02, 8), IRON_LIGHT, x, 0.51, 0);
      part(this.ram, new THREE.CylinderGeometry(0.03, 0.03, 0.045, 8), BRASS, x, 1.02, 0);
    }
    part(this.ram, new THREE.CylinderGeometry(0.032, 0.032, 0.06, 8), BRASS, 0, 0.095, 0);
    this.root.add(this.ram);
  }

  private addDriveTrain(): void {
    // Static bearing posts and shafts.
    for (const [x, z, top] of [
      [0.65, MAIN_Z, MAIN_Y + 0.05], [1.0, MAIN_Z, MAIN_Y + 0.05],
      [0.45, SECOND_Z, SECOND_Y + 0.05], [0.94, SECOND_Z, SECOND_Y + 0.05]
    ]) {
      addBeam(
        this.root, new THREE.Vector3(x, FLOOR_Y, z), new THREE.Vector3(x, top, z), 0.065, WOOD_DARK
      );
      addBeam(
        this.root, new THREE.Vector3(x, 0.42, z), new THREE.Vector3(x, FLOOR_Y + 0.01, z + 0.12), 0.04, WOOD
      );
      part(this.root, new THREE.CylinderGeometry(0.052, 0.052, 0.065, 9), COPPER, x, top - 0.015, z, 0, 0, Math.PI / 2);
    }
    part(this.root, new THREE.CylinderGeometry(0.032, 0.032, 0.62, 8), IRON_LIGHT, 0.92, MAIN_Y, MAIN_Z, 0, 0, Math.PI / 2);
    part(this.root, new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), IRON_LIGHT, 0.69, SECOND_Y, SECOND_Z, 0, 0, Math.PI / 2);

    // Giant spoked flywheel with twelve rim pegs and a bright crank pin.
    this.wheel.position.set(FLYWHEEL_X, MAIN_Y, MAIN_Z);
    part(this.wheel, new THREE.TorusGeometry(FLYWHEEL_R, 0.038, 8, 28), COPPER, 0, 0, 0, 0, Math.PI / 2, 0);
    part(this.wheel, new THREE.TorusGeometry(FLYWHEEL_R - 0.075, 0.019, 6, 24), BRASS_DARK, 0, 0, 0, 0, Math.PI / 2, 0);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * TAU + 0.15;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      addBeam(
        this.wheel, new THREE.Vector3(0, cos * 0.06, sin * 0.06),
        new THREE.Vector3(0, cos * (FLYWHEEL_R - 0.06), sin * (FLYWHEEL_R - 0.06)),
        0.038, i % 2 === 0 ? WOOD_DARK : WOOD
      );
      part(
        this.wheel, UNIT_BOX_GEO, BRASS, 0, cos * (FLYWHEEL_R + 0.025), sin * (FLYWHEEL_R + 0.025),
        angle, 0, 0
      ).scale.set(0.055, 0.06, 0.048);
    }
    part(this.wheel, new THREE.CylinderGeometry(0.082, 0.082, 0.13, 12), COPPER_DARK, 0, 0, 0, 0, 0, Math.PI / 2);
    part(this.wheel, new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10), GOLD, 0, 0, 0, 0, 0, Math.PI / 2);
    part(this.wheel, new THREE.CylinderGeometry(0.025, 0.025, 0.17, 8), BRASS, 0.075, 0.3, 0, 0, 0, Math.PI / 2);
    this.root.add(this.wheel);

    // Small pinion on the flywheel shaft and the large gear on the camshaft.
    this.pinion.position.set(PINION_X, MAIN_Y, MAIN_Z);
    part(this.pinion, createGearGeometry(PINION_PITCH, PINION_TEETH, 0.024, 0.055), BRASS, 0, 0, 0);
    part(this.pinion, new THREE.CylinderGeometry(0.042, 0.042, 0.075, 10), COPPER_DARK, 0, 0, 0, 0, 0, Math.PI / 2);
    this.root.add(this.pinion);

    this.gear.position.set(GEAR_X, SECOND_Y, SECOND_Z);
    part(this.gear, createGearGeometry(GEAR_PITCH, GEAR_TEETH, 0.03, 0.05), BRASS_DARK, 0, 0, 0);
    part(this.gear, new THREE.CylinderGeometry(0.15, 0.15, 0.058, 18), COPPER_DARK, 0, 0, 0, 0, 0, Math.PI / 2);
    part(this.gear, new THREE.CylinderGeometry(0.065, 0.065, 0.085, 10), BRASS, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * TAU;
      part(this.gear, new THREE.CylinderGeometry(0.022, 0.022, 0.075, 8), GOLD,
        Math.cos(angle) * 0.105, Math.sin(angle) * 0.105, 0, 0, 0, Math.PI / 2);
    }
    this.root.add(this.gear);

    // Lifting cam, keyed to the same shaft as the large gear.
    this.cam.position.set(CAM_X, SECOND_Y, SECOND_Z);
    part(this.cam, createCamGeometry(CAM_R0, CAM_LIFT, 0.06), COPPER, 0, 0, 0);
    part(this.cam, new THREE.CylinderGeometry(0.032, 0.032, 0.085, 10), BRASS, 0, 0, 0, 0, 0, Math.PI / 2);
    this.root.add(this.cam);

    // Crank arm on the camshaft for the bellows rod.
    part(this.root, new THREE.CylinderGeometry(0.036, 0.036, 0.075, 9), COPPER_DARK, CRANK_X, SECOND_Y, SECOND_Z, 0, 0, Math.PI / 2);
  }

  private addBellows(): THREE.Mesh {
    // Bellows on the furnace top: bottom board, leather core and a hinged top board.
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, 0.35, 0.748, BELLOWS_Z).scale.set(0.31, 0.036, 0.29);
    part(this.root, UNIT_BOX_GEO, STONE_DARK, 0.35, 0.77, BELLOWS_Z).scale.set(0.34, 0.02, 0.31);
    const core = part(this.root, new RoundedBoxGeometry(0.27, 0.12, 0.25, 2, 0.025), BELLOWS_LEATHER, 0.35, 0.8, BELLOWS_Z);
    part(this.root, new RoundedBoxGeometry(0.05, 0.11, 0.26, 2, 0.015), BELLOWS_LEATHER_DARK, 0.32, 0.8, BELLOWS_Z);
    part(this.root, new RoundedBoxGeometry(0.05, 0.11, 0.26, 2, 0.015), BELLOWS_LEATHER_DARK, 0.39, 0.8, BELLOWS_Z);

    this.bellowsTop.position.set(BELLOWS_HINGE_X, BELLOWS_HINGE_Y, BELLOWS_Z);
    part(this.bellowsTop, UNIT_BOX_GEO, WOOD, 0.15, 0, 0).scale.set(0.31, 0.038, 0.29);
    part(this.bellowsTop, UNIT_BOX_GEO, WOOD_DARK, 0.3, 0, 0).scale.set(0.035, 0.062, 0.3);
    part(this.bellowsTop, UNIT_BOX_GEO, BRASS, 0.16, 0.025, 0).scale.set(0.045, 0.012, 0.27);
    part(this.bellowsTop, new THREE.CylinderGeometry(0.022, 0.022, 0.07, 8), BRASS, 0.2, 0.045, 0.09);
    this.root.add(this.bellowsTop);

    part(this.root, new THREE.CylinderGeometry(0.065, 0.065, 0.06, 10), COPPER, BELLOWS_HINGE_X, BELLOWS_HINGE_Y, BELLOWS_Z, 0, 0, Math.PI / 2);

    // Copper air pipe from the bellows to the firebox.
    addCurvedTube(this.root, [
      new THREE.Vector3(0.32, 0.76, -0.35),
      new THREE.Vector3(0.37, 0.72, -0.28),
      new THREE.Vector3(0.46, 0.58, -0.24),
      new THREE.Vector3(0.5, 0.45, -0.28)
    ], 0.027, COPPER, 14, 6);
    return core;
  }

  private addFeeder(): void {
    // Brass magazine holding gold blanks, waiting to be kicked onto the die.
    for (let i = 0; i < 3; i++) {
      part(this.root, COIN_GEO, i === 1 ? GOLD_DARK : GOLD, 0.24 + i * 0.004, 0.468 + i * 0.022, 0.73 - i * 0.004, 0.03, 0, 0.04);
    }
    part(this.root, UNIT_BOX_GEO, WOOD_DARK, 0.24, 0.39, 0.73).scale.set(0.055, 0.22, 0.06);
    part(this.root, UNIT_BOX_GEO, BRASS, 0.24, 0.42, 0.73).scale.set(0.17, 0.025, 0.18);

    // Sloping twin brass rails from the magazine to the anvil.
    this.addRailPair(0.31, 0.475, 0.68, 0.46, 0.52, 0.6, 0.068, 0.024, BRASS);
    this.addRailPair(0.46, 0.52, 0.6, 0.58, 0.48, 0.51, 0.068, 0.024, BRASS);
    part(this.root, new THREE.CylinderGeometry(0.026, 0.03, 0.28, 7), WOOD_DARK, 0.46, 0.38, 0.6);
    part(this.root, UNIT_BOX_GEO, COPPER, 0.46, 0.53, 0.6).scale.set(0.14, 0.025, 0.05);

    // Six-toothed index star, kicked one step per stamp.
    this.feedStar.position.set(FEED_STAR_X, FEED_STAR_Y, FEED_STAR_Z);
    const star = part(
      this.feedStar, createGearGeometry(0.052, 6, 0.034, 0.036), BRASS, 0, 0, 0
    );
    star.rotation.y = Math.PI / 2;
    const starHub = part(this.feedStar, new THREE.CylinderGeometry(0.022, 0.022, 0.06, 8), COPPER_DARK, 0, 0, 0);
    starHub.rotation.x = Math.PI / 2;
    this.root.add(this.feedStar);

    // A small spring pawl resting on the star.
    addBeam(
      this.root, new THREE.Vector3(0.41, 0.59, 0.64), new THREE.Vector3(0.385, 0.535, 0.655),
      0.018, IRON_LIGHT
    );
    part(this.root, new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8), COPPER, 0.412, 0.59, 0.64, 0, 0, Math.PI / 2);
  }

  private addChuteAndChests(): void {
    // Copper rails carry each fresh piastre from the die to the treasure chest.
    this.addRailPair(0.69, 0.47, 0.53, 0.89, 0.45, 0.69, 0.075, 0.026, COPPER);
    this.addRailPair(0.89, 0.45, 0.69, 1.1, 0.38, 0.89, 0.075, 0.026, COPPER);
    part(this.root, new THREE.CylinderGeometry(0.028, 0.035, 0.33, 7), WOOD_DARK, 0.96, 0.28, 0.78);
    part(this.root, UNIT_BOX_GEO, BRASS, 0.89, 0.43, 0.68, 0, -0.3, 0.04).scale.set(0.05, 0.025, 0.2);

    // Main open treasure chest: the stack of piastres grows with the output buffer.
    const chest = this.makeChest(true);
    chest.position.set(CHEST_X, FLOOR_Y, CHEST_Z);
    chest.rotation.y = -0.8;
    this.coins.root.position.set(0, 0.082, 0.01);
    this.coins.root.scale.setScalar(1.02);
    chest.add(this.coins.root);
    this.root.add(chest);

    // Second, smaller chest near the door for surplus coins.
    const spare = this.makeChest(false);
    spare.position.set(0.32, FLOOR_Y, 1.06);
    spare.rotation.y = 0.14;
    spare.scale.setScalar(0.68);
    this.root.add(spare);
  }

  private makeChest(open: boolean): THREE.Group {
    const group = new THREE.Group();
    const w = 0.5;
    const depth = 0.34;
    const h = 0.23;
    const wall = 0.035;
    part(group, UNIT_BOX_GEO, CHEST_WOOD, 0, 0.025, 0).scale.set(w, 0.05, depth);
    part(group, UNIT_BOX_GEO, SOOT, 0, 0.056, 0).scale.set(w - wall * 2, 0.012, depth - wall * 2);
    for (const z of [-depth * 0.5 + wall * 0.5, depth * 0.5 - wall * 0.5]) {
      part(group, UNIT_BOX_GEO, CHEST_WOOD_PALE, -0.04, 0.15, z, 0, 0, 0.015)
        .scale.set(w - 0.005, h, wall);
    }
    for (const x of [-w * 0.5 + wall * 0.5, w * 0.5 - wall * 0.5]) {
      part(group, UNIT_BOX_GEO, CHEST_WOOD, x, 0.15, 0).scale.set(wall, h, depth - wall);
    }
    for (const x of [-0.17, 0.17]) {
      part(group, UNIT_BOX_GEO, GOLD, x, 0.27, depth * 0.5 - 0.006).scale.set(0.055, 0.24, 0.022);
      part(group, UNIT_BOX_GEO, GOLD_DARK, x, 0.27, -depth * 0.5 + 0.006).scale.set(0.055, 0.24, 0.022);
    }
    part(group, UNIT_BOX_GEO, GOLD, 0, 0.19, depth * 0.5 + 0.016).scale.set(0.095, 0.09, 0.025);
    part(group, UNIT_BOX_GEO, SOOT, 0, 0.19, depth * 0.5 + 0.031).scale.set(0.032, 0.04, 0.012);
    part(group, UNIT_BOX_GEO, GOLD_DARK, 0, 0.27, depth * 0.5 + 0.01).scale.set(w + 0.015, 0.028, 0.04);
    for (const y of [0.1, 0.185]) {
      part(group, UNIT_BOX_GEO, SOOT, 0, y, depth * 0.5 + 0.004).scale.set(w - 0.06, 0.012, 0.008);
    }

    const lid = new THREE.Group();
    lid.position.set(0, 0.265, -depth * 0.5);
    part(lid, UNIT_BOX_GEO, CHEST_WOOD, 0, 0, depth * 0.5).scale.set(w + 0.02, 0.04, depth + 0.02);
    for (const z of [0.09, 0.25]) {
      part(lid, UNIT_BOX_GEO, CHEST_WOOD_PALE, 0, 0.024, z).scale.set(w - 0.04, 0.012, 0.026);
    }
    for (const x of [-0.17, 0.17]) {
      part(lid, UNIT_BOX_GEO, GOLD_DARK, x, 0, depth * 0.5).scale.set(0.06, 0.085, depth + 0.035);
    }
    part(lid, UNIT_BOX_GEO, GOLD, 0, 0.048, depth * 0.5 + 0.015).scale.set(0.075, 0.026, 0.045);
    lid.rotation.x = open ? -1.68 : 0.02;
    group.add(lid);
    return group;
  }

  private addCartAndCoalBin(): void {
    const cart = new THREE.Group();
    cart.position.set(-0.84, FLOOR_Y, 0.82);
    cart.rotation.y = -0.3;
    part(cart, UNIT_BOX_GEO, WOOD_DARK, 0, 0.19, 0).scale.set(0.5, 0.05, 0.34);
    for (const z of [-0.165, 0.165]) {
      part(cart, UNIT_BOX_GEO, WOOD, 0, 0.26, z, 0.02, 0, 0.015).scale.set(0.5, 0.15, 0.03);
      part(cart, UNIT_BOX_GEO, COPPER_DARK, 0.12, 0.275, z).scale.set(0.035, 0.165, 0.038);
    }
    for (const x of [-0.245, 0.245]) {
      part(cart, UNIT_BOX_GEO, WOOD_DARK, x, 0.26, 0, 0, 0, 0.02).scale.set(0.03, 0.15, 0.34);
    }
    for (const x of [-0.245, 0.245]) {
      for (const z of [-0.17, 0.17]) {
        const wheelX = x + (x < 0 ? -0.055 : 0.055);
        part(cart, new THREE.TorusGeometry(0.12, 0.026, 6, 16), COPPER_DARK, wheelX, 0.14, z, 0, Math.PI / 2, 0);
        for (let i = 0; i < 4; i++) {
          const angle = (i / 4) * Math.PI;
          addBeam(
            cart, new THREE.Vector3(wheelX, 0.14 - Math.cos(angle) * 0.095, z - Math.sin(angle) * 0.095),
            new THREE.Vector3(wheelX, 0.14 + Math.cos(angle) * 0.095, z + Math.sin(angle) * 0.095),
            0.018, WOOD
          );
        }
        part(cart, new THREE.CylinderGeometry(0.035, 0.035, 0.05, 8), BRASS, wheelX, 0.14, z, 0, 0, Math.PI / 2);
      }
    }
    for (const z of [-0.13, 0.13]) {
      addBeam(
        cart, new THREE.Vector3(0.25, 0.24, z), new THREE.Vector3(0.56, 0.34, z * 1.15),
        0.032, WOOD_PALE
      );
    }
    addBeam(cart, new THREE.Vector3(0.56, 0.34, -0.15), new THREE.Vector3(0.56, 0.34, 0.15), 0.032, WOOD_DARK);
    this.goldPile.root.position.set(0, 0.215, 0);
    this.goldPile.root.scale.setScalar(0.9);
    cart.add(this.goldPile.root);
    // A pick leaning against the cart.
    addBeam(cart, new THREE.Vector3(-0.33, 0.02, 0.23), new THREE.Vector3(-0.24, 0.46, 0.25), 0.028, WOOD);
    addBeam(cart, new THREE.Vector3(-0.32, 0.43, 0.25), new THREE.Vector3(-0.14, 0.49, 0.25), 0.03, IRON_LIGHT);
    this.root.add(cart);

    // Open coal bin beside the workshop wall.
    const bin = new THREE.Group();
    bin.position.set(-1.14, FLOOR_Y, 0.31);
    bin.rotation.y = 0.12;
    part(bin, UNIT_BOX_GEO, WOOD_DARK, 0, 0.04, 0).scale.set(0.35, 0.05, 0.3);
    for (const z of [-0.135, 0.135]) {
      part(bin, UNIT_BOX_GEO, WOOD, 0, 0.15, z, 0.01, 0, -0.015).scale.set(0.35, 0.22, 0.03);
    }
    for (const x of [-0.16, 0.16]) {
      part(bin, UNIT_BOX_GEO, WOOD_DARK, x, 0.15, 0, 0.01, 0, 0.015).scale.set(0.03, 0.22, 0.29);
    }
    for (const x of [-0.12, 0.12]) {
      part(bin, UNIT_BOX_GEO, COPPER, x, 0.155, 0.153).scale.set(0.035, 0.225, 0.022);
    }
    this.coalPile.root.position.set(0, 0.09, 0);
    this.coalPile.root.scale.setScalar(0.88);
    bin.add(this.coalPile.root);
    this.root.add(bin);
  }

  private addSignAndLantern(): void {
    // Hanging copper piastre sign on an iron bracket beside the door.
    addBeam(
      this.root, new THREE.Vector3(SIGN_X, SIGN_Y, BODY_FRONT_Z + 0.01),
      new THREE.Vector3(SIGN_X, SIGN_Y, SIGN_Z), 0.032, COPPER_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(SIGN_X, SIGN_Y - 0.17, BODY_FRONT_Z + 0.01),
      new THREE.Vector3(SIGN_X, SIGN_Y - 0.02, SIGN_Z - 0.12), 0.025, COPPER_DARK
    );
    this.sign.position.set(SIGN_X, SIGN_Y, SIGN_Z);
    const chain = addChain(
      this.sign, new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, -0.12, 0), 0.021, 0, IRON_LIGHT
    );
    chain.position.x = 0;
    const coin = part(this.sign, new THREE.CylinderGeometry(0.11, 0.11, 0.028, 16), COPPER, 0, -0.24, 0, Math.PI / 2, 0, 0);
    coin.castShadow = true;
    part(this.sign, new THREE.CylinderGeometry(0.068, 0.068, 0.038, 12), GOLD, 0, -0.24, 0, Math.PI / 2, 0, 0);
    part(this.sign, UNIT_BOX_GEO, GOLD_DARK, 0, -0.24, 0.022).scale.set(0.07, 0.025, 0.012);
    part(this.sign, UNIT_BOX_GEO, GOLD_DARK, 0, -0.24, -0.022).scale.set(0.07, 0.025, 0.012);
    this.root.add(this.sign);

    // Warm wall lantern on the right side of the door.
    const lx = 0.11;
    const ly = 0.86;
    const lz = BODY_FRONT_Z + 0.11;
    part(this.root, UNIT_BOX_GEO, COPPER_DARK, lx, ly, BODY_FRONT_Z + 0.04).scale.set(0.028, 0.028, 0.14);
    part(this.root, UNIT_BOX_GEO, WINDOW_LIT, lx, ly - 0.08, lz).scale.set(0.09, 0.13, 0.09);
    part(this.root, UNIT_BOX_GEO, IRON, lx, ly - 0.01, lz).scale.set(0.115, 0.03, 0.115);
    part(this.root, UNIT_BOX_GEO, IRON, lx, ly - 0.155, lz).scale.set(0.115, 0.026, 0.115);
    for (const dx of [-0.052, 0.052]) {
      for (const dz of [-0.052, 0.052]) {
        part(this.root, UNIT_BOX_GEO, IRON, lx + dx, ly - 0.08, lz + dz).scale.set(0.018, 0.135, 0.018);
      }
    }
    part(this.root, new THREE.ConeGeometry(0.075, 0.055, 4), COPPER_DARK, lx, ly + 0.015, lz, 0, Math.PI / 4, 0);
  }

  private addFurnaceFlames(): void {
    const flameGroup = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const flame = part(
        flameGroup, FLAME_GEO, this.fireTongueMaterial,
        FURN_MOUTH_X + 0.04, 0.3, FURN_Z + (i - 1) * 0.075, 0, 0, (i - 1) * 0.12
      );
      flame.scale.set(1 - i * 0.12, 0.8 + (i % 2) * 0.25, 1);
      this.flames.push(flame);
    }
    flameGroup.visible = true;
    disableShadows(flameGroup);
    this.root.add(flameGroup);
  }

  private addEffects(): void {
    for (let i = 0; i < 9; i++) {
      const spark = part(this.root, SPARK_GEO, SPARK, 0, -5, 0);
      spark.visible = false;
      this.sparks.push(spark);
    }
    for (let i = 0; i < 5; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xd9d4cc, transparent: true, opacity: 0.4, depthWrite: false
      });
      const puff = part(this.root, SMOKE_GEO, material, CHIMNEY_TOP.x, CHIMNEY_TOP.y, CHIMNEY_TOP.z);
      puff.visible = false;
      this.smokePuffs.push(puff);
      this.smokeMaterials.push(material);
    }
    for (let i = 0; i < 4; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xfff0dd, transparent: true, opacity: 0.3, depthWrite: false
      });
      const puff = part(this.root, STEAM_GEO, material, VENT_TOP.x, VENT_TOP.y, VENT_TOP.z);
      puff.visible = false;
      this.steamPuffs.push(puff);
      this.steamMaterials.push(material);
    }
    for (const mesh of [...this.sparks, ...this.smokePuffs, ...this.steamPuffs]) {
      disableShadows(mesh);
    }
  }

  private animateSparks(u: number, working: boolean): void {
    for (let i = 0; i < this.sparks.length; i++) {
      const spark = this.sparks[i];
      const local = u - i * 0.012;
      if (!working || local < 0 || local > 0.145) {
        spark.visible = false;
        continue;
      }
      const angle = 0.4 + i * 1.37;
      const vx = Math.cos(angle) * (0.5 + (i % 3) * 0.22);
      const vz = Math.sin(angle) * (0.4 + (i % 2) * 0.28);
      const vy = 1.75 + (i % 4) * 0.23;
      const x = PRESS_X + vx * local;
      const z = PRESS_Z + vz * local;
      const y = 0.49 + vy * local - 7.5 * local * local;
      spark.position.set(x, Math.max(0.12, y), z);
      spark.rotation.set(local * 16 + i, local * 11, i * 0.6);
      const scale = (1 - local / 0.145) * (0.75 + (i % 3) * 0.18);
      spark.scale.setScalar(Math.max(0.001, scale));
      spark.visible = y > 0.11;
    }
  }

  private animateFurnace(u: number, working: boolean, camAngle: number): void {
    const pump = (Math.cos(camAngle) + 1) * 0.5;
    const idlePulse = 0.5 + 0.5 * Math.sin(this.idlePhase * 0.11);
    const heat = working ? 0.45 + pump * 0.55 : 0.2 + idlePulse * 0.16;
    this.fireGlowMaterial.emissiveIntensity = 0.95 + heat * 0.95;
    this.fireTongueMaterial.emissiveIntensity = 1.05 + heat * 1.35;
    for (let i = 0; i < this.flames.length; i++) {
      const flicker = 0.86 + 0.14 * Math.sin(this.idlePhase * 0.37 + i * 1.9);
      this.flames[i].scale.y = (0.65 + heat * 0.95) * flicker;
      this.flames[i].scale.x = 0.85 + (i % 2) * 0.15;
      this.flames[i].rotation.z = (i - 1) * 0.12 + Math.sin(this.idlePhase * 0.23 + i) * 0.08;
    }
  }

  private animateSign(): void {
    this.sign.rotation.z = Math.sin(this.idlePhase * 0.065) * 0.06
      + Math.sin(this.idlePhase * 0.13 + 0.8) * 0.018;
    this.sign.rotation.x = Math.sin(this.idlePhase * 0.05 + 1.1) * 0.026;
  }

  private animateSmoke(working: boolean): void {
    for (let i = 0; i < this.smokePuffs.length; i++) {
      const puff = this.smokePuffs[i];
      if (!working) {
        puff.visible = false;
        continue;
      }
      const t = mod(this.idlePhase * 0.021 + i / this.smokePuffs.length, 1);
      puff.visible = true;
      puff.position.set(
        CHIMNEY_TOP.x + t * 0.22 + Math.sin(t * 5.2 + i * 1.7) * 0.055,
        CHIMNEY_TOP.y + t * 0.72,
        CHIMNEY_TOP.z + t * 0.05 + Math.cos(t * 4.1 + i * 2.1) * 0.04
      );
      const grow = Math.min(1, t / 0.12);
      puff.scale.setScalar((0.35 + t * 1.2) * grow * (1 - t));
      this.smokeMaterials[i].opacity = 0.42 * Math.min(1, (1 - t) / 0.3);
    }
  }

  private animateSteam(working: boolean): void {
    for (let i = 0; i < this.steamPuffs.length; i++) {
      const t = mod(this.idlePhase * 0.031 + i / this.steamPuffs.length, 1);
      const puff = this.steamPuffs[i];
      puff.visible = true;
      puff.position.set(
        VENT_TOP.x + 0.04 + t * 0.28 + Math.sin(t * 4.5 + i * 1.3) * 0.035,
        VENT_TOP.y + t * 0.36,
        VENT_TOP.z + 0.02 + Math.cos(t * 3.8 + i) * 0.03
      );
      const grow = Math.min(1, t / 0.15);
      puff.scale.setScalar((0.38 + t * 0.95) * grow * (1 - t * 0.72));
      this.steamMaterials[i].opacity = (working ? 0.38 : 0.2) * (1 - t) * grow;
    }
  }

  private addRailPair(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number,
    halfWidth: number, thickness: number, material: THREE.Material
  ): void {
    const dx = bx - ax;
    const dz = bz - az;
    const length = Math.max(0.001, Math.sqrt(dx * dx + dz * dz));
    const px = (dz / length) * halfWidth;
    const pz = (-dx / length) * halfWidth;
    for (const side of [-1, 1]) {
      addBeam(
        this.root, new THREE.Vector3(ax + px * side, ay, az + pz * side),
        new THREE.Vector3(bx + px * side, by, bz + pz * side), thickness, material
      );
    }
  }
}

export function createMintModel(): BuildingModel {
  return new MintModel();
}
