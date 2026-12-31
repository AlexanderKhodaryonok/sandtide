import {
  Building, BuildingType, DEFAULT_TRADE_OFFER, ResourceType, TradingPier, getBuildingDef,
  getTradeOfferDef
} from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BuildingModel } from "./BuildingModel";
import {
  BONE, CANVAS, CANVAS_DARK, CHARCOAL, CHARCOAL_LIGHT, COPPER, COPPER_DARK, GLASS_GREEN, GOLD,
  GOLD_DARK, IRON, IRON_LIGHT, LEATHER, OCHRE, ROPE, RUM, SCARLET, SLATE, SLATE_LIGHT, STEEL,
  TURQUOISE, UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE, addBeam, addCrookedDeck, addCurvedTube,
  addRope, disableShadows, enableShadows, makeBarrel, makeCrate, makeGableRoof, makeRopeCoil,
  part, standardMaterial
} from "./BuildingParts";
import { DoubloonPile } from "./ResourceProps";
import {
  PierPirateRig, createCraneOperatorRig, createPortClerkRig
} from "./TradingPierPirates";

const HALF_PI = Math.PI / 2;
const TAU = Math.PI * 2;
const DECK_GROUP_Y = 0.1;
const WALK_Y = 0.202;
// The island's water surface is 0.36 world units above 0, while a y=1 building root sits at 0.5.
const WATER_LOCAL_Y = -0.14;
const STILT_BOTTOM_Y = -0.44;
const FOOTPRINT_FRONT_Z = 1.5;
const BOARDWALK_MIN_CELLS = 2;
const BOARDWALK_DEFAULT_CELLS = 3;
const BOARDWALK_MAX_CELLS = getBuildingDef(BuildingType.TradingPier).boardwalkMaxLength;

// Local palette: tarred timber, patched sailcloth and warm amber light.
const TAR_WOOD = standardMaterial(0x3b2a20, 0.92, 0.03, false, true);
const TAR_ROOF = standardMaterial(0x2d2927, 0.95, 0.03, false, true);
const TAR_GABLE = standardMaterial(0x34261e, 0.93, 0.03, true, true);
const SACK_CLOTH = standardMaterial(0xcbb387, 0.92, 0.02, false, true);
const SACK_PATCH = standardMaterial(0x9d835d, 0.93, 0.02, false, true);
const SAIL_PATCH = standardMaterial(0xa98f68, 0.9, 0.02, true, true);
const FLAG_BLACK = standardMaterial(0x15171d, 0.93, 0.02, true, true);
const SKULL_BONE = standardMaterial(0xf4ead2, 0.84, 0.02, true, true);
const HULL_WOOD = standardMaterial(0x6f4828, 0.9, 0.04, true, true);
const HULL_DARK = standardMaterial(0x4a2f1c, 0.92, 0.04, true, true);
const INTERIOR_GLOW = new THREE.MeshStandardMaterial({
  color: 0x6b3f1d, emissive: 0xc76b12, emissiveIntensity: 0.42, roughness: 0.92, flatShading: true
});
const WINDOW_GLOW = new THREE.MeshStandardMaterial({
  color: 0xffd27a, emissive: 0xff9d2e, emissiveIntensity: 0.8, roughness: 0.5, flatShading: true
});
const HULL_RIPPLE = new THREE.MeshBasicMaterial({
  color: 0xbde8f2, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false
});

const ROUND_GEO = new THREE.CylinderGeometry(1, 1, 1, 7);
const SMALL_CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 10);
const COIN_GEO = new THREE.CylinderGeometry(0.045, 0.045, 0.018, 10);
const BALE_GEO = new RoundedBoxGeometry(0.32, 0.22, 0.25, 2, 0.055);
const LARGE_BALE_GEO = new RoundedBoxGeometry(0.40, 0.28, 0.32, 2, 0.06);
const PARCEL_GEO = new THREE.BoxGeometry(1, 1, 1);
const RIPPLES = [
  new THREE.TorusGeometry(0.26, 0.009, 4, 16, Math.PI * 0.95),
  new THREE.TorusGeometry(0.34, 0.008, 4, 16, Math.PI * 0.8),
  new THREE.TorusGeometry(0.43, 0.007, 4, 16, Math.PI * 1.1)
];

// Harbor house anchor on the deck and counter surface height above the deck.
const HOUSE_X = -0.55;
const HOUSE_Z = -0.67;
const COUNTER_TOP = 0.385;
const COUNTER_SLOTS = 3;
// Fixed winch between the house and the crane mast. Its wheel faces northwest,
// so the operator stands on the far side facing the wheel and the default camera.
const WINCH_X = 0.54;
const WINCH_Z = -0.42;
const WINCH_YAW = -2.71;
const WINCH_OPERATOR_GAP = 0.38;
const WINCH_WHEEL_Y = 0.3;
const WINCH_WHEEL_RADIUS = 0.24;
const OPERATOR_X = WINCH_X + Math.sin(WINCH_YAW) * WINCH_OPERATOR_GAP;
const OPERATOR_Z = WINCH_Z + Math.cos(WINCH_YAW) * WINCH_OPERATOR_GAP;
const OPERATOR_YAW = WINCH_YAW + Math.PI;
// Crew shift change: the double staff door swings open, the crew switches, then it closes.
const CREW_SHIFT_TICKS = 20;
const CREW_DOOR_OPEN_ANGLE = 1.15;
const RUM_BARREL = standardMaterial(0x8a5327, 0.88, 0.03, true, true);
const SIGN_BOARD = standardMaterial(0x31515f, 0.9, 0.04, false, true);
const SIGN_COAL = standardMaterial(0x64707d, 0.86, 0.06, false, true);
const SIGN_COAL_LIGHT = standardMaterial(0x8793a0, 0.82, 0.08, false, true);
const SIGN_GRANITE = standardMaterial(0xc2b8a3, 0.9, 0.02, false, true);
const CLERK_INK_BOTTLE = standardMaterial(0x1f2a30, 0.42, 0.1, false, true);
const DOORWAY_DARK = standardMaterial(0x130e0b, 0.96, 0.02, false, true);

// Crane geometry and motion.
const CRANE_PICKUP_YAW = 0.86;
const CRANE_DROP_YAW = 0.30;
const CRANE_IDLE_YAW = 0.58;
const CRANE_LOWER_CABLE = 1.06;
const CRANE_UPPER_CABLE = 0.62;
const CRANE_IDLE_CABLE = 0.86;
const CRANE_CYCLE_TICKS = 48;
const CRANE_BALE_HALF = 0.14;

// Flag strips, from mast to ragged tail.
const FLAG_SEGMENT_LENGTH = 0.185;
const FLAG_STRIP_HEIGHTS = [0.58, 0.56, 0.54, 0.46, 0.27];

function mod(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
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

function addBox(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number, w: number, h: number, d: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(w, h, d);
  return mesh;
}

function addPole(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  radius: number, material: THREE.Material
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const mesh = new THREE.Mesh(ROUND_GEO, material);
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.scale.set(radius, length, radius);
  parent.add(mesh);
  return mesh;
}

function addLashing(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, t: number, radius: number
): void {
  addPole(parent, from.clone().lerp(to, t - 0.025), from.clone().lerp(to, t + 0.025), radius, ROPE);
}

function makeCanvasBale(scale = 1): THREE.Group {
  const bale = new THREE.Group();
  const body = part(bale, BALE_GEO, SACK_CLOTH, 0, 0.11, 0);
  body.rotation.z = 0.03;
  part(bale, UNIT_BOX_GEO, SACK_PATCH, 0.045, 0.115, 0.128, 0.03, 0, 0.12)
    .scale.set(0.13, 0.09, 0.018);
  for (const x of [-0.085, 0.085]) {
    part(bale, UNIT_BOX_GEO, ROPE, x, 0.11, 0, 0.03, 0, 0.04)
      .scale.set(0.026, 0.235, 0.265);
  }
  part(bale, UNIT_BOX_GEO, WOOD_DARK, 0.02, 0.225, 0, 0, 0, 0.14).scale.set(0.22, 0.022, 0.04);
  bale.scale.setScalar(scale);
  return bale;
}

function makeHullGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.20, 0.22);
  shape.lineTo(-0.17, 0.10);
  shape.lineTo(-0.08, 0.0);
  shape.lineTo(0.08, 0.0);
  shape.lineTo(0.17, 0.10);
  shape.lineTo(0.20, 0.22);
  shape.lineTo(0.16, 0.22);
  shape.lineTo(0.13, 0.13);
  shape.lineTo(0.06, 0.045);
  shape.lineTo(-0.06, 0.045);
  shape.lineTo(-0.13, 0.13);
  shape.lineTo(-0.16, 0.22);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1.0, steps: 10, bevelEnabled: false, curveSegments: 1
  });
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const t = clamp01(position.getZ(i));
    const width = t < 0.45
      ? 0.56 + 0.44 * Math.sin((t / 0.45) * HALF_PI)
      : Math.max(0.04, Math.cos(((t - 0.45) / 0.55) * HALF_PI));
    const lift = 0.055 * (1 - Math.sin(Math.PI * t));
    position.setX(i, position.getX(i) * width);
    position.setY(i, position.getY(i) + lift);
  }
  geometry.translate(0, 0, -0.5);
  geometry.computeVertexNormals();
  return geometry;
}

/** Width factor of the skiff hull at t = 0 (stern) .. 1 (bow). */
function hullWidthAt(t: number): number {
  return t < 0.45
    ? 0.56 + 0.44 * Math.sin((t / 0.45) * HALF_PI)
    : Math.max(0.04, Math.cos(((t - 0.45) / 0.55) * HALF_PI));
}

const HULL_GEOMETRY = makeHullGeometry();
const CHUNK_GEO = new THREE.DodecahedronGeometry(0.05, 0);
const SIGN_INGOT_GEO = new RoundedBoxGeometry(0.105, 0.038, 0.068, 2, 0.01);
const SIGN_BLOCK_GEO = new RoundedBoxGeometry(0.085, 0.07, 0.06, 2, 0.012);
const COUNTER_BLOCK_GEO = new RoundedBoxGeometry(0.095, 0.065, 0.08, 2, 0.014);
const COUNTER_INGOT_GEO = new RoundedBoxGeometry(0.14, 0.038, 0.075, 2, 0.012);
const BARREL_BODY_GEO = new THREE.CylinderGeometry(0.052, 0.058, 0.13, 10);

/** Flat-ish resource emblem for the hanging deal sign, readable from both faces. */
function makeSignIcon(resource: ResourceType): THREE.Group {
  const icon = new THREE.Group();
  if (resource === ResourceType.Doubloons) {
    const coins: readonly (readonly [number, number, number, THREE.Material])[] = [
      [-0.022, -0.018, -0.22, GOLD],
      [0.024, 0.016, 0.3, GOLD_DARK],
      [-0.002, 0.034, 0.08, GOLD]
    ];
    for (let i = 0; i < coins.length; i++) {
      const coin = part(
        icon, COIN_GEO, coins[i][3], coins[i][0], coins[i][1], 0,
        HALF_PI, 0, coins[i][2]
      );
      // The geometry axis becomes Z after the quarter turn; stretch it through the board.
      coin.scale.set(1.2, 3.1, 1.2);
    }
  } else if (resource === ResourceType.Coal) {
    const chunks: readonly (readonly [number, number, number, number, number, number, THREE.Material])[] = [
      [-0.026, -0.018, 0.004, 0.86, 0.76, 0.66, SIGN_COAL],
      [0.027, -0.014, -0.002, 0.8, 0.72, 0.64, SIGN_COAL_LIGHT],
      [0.0, 0.031, 0.002, 0.72, 0.68, 0.62, SIGN_COAL]
    ];
    for (const [x, y, z, sx, sy, sz, material] of chunks) {
      part(icon, CHUNK_GEO, material, x, y, z).scale.set(sx, sy, sz);
    }
  } else if (resource === ResourceType.Iron) {
    part(icon, SIGN_INGOT_GEO, STEEL, -0.012, -0.022, 0, 0, 0, 0.03);
    part(icon, SIGN_INGOT_GEO, IRON_LIGHT, 0.019, 0.022, 0, 0, 0, -0.04);
  } else if (resource === ResourceType.Granite) {
    part(icon, SIGN_BLOCK_GEO, SIGN_GRANITE, -0.024, -0.02, 0, 0, 0, 0.1);
    part(icon, SIGN_BLOCK_GEO, SLATE_LIGHT, 0.026, 0.022, 0, 0, 0, -0.12);
  } else if (resource === ResourceType.Rum) {
    part(icon, BARREL_BODY_GEO, RUM_BARREL, 0, 0, 0, 0.03, 0, 0.04);
    for (const y of [-0.043, 0.043]) {
      part(icon, SMALL_CYLINDER_GEO, IRON_LIGHT, 0, y, 0, 0.02, 0, -0.04)
        .scale.set(0.061, 0.014, 0.061);
    }
    part(icon, UNIT_BOX_GEO, RUM, 0, 0.002, 0.056).scale.set(0.032, 0.032, 0.024);
    part(icon, SMALL_CYLINDER_GEO, WOOD_DARK, 0, 0.067, 0).scale.set(0.048, 0.012, 0.048);
  } else {
    addBox(icon, WOOD_PALE, 0, 0, 0, 0.085, 0.085, 0.06);
  }
  return icon;
}

/** Small physical goods pile placed on the counter; origin sits on the countertop. */
function makeCounterProp(resource: ResourceType, index: number): THREE.Group {
  const prop = new THREE.Group();
  if (resource === ResourceType.Doubloons) {
    const count = 2 + (index % 2);
    for (let i = 0; i < count; i++) {
      const coin = part(
        prop, COIN_GEO, i % 2 === 0 ? GOLD : GOLD_DARK,
        -0.014 + i * 0.012, 0.007 + i * 0.018, (i % 2) * 0.012 - 0.006,
        (i % 2) * 0.06, i * 0.7, 0
      );
      coin.scale.setScalar(0.72);
    }
  } else if (resource === ResourceType.Coal) {
    const chunks: readonly (readonly [number, number, number, number, THREE.Material])[] = [
      [-0.022, 0.022, -0.006, 0.54, CHARCOAL],
      [0.024, 0.021, 0.012, 0.5, CHARCOAL_LIGHT],
      [0.0, 0.052, -0.004, 0.44, CHARCOAL]
    ];
    for (const [x, y, z, size, material] of chunks) {
      part(prop, CHUNK_GEO, material, x, y, z, index * 0.4, index * 0.7, 0)
        .scale.setScalar(size);
    }
  } else if (resource === ResourceType.Iron) {
    part(prop, COUNTER_INGOT_GEO, STEEL, -0.008, 0.014, 0.008, 0, 0.08, 0.02)
      .scale.set(0.68, 0.75, 0.75);
    part(prop, COUNTER_INGOT_GEO, IRON_LIGHT, 0.012, 0.045, -0.006, 0, -0.15, -0.05)
      .scale.set(0.68, 0.75, 0.75);
  } else if (resource === ResourceType.Granite) {
    part(prop, COUNTER_BLOCK_GEO, SLATE, -0.02, 0.024, 0.008, 0, 0.15, 0.06)
      .scale.set(0.72, 0.72, 0.72);
    part(prop, COUNTER_BLOCK_GEO, SLATE_LIGHT, 0.022, 0.024, -0.012, 0, -0.25, -0.04)
      .scale.set(0.66, 0.68, 0.72);
  } else if (resource === ResourceType.Rum) {
    const barrel = makeBarrel(true);
    barrel.scale.setScalar(0.27);
    barrel.rotation.y = 0.4 + index * 1.3;
    prop.add(barrel);
  } else {
    const parcel = makeCrate();
    parcel.scale.setScalar(0.25);
    prop.add(parcel);
  }
  return prop;
}

interface FlagStrip {
  readonly pivot: THREE.Group;
  readonly index: number;
}

interface CargoSlot {
  readonly group: THREE.Group;
}

/**
 * Trading pier: one harbor house on lashed stilts with an attached counter,
 * crane and staff landing, a giant black Jolly Roger, a moored skiff and a
 * swinging amber lantern. A port clerk works the counter while a crane operator
 * turns the winch; when the pier idles the crew leaves by the double door, the
 * countertop empties and the crane and strongbox freeze. Input bales and output
 * parcels follow the real building buffer fills.
 */
export class TradingPierModel implements BuildingModel {
  public readonly root = new THREE.Group();

  private readonly boardwalkRoot = new THREE.Group();
  private boardwalkCells = 0;
  private readonly lanternPivot = new THREE.Group();
  private readonly lanternCoreMaterial = new THREE.MeshStandardMaterial({
    color: 0xffca6a, emissive: 0xff8a1f, emissiveIntensity: 1.15, roughness: 0.5, flatShading: true
  });
  private readonly lanternHaloMaterial = new THREE.MeshBasicMaterial({
    color: 0xffb347, transparent: true, opacity: 0.14, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false
  });

  private readonly flagStrips: FlagStrip[] = [];
  private readonly houseRoot = new THREE.Group();
  private readonly clerkRig: PierPirateRig = createPortClerkRig();
  private readonly operatorRig: PierPirateRig = createCraneOperatorRig();
  private readonly winchWheel = new THREE.Group();
  private readonly winchRopeRoll = new THREE.Group();
  private readonly dealSignPivot = new THREE.Group();
  private crewDoorBack = new THREE.Group();
  private crewDoorFront = new THREE.Group();
  private readonly counterChestLid = new THREE.Group();
  private readonly counterGiveRoot = new THREE.Group();
  private readonly counterReceiveRoot = new THREE.Group();
  private readonly signGiveRoot = new THREE.Group();
  private readonly signReceiveRoot = new THREE.Group();
  private readonly counterFurnitureRoot = new THREE.Group();
  private readonly counterCoins = new DoubloonPile(4);
  private counterGiveCount = 0;
  private counterReceiveCount = 0;
  private counterCoinCount = 0;
  private readonly counterGiveItems: THREE.Object3D[] = [];
  private readonly counterReceiveItems: THREE.Object3D[] = [];
  private readonly craneSlew = new THREE.Group();
  private readonly hoistPivot = new THREE.Group();
  private readonly hoistRope = new THREE.Mesh(ROUND_GEO, ROPE);
  private readonly craneBale = new THREE.Group();
  private readonly ripples: THREE.Mesh[] = [];
  private readonly inputItems: CargoSlot[] = [];
  private readonly outputItems: CargoSlot[] = [];

  private lastTime: number | null = null;
  private activity = 0;
  private cranePhase = 0;
  private counterGiveResource: ResourceType | null = null;
  private counterReceiveResource: ResourceType | null = null;
  private workingRequested = false;
  private shiftProgress = 1;
  private shiftOldVisible = false;
  private shiftNewVisible = false;
  private crewVisible = true;

  public constructor() {
    this.addDeckAndStilts();
    this.root.add(this.boardwalkRoot);
    this.setBoardwalkCells(BOARDWALK_DEFAULT_CELLS);
    this.addHarborHouse();
    this.addStaffLanding();
    this.addMastAndFlag();
    this.addCrane();
    this.addSkiff();
    this.addCargoAndClutter();
    this.addLantern();

    enableShadows(this.root);
    for (const animated of [
      this.dealSignPivot, this.counterChestLid, this.craneSlew, this.lanternPivot,
      this.crewDoorBack, this.crewDoorFront, this.clerkRig.root, this.operatorRig.root,
      this.winchWheel, this.winchRopeRoll
    ]) {
      disableShadows(animated);
    }
    for (const indicator of [
      this.counterFurnitureRoot, this.counterGiveRoot, this.counterReceiveRoot,
      this.counterCoins.root
    ]) {
      disableShadows(indicator);
    }
    for (const strip of this.flagStrips) disableShadows(strip.pivot);
    for (const ripple of this.ripples) disableShadows(ripple);
    for (const item of [...this.inputItems, ...this.outputItems]) disableShadows(item.group);
    this.animate(0, false);
  }

  private addDeckAndStilts(): void {
    const deck = new THREE.Group();
    addCrookedDeck(deck, 15, WOOD, WOOD_PALE, 2.76, 2.58);
    deck.position.set(0, DECK_GROUP_Y, -0.06);
    this.root.add(deck);

    // Dark framing around the crooked deck and along its edge.
    addBox(this.root, WOOD_DARK, 0, DECK_GROUP_Y + 0.022, 1.2, 2.82, 0.07, 0.1, 0, 0.01, 0.012);
    addBox(this.root, WOOD_DARK, 0, DECK_GROUP_Y + 0.022, -1.32, 2.78, 0.07, 0.1, 0, -0.008, -0.01);
    addBox(this.root, TAR_WOOD, -1.39, DECK_GROUP_Y + 0.025, -0.05, 0.1, 0.075, 2.56, 0.01, 0, 0.012);
    addBox(this.root, WOOD_DARK, 1.39, DECK_GROUP_Y + 0.025, -0.05, 0.1, 0.075, 2.6, -0.01, 0, -0.012);

    // Uneven stilts with tarred waterline bands and rope lashings.
    const stilts: readonly (readonly [number, number, number, number, number])[] = [
      [-1.3, -1.22, -1.22, -1.27, 0.067],
      [1.29, -1.24, 1.23, -1.2, 0.062],
      [-1.31, 0.02, -1.23, 0.06, 0.064],
      [1.31, 0.0, 1.22, 0.04, 0.058],
      [-1.29, 1.14, -1.24, 1.1, 0.06],
      [1.3, 1.12, 1.22, 1.15, 0.056],
      [-0.44, -1.25, -0.4, -1.23, 0.052],
      [0.42, -1.26, 0.38, -1.22, 0.05],
      [-0.45, 1.14, -0.42, 1.1, 0.05],
      [0.44, 1.15, 0.48, 1.1, 0.048]
    ];
    for (let i = 0; i < stilts.length; i++) {
      const [gx, gz, tx, tz, radius] = stilts[i];
      // Stilts run down into the sea below the waterline instead of resting on sand.
      const base = new THREE.Vector3(gx, STILT_BOTTOM_Y, gz);
      const top = new THREE.Vector3(tx, DECK_GROUP_Y + 0.035, tz);
      addPole(this.root, base, top, radius, i % 2 === 0 ? WOOD_DARK : TAR_WOOD);
      addLashing(this.root, base, top, 0.62, radius + 0.012);
      addLashing(this.root, base, top, 0.91, radius + 0.011);
    }

    // Diagonal braces between outer rows of stilts.
    addBeam(this.root, new THREE.Vector3(-1.3, 0.02, -1.22), new THREE.Vector3(-1.25, 0.4, -0.86), 0.045, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(1.3, 0.03, -1.23), new THREE.Vector3(1.25, 0.4, -0.86), 0.04, WOOD);
    addBeam(this.root, new THREE.Vector3(-1.3, 0.02, 1.14), new THREE.Vector3(-1.24, 0.4, 0.8), 0.045, WOOD);
    addBeam(this.root, new THREE.Vector3(1.3, 0.03, 1.12), new THREE.Vector3(1.25, 0.4, 0.8), 0.04, WOOD_DARK);
  }

  /**
   * Builds the crooked plank walkway from the south deck edge across the sea to
   * the shore cell. `cells` is the boardwalk corridor length in grid cells,
   * including the landing cell: the landing centre sits at z = cells + 1.
   */
  private rebuildBoardwalk(cells: number): void {
    this.boardwalkRoot.clear();
    const startZ = 1.13;
    const landingZ = FOOTPRINT_FRONT_Z + (cells - 0.5);
    const waterEndZ = FOOTPRINT_FRONT_Z + (cells - 1);
    const span = landingZ - startZ;
    const startSurface = WALK_Y + 0.004;
    const endSurface = 0.032;
    const slope = (endSurface - startSurface) / span;
    const surfaceY = (z: number): number => startSurface + slope * (z - startZ);
    const slopeAngle = Math.atan(-slope);
    const boardMaterials: readonly THREE.Material[] = [WOOD, WOOD_PALE, WOOD, WOOD_DARK, WOOD_PALE, WOOD];

    // Front threshold and under-deck stringers.
    addBox(this.boardwalkRoot, WOOD_DARK, 0, WALK_Y - 0.09, 1.17, 0.96, 0.075, 0.1, 0, 0.015, 0.012);
    for (const side of [-1, 1]) {
      addBeam(
        this.boardwalkRoot,
        new THREE.Vector3(side * 0.35, surfaceY(startZ) - 0.073, startZ - 0.02),
        new THREE.Vector3(side * 0.35, surfaceY(landingZ) - 0.045, landingZ + 0.03),
        0.058, WOOD_DARK
      );
      addBeam(
        this.boardwalkRoot,
        new THREE.Vector3(side * 0.435, surfaceY(startZ) + 0.035, startZ),
        new THREE.Vector3(side * 0.435, surfaceY(landingZ) + 0.035, landingZ + 0.04),
        0.042, WOOD
      );
    }
    const joistCount = Math.max(3, Math.ceil(span / 0.52));
    for (let i = 0; i <= joistCount; i++) {
      const z = startZ + (span * i) / joistCount;
      addBox(
        this.boardwalkRoot, WOOD_DARK, 0, surfaceY(z) - 0.088, z,
        0.92, 0.042, 0.055, slopeAngle, 0.01 * ((i % 3) - 1), 0.01
      );
    }

    // Crooked crosswise planks, some split by a gap like the main deck.
    const boardCount = Math.max(8, Math.ceil(span / 0.155));
    const pitch = span / boardCount;
    const thickness = 0.043;
    for (let i = 0; i < boardCount; i++) {
      const z = startZ + (i + 0.5) * pitch;
      const y = surfaceY(z) - thickness * 0.5;
      const width = 0.87 + ((i * 7) % 5 - 2) * 0.013;
      const depth = pitch * (0.8 + ((i * 3) % 3) * 0.025);
      const x = ((i % 3) - 1) * 0.02;
      const material = boardMaterials[i % boardMaterials.length];
      const rx = slopeAngle + ((i % 2) * 2 - 1) * 0.014;
      const ry = ((i % 4) - 1.5) * 0.014;
      const rz = ((i % 3) - 1) * 0.016;
      if (i % 6 === 2) {
        const gap = 0.055;
        const half = (width - gap) * 0.5;
        part(this.boardwalkRoot, UNIT_BOX_GEO, material, x - gap * 0.5 - half * 0.5, y, z, rx, ry, rz)
          .scale.set(half, thickness, depth);
        part(this.boardwalkRoot, UNIT_BOX_GEO, boardMaterials[(i + 2) % boardMaterials.length],
          x + gap * 0.5 + half * 0.5, y - 0.004, z + 0.008, -rx, -ry, -rz)
          .scale.set(half * 0.97, thickness, depth);
      } else {
        part(this.boardwalkRoot, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz)
          .scale.set(width, thickness, depth);
      }
    }

    // Stilts under the water span of the boardwalk, continuing below the waterline.
    let postRow = 0;
    for (let pz = 1.72; pz <= waterEndZ - 0.06; pz += 0.78, postRow++) {
      const topY = surfaceY(pz) - 0.088;
      for (const side of [-1, 1]) {
        const radius = 0.042 + ((postRow + side + 2) % 3) * 0.004;
        const base = new THREE.Vector3(
          side * 0.37 + ((postRow % 3) - 1) * 0.016,
          STILT_BOTTOM_Y,
          pz + (side > 0 ? 0.018 : -0.015)
        );
        const top = new THREE.Vector3(side * 0.34, topY, pz);
        addPole(this.boardwalkRoot, base, top, radius, (postRow + side) % 2 === 0 ? WOOD_DARK : TAR_WOOD);
        addLashing(this.boardwalkRoot, base, top, 0.56, radius + 0.009);
        addLashing(this.boardwalkRoot, base, top, 0.87, radius + 0.009);
      }
      addBox(
        this.boardwalkRoot, WOOD_DARK, 0, topY - 0.05, pz,
        0.86, 0.055, 0.06, 0.012 * ((postRow % 2) * 2 - 1), 0.015 * postRow, 0.012
      );
      if (postRow % 2 === 1) {
        addBeam(
          this.boardwalkRoot,
          new THREE.Vector3(-0.35, WATER_LOCAL_Y - 0.11, pz),
          new THREE.Vector3(0.34, topY - 0.03, pz),
          0.036, WOOD
        );
      }
    }

    // Short rail posts with sagging-ish rope lines along both edges.
    const railStart = startZ + 0.12;
    const railEnd = landingZ - 0.3;
    const railPairs = Math.max(2, Math.ceil((railEnd - railStart) / 1.05) + 1);
    let prevLeft: THREE.Vector3 | null = null;
    let prevRight: THREE.Vector3 | null = null;
    let firstLeftTop: THREE.Vector3 | null = null;
    for (let p = 0; p < railPairs; p++) {
      const z = railStart + ((railEnd - railStart) * p) / (railPairs - 1);
      const baseY = surfaceY(z);
      for (const side of [-1, 1]) {
        const x = side * 0.455 + ((p % 3) - 1) * 0.008;
        const lean = ((p + (side > 0 ? 1 : 0)) % 3 - 1) * 0.028;
        const base = new THREE.Vector3(x, baseY - 0.015, z);
        const top = new THREE.Vector3(x + lean, baseY + 0.32 + (p % 2) * 0.025, z + 0.012);
        addPole(this.boardwalkRoot, base, top, 0.033, side < 0 ? WOOD_DARK : WOOD);
        const ropeTop = new THREE.Vector3(top.x, top.y - 0.035, top.z);
        const previous = side < 0 ? prevLeft : prevRight;
        if (previous !== null) {
          addRope(this.boardwalkRoot, previous, ropeTop, 0.011, ROPE);
          addRope(
            this.boardwalkRoot,
            new THREE.Vector3(previous.x, previous.y - 0.115, previous.z),
            new THREE.Vector3(ropeTop.x, ropeTop.y - 0.115, ropeTop.z),
            0.01, ROPE
          );
        }
        if (side < 0) {
          prevLeft = ropeTop;
          if (firstLeftTop === null) firstLeftTop = ropeTop;
        } else {
          prevRight = ropeTop;
        }
      }
    }
    if (firstLeftTop !== null) {
      // Ragged red warning pennant on the first rail post near the deck.
      const px = firstLeftTop.x;
      const py = firstLeftTop.y + 0.02;
      const pz = firstLeftTop.z;
      part(this.boardwalkRoot, UNIT_BOX_GEO, SCARLET, px - 0.085, py, pz, 0, 0.1, -0.11)
        .scale.set(0.15, 0.095, 0.017);
      part(this.boardwalkRoot, UNIT_BOX_GEO, SCARLET, px - 0.165, py - 0.035, pz, 0, 0.15, -0.28)
        .scale.set(0.075, 0.06, 0.015);
    }

    // Shore landing boards sit on the land cell and meet the beach smoothly.
    addBox(this.boardwalkRoot, WOOD, 0, 0.032, landingZ + 0.02, 0.95, 0.055, 0.16, 0, 0.02, 0.012);
    addBox(this.boardwalkRoot, WOOD_DARK, 0, 0.064, landingZ - 0.08, 0.93, 0.04, 0.075, 0.012, -0.02, -0.015);
    addBox(this.boardwalkRoot, WOOD_PALE, 0.09, 0.036, landingZ + 0.16, 0.72, 0.04, 0.11, 0, 0.04, 0.025);
    enableShadows(this.boardwalkRoot);
  }

  /**
   * One harbor house: the tarred shack, its open serving hatch with the attached
   * counter, the deep roof that continues over the counter, the hanging deal sign
   * and the port clerk working behind the counter. The crane and winch tie into
   * the right wall, so the whole pier reads as a single timber building.
   */
  private addHarborHouse(): void {
    const house = this.houseRoot;
    house.position.set(HOUSE_X, WALK_Y, HOUSE_Z);
    house.rotation.y = 0.022;
    this.root.add(house);

    const rowY = [0.11, 0.26, 0.41, 0.56, 0.71];
    addBox(house, WOOD_DARK, 0, 0.03, 0.04, 1.34, 0.06, 0.98, 0, 0, 0.012);

    // Tarred back wall and side walls; the front is split into two narrow jambs.
    for (let row = 0; row < rowY.length; row++) {
      addBox(
        house, row % 2 === 0 ? TAR_WOOD : WOOD_DARK, 0.01, rowY[row], -0.415,
        1.26, 0.135, 0.055, 0, 0.008 * (row % 2), 0.012 * ((row % 3) - 1)
      );
      addBox(
        house, row % 2 === 0 ? WOOD_DARK : TAR_WOOD, -0.625, rowY[row], 0.01,
        0.055, 0.135, 0.86, 0.012 * ((row % 2) * 2 - 1), 0, 0.01
      );
      addBox(
        house, row % 2 === 0 ? TAR_WOOD : WOOD, 0.625, rowY[row], 0.01,
        0.055, 0.135, 0.86, 0, 0, -0.012
      );
      for (const side of [-1, 1]) {
        addBox(
          house, (row + (side > 0 ? 1 : 0)) % 2 === 0 ? WOOD_DARK : WOOD,
          side * 0.535, rowY[row], 0.44, 0.21, 0.135, 0.055,
          0, 0, side * 0.012 + 0.01 * (row % 2)
        );
      }
    }
    // Low front sill only: the hatch stays fully open to the eave so the clerk is visible.
    addBox(house, WOOD_DARK, 0, 0.062, 0.445, 1.28, 0.05, 0.085, 0, 0, 0.012);
    addBox(house, WOOD_DARK, -0.6, 0.765, 0.44, 0.11, 0.085, 0.09, 0, 0, 0.02);
    addBox(house, WOOD_DARK, 0.6, 0.765, 0.44, 0.11, 0.085, 0.09, 0, 0, -0.02);
    for (const [x, z, tilt] of [
      [-0.63, -0.42, 0.03], [-0.63, 0.43, -0.025], [0.63, -0.42, -0.02], [0.63, 0.43, 0.025]
    ] as const) {
      addBox(house, WOOD_DARK, x, 0.43, z, 0.07, 0.8, 0.075, 0, 0, tilt);
    }

    // Warm interior backdrop with shelves, bottles and a ledger crate.
    addBox(house, INTERIOR_GLOW, 0, 0.42, -0.38, 1.08, 0.62, 0.018);
    for (const y of [0.43, 0.58]) {
      addBox(house, WOOD, -0.04, y, -0.322, 0.96, 0.034, 0.125, 0, 0, 0.012);
      for (let i = 0; i < 7; i++) {
        const bx = -0.43 + i * 0.122 + (i % 2) * 0.016;
        if (i === 4) {
          addBox(house, WOOD_PALE, bx, y + 0.07, -0.322, 0.12, 0.1, 0.095, 0, 0.08, 0.04);
          addBox(house, TAR_WOOD, bx, y + 0.122, -0.322, 0.123, 0.012, 0.08, 0, 0.08, 0.04);
          continue;
        }
        const material = i % 3 === 0 ? GLASS_GREEN : i % 3 === 1 ? RUM : TURQUOISE;
        const bottle = part(
          house, SMALL_CYLINDER_GEO, material, bx, y + 0.078, -0.322, 0.04 * (i % 2), 0,
          i % 2 === 0 ? 0.08 : -0.06
        );
        bottle.scale.set(0.025 + (i % 2) * 0.007, 0.09 + (i % 3) * 0.018, 0.025 + (i % 2) * 0.007);
        part(house, SMALL_CYLINDER_GEO, ROPE, bx, y + 0.127, -0.322)
          .scale.set(0.013, 0.026, 0.013);
      }
    }

    // Small warm window on the rear half of the left wall.
    const windowZ = -0.16;
    addBox(house, WINDOW_GLOW, -0.663, 0.49, windowZ, 0.022, 0.23, 0.25);
    addBox(house, WOOD_DARK, -0.672, 0.618, windowZ, 0.048, 0.04, 0.32, 0, 0, 0.025);
    addBox(house, WOOD_DARK, -0.672, 0.362, windowZ, 0.048, 0.04, 0.32, 0, 0, -0.02);
    for (const z of [windowZ - 0.155, windowZ + 0.155]) {
      addBox(house, WOOD_DARK, -0.672, 0.49, z, 0.048, 0.29, 0.04, 0, 0, 0.03);
    }
    addBox(house, WOOD_DARK, -0.677, 0.49, windowZ, 0.042, 0.022, 0.27, 0, 0, 0.02);
    addBox(house, WOOD_DARK, -0.677, 0.49, windowZ, 0.042, 0.26, 0.022, 0, 0, -0.015);

    // Double staff door on the front half of the left wall. The dark recess sits
    // just proud of the planking; both leaves swing outward when the crew enters
    // or leaves at the start and end of a shift.
    addBox(house, DOORWAY_DARK, -0.658, 0.35, 0.245, 0.014, 0.58, 0.285);
    addBox(house, WOOD_DARK, -0.672, 0.365, 0.082, 0.1, 0.66, 0.05, 0, 0, 0.018);
    addBox(house, WOOD_DARK, -0.672, 0.365, 0.408, 0.1, 0.66, 0.05, 0, 0, -0.018);
    addBox(house, WOOD_DARK, -0.674, 0.665, 0.245, 0.1, 0.06, 0.365, 0, 0, 0.012);
    const buildCrewDoorLeaf = (hingeZ: number, dir: number, handle: boolean): THREE.Group => {
      const leaf = new THREE.Group();
      leaf.position.set(-0.672, 0.06, hingeZ);
      house.add(leaf);
      for (let k = 0; k < 2; k++) {
        const zc = dir * (0.037 + k * 0.071);
        addBox(
          leaf, k === 0 ? WOOD_PALE : WOOD, 0, 0.285, zc, 0.04, 0.565, 0.067,
          0, 0, (k === 0 ? 1 : -1) * 0.012
        );
      }
      for (const y of [0.15, 0.43]) {
        addBox(leaf, IRON, -0.027, y, dir * 0.07, 0.02, 0.034, 0.132, 0, 0, 0.015);
      }
      addBox(leaf, TAR_WOOD, -0.024, 0.29, dir * 0.07, 0.018, 0.034, 0.24, dir * 0.58, 0, 0);
      if (handle) {
        part(leaf, new THREE.SphereGeometry(0.022, 6, 5), GOLD_DARK, -0.041, 0.29, dir * 0.108);
        part(leaf, new THREE.TorusGeometry(0.026, 0.009, 5, 8), GOLD_DARK, -0.043, 0.248, dir * 0.108, 0, HALF_PI, 0);
      }
      return leaf;
    };
    this.crewDoorBack = buildCrewDoorLeaf(0.105, 1, false);
    this.crewDoorFront = buildCrewDoorLeaf(0.385, -1, true);

    // Patched gable roof over the house body; the counter is built out under the
    // open eave so the port clerk stays visible from the island camera.
    const roof = makeGableRoof(1.49, 1.1, 0.36, 0.07, TAR_ROOF, TAR_GABLE, WOOD_DARK);
    roof.position.set(0, 0.74, 0.03);
    roof.rotation.z = -0.04;
    roof.rotation.y = 0.018;
    house.add(roof);
    const slope = Math.atan2(0.36, 0.55);
    const roofPatches: readonly (readonly [number, number, number, number, number, THREE.Material])[] = [
      [-0.38, 0.22, 0.27, 0.25, 0.22, SAIL_PATCH],
      [0.3, 0.23, 0.24, 0.22, 0.2, SACK_PATCH],
      [-0.03, 0.11, 0.44, 0.2, 0.12, CANVAS_DARK],
      [0.43, 0.28, 0.15, 0.17, 0.14, SAIL_PATCH],
      [-0.2, 0.2, -0.3, 0.24, 0.18, SACK_PATCH]
    ];
    for (let i = 0; i < roofPatches.length; i++) {
      const [x, y, z, w, d, material] = roofPatches[i];
      part(
        roof, UNIT_BOX_GEO, material, x, y, z,
        z > 0 ? slope + 0.03 : -slope - 0.03, 0.04 * (i % 2 === 0 ? 1 : -1), 0.025
      ).scale.set(w, 0.026, d);
    }
    addBox(roof, WOOD_DARK, 0.04, 0.39, 0.12, 0.34, 0.036, 0.1, 0.03, -0.08, 0.04);
    // Crooked ridge cap patches and a short canvas valance under the front eave.
    addBox(roof, WOOD_PALE, -0.5, 0.385, 0.0, 0.2, 0.035, 0.11, 0, 0.04, -0.04);
    addBox(roof, TAR_WOOD, 0.55, 0.375, 0.02, 0.22, 0.035, 0.1, 0, -0.05, 0.03);
    for (let i = 0; i < 6; i++) {
      if (i === 3) continue;
      const x = -0.47 + i * 0.185;
      part(
        house, UNIT_BOX_GEO, i % 2 === 0 ? CANVAS : CANVAS_DARK,
        x, 0.716, 0.575, 0.02, 0.03, i % 2 === 0 ? 0.04 : -0.05
      ).scale.set(0.18, 0.085 - (i % 2) * 0.016, 0.022);
    }

    // Counter built straight into the serving hatch.
    addBox(house, WOOD_DARK, 0, 0.035, 0.72, 1.24, 0.07, 0.54, 0, 0.008, 0.012);
    const frontPlanks: readonly (readonly [number, number, THREE.Material, number])[] = [
      [0.105, 0.09, TAR_WOOD, -0.012],
      [0.2, 0.095, WOOD, 0.014],
      [0.295, 0.085, WOOD_PALE, -0.01]
    ];
    for (let i = 0; i < frontPlanks.length; i++) {
      const [y, height, material, rz] = frontPlanks[i];
      addBox(house, material, 0.0, y, 0.945, 1.12, height, 0.035, 0, 0.006 * i, rz);
    }
    for (const side of [-1, 1]) {
      addBox(
        house, side < 0 ? WOOD : TAR_WOOD, side * 0.585, 0.21, 0.72,
        0.065, 0.35, 0.5, 0.012, 0, side * 0.014
      );
      addBox(house, WOOD_DARK, side * 0.608, 0.215, 0.94, 0.07, 0.35, 0.075, 0, 0, side * 0.018);
    }
    addBox(house, WOOD_PALE, 0, 0.357, 0.72, 1.27, 0.06, 0.57, 0.008, 0.01, -0.015);
    addBox(house, WOOD_DARK, 0, 0.326, 0.995, 1.2, 0.03, 0.035, 0, 0, 0.008);
    addBox(house, WOOD_PALE, -0.18, 0.255, 0.952, 0.36, 0.112, 0.03, 0, 0, -0.015);
    part(house, new THREE.SphereGeometry(0.024, 6, 5), GOLD_DARK, -0.18, 0.255, 0.975);

    // Open ledger and inkwell on the countertop, right under the clerk's quill.
    house.add(this.counterFurnitureRoot);
    const ledger = new THREE.Group();
    ledger.position.set(0.24, 0.39, 0.52);
    ledger.rotation.y = -0.05;
    this.counterFurnitureRoot.add(ledger);
    addBox(ledger, LEATHER, 0, 0.008, 0, 0.25, 0.018, 0.17, 0, 0, 0.01);
    for (const side of [-1, 1]) {
      const page = part(ledger, UNIT_BOX_GEO, BONE, side * 0.058, 0.026, 0, 0, 0, side * -0.07);
      page.scale.set(0.108, 0.02, 0.15);
      for (let line = 0; line < 3; line++) {
        addBox(
          ledger, SACK_PATCH, side * 0.06, 0.038, 0.038 - line * 0.038,
          0.072, 0.004, 0.007, 0, 0, side * -0.07
        );
      }
    }
    addBox(ledger, GOLD_DARK, 0, 0.036, 0, 0.012, 0.008, 0.155);
    part(this.counterFurnitureRoot, SMALL_CYLINDER_GEO, CLERK_INK_BOTTLE, 0.4, 0.415, 0.52)
      .scale.set(0.032, 0.06, 0.032);
    part(this.counterFurnitureRoot, SMALL_CYLINDER_GEO, WOOD_DARK, 0.4, 0.451, 0.52)
      .scale.set(0.018, 0.018, 0.018);

    // Hanging deal sign on a raised bracket over the far-left of the counter;
    // perspective keeps the port clerk (just behind it) visible to its right.
    const signX = -0.28;
    for (const side of [-1, 1]) {
      const bx = signX + side * 0.275;
      addBeam(
        house, new THREE.Vector3(bx, 0.76, 0.56),
        new THREE.Vector3(bx, 0.955, 0.92), 0.036, COPPER_DARK
      );
      addBeam(
        house, new THREE.Vector3(bx, 0.77, 0.78),
        new THREE.Vector3(bx, 0.94, 0.9), 0.024, WOOD_DARK
      );
    }
    addBeam(
      house, new THREE.Vector3(signX - 0.31, 0.958, 0.92),
      new THREE.Vector3(signX + 0.31, 0.958, 0.92), 0.036, WOOD_DARK
    );
    this.dealSignPivot.position.set(signX, 0.955, 0.92);
    house.add(this.dealSignPivot);
    addRope(this.dealSignPivot, new THREE.Vector3(-0.18, 0, 0), new THREE.Vector3(-0.18, -0.06, 0), 0.01, ROPE);
    addRope(this.dealSignPivot, new THREE.Vector3(0.18, 0, 0), new THREE.Vector3(0.18, -0.06, 0), 0.01, ROPE);
    part(this.dealSignPivot, new THREE.TorusGeometry(0.028, 0.009, 5, 9), GOLD_DARK, 0, 0, 0);
    part(this.dealSignPivot, new RoundedBoxGeometry(0.56, 0.3, 0.024, 2, 0.025), WOOD_DARK, 0, -0.2, 0);
    for (const side of [-1, 1]) {
      part(
        this.dealSignPivot, new RoundedBoxGeometry(0.49, 0.23, 0.01, 2, 0.018),
        SIGN_BOARD, 0, -0.2, side * 0.019
      );
      for (const x of [-0.255, 0.255]) {
        for (const y of [-0.32, -0.08]) {
          part(this.dealSignPivot, new THREE.SphereGeometry(0.014, 6, 4), GOLD_DARK, x, y, side * 0.025);
        }
      }
    }
    addBox(this.dealSignPivot, GOLD, -0.014, -0.2, 0, 0.056, 0.022, 0.064);
    part(
      this.dealSignPivot, new THREE.ConeGeometry(0.034, 0.055, 4), GOLD,
      0.034, -0.2, 0, 0, 0, -HALF_PI
    );
    this.signGiveRoot.position.set(-0.145, -0.2, 0);
    this.signReceiveRoot.position.set(0.145, -0.2, 0);
    this.signGiveRoot.scale.setScalar(1.08);
    this.signReceiveRoot.scale.setScalar(1.08);
    this.dealSignPivot.add(this.signGiveRoot, this.signReceiveRoot);

    // Goods displays and strongbox on the countertop.
    this.counterGiveRoot.position.set(-0.38, COUNTER_TOP + 0.004, 0.8);
    this.counterReceiveRoot.position.set(0.38, COUNTER_TOP + 0.004, 0.8);
    this.counterFurnitureRoot.add(this.counterGiveRoot, this.counterReceiveRoot);

    const chest = new THREE.Group();
    chest.position.set(-0.34, COUNTER_TOP, 0.6);
    this.counterFurnitureRoot.add(chest);
    addBox(chest, WOOD_DARK, 0, 0.015, 0, 0.27, 0.03, 0.2);
    addBox(chest, TAR_WOOD, 0, 0.052, -0.004, 0.2, 0.03, 0.15);
    for (const z of [-0.085, 0.085]) {
      addBox(chest, WOOD, 0, 0.06, z, 0.255, 0.082, 0.03, 0, 0, z > 0 ? 0.012 : -0.008);
    }
    for (const x of [-0.118, 0.118]) {
      addBox(chest, WOOD_DARK, x, 0.06, 0, 0.036, 0.082, 0.17);
    }
    for (const x of [-0.072, 0.072]) {
      addBox(chest, GOLD, x, 0.06, 0.103, 0.028, 0.085, 0.016);
      addBox(chest, GOLD_DARK, x, 0.06, -0.103, 0.028, 0.085, 0.016);
    }
    addBox(chest, GOLD, 0, 0.075, 0.107, 0.046, 0.05, 0.02);
    this.counterCoins.root.position.set(0, 0.05, 0);
    this.counterCoins.root.scale.setScalar(0.68);
    chest.add(this.counterCoins.root);
    this.counterChestLid.position.set(0, 0.1, -0.1);
    chest.add(this.counterChestLid);
    addBox(this.counterChestLid, WOOD, 0, 0.02, 0.1, 0.28, 0.04, 0.205, 0, 0, 0.008);
    for (const x of [-0.072, 0.072]) {
      addBox(this.counterChestLid, GOLD_DARK, x, 0.023, 0.1, 0.03, 0.05, 0.21);
    }
    part(this.counterChestLid, UNIT_BOX_GEO, GOLD, 0, 0.045, 0.19).scale.set(0.06, 0.026, 0.03);
    this.counterChestLid.rotation.x = -0.03;

    // Port clerk leaning at the right half of the counter, in the open hatch.
    this.clerkRig.root.name = "port-clerk";
    this.clerkRig.root.position.set(0.24, 0.045, 0.41);
    this.clerkRig.root.rotation.y = -0.02;
    this.clerkRig.root.scale.setScalar(0.86);
    house.add(this.clerkRig.root);
  }

  /**
   * Crooked timber landing outside the left staff door, on its own stilts in
   * the sea. It runs forward past the house corner and sits flush with the open
   * front deck, so the door has a clear route: out, along the boards, then
   * straight onto the main deck. Only the water edges are railed.
   */
  private addStaffLanding(): void {
    const landing = new THREE.Group();
    this.root.add(landing);
    const innerX = -1.37;
    const outerX = -2.23;
    const centerX = (innerX + outerX) * 0.5;
    const width = innerX - outerX;
    const northZ = -1.02;
    const southZ = 0.62;
    const centerZ = (northZ + southZ) * 0.5;
    const length = southZ - northZ;
    const surfaceY = WALK_Y + 0.006;
    const thickness = 0.043;
    const boardMaterials: readonly THREE.Material[] = [WOOD, WOOD_PALE, WOOD, WOOD_DARK, WOOD_PALE];

    // Crosswise boards running out from the deck edge, slightly crooked.
    const boardCount = 13;
    const pitch = length / boardCount;
    for (let i = 0; i < boardCount; i++) {
      const z = northZ + (i + 0.5) * pitch;
      const y = surfaceY - thickness * 0.5 + ((i % 3) - 1) * 0.0025;
      const boardWidth = width * (0.96 + ((i * 5) % 3) * 0.014);
      const boardDepth = pitch * (0.8 + ((i * 3) % 3) * 0.025);
      const x = centerX + ((i % 3) - 1) * 0.014;
      const rx = ((i % 3) - 1) * 0.016;
      const ry = ((i % 4) - 1.5) * 0.016;
      const rz = ((i % 2) * 2 - 1) * 0.012;
      if (i === 5) {
        const gap = 0.05;
        const half = (boardWidth - gap) * 0.5;
        part(landing, UNIT_BOX_GEO, WOOD_DARK, x - gap * 0.5 - half * 0.5, y, z, rx, ry, rz)
          .scale.set(half, thickness, boardDepth);
        part(landing, UNIT_BOX_GEO, WOOD_PALE, x + gap * 0.5 + half * 0.5, y - 0.003, z + 0.007, -rx, -ry, -rz)
          .scale.set(half * 0.97, thickness, boardDepth);
      } else {
        part(landing, UNIT_BOX_GEO, boardMaterials[i % boardMaterials.length], x, y, z, rx, ry, rz)
          .scale.set(boardWidth, thickness, boardDepth);
      }
    }

    // Under-deck stringers and cross bearers tying the landing to the deck frame.
    addBox(landing, WOOD_DARK, outerX + 0.015, surfaceY - 0.078, centerZ, 0.09, 0.072, length + 0.03, 0, 0.01, 0.012);
    for (const z of [northZ + 0.1, northZ + 0.58, southZ - 0.58, southZ - 0.1]) {
      addBox(landing, WOOD_DARK, centerX, surfaceY - 0.088, z, width + 0.04, 0.055, 0.075, 0.01, 0.01, 0.012);
    }
    for (const x of [innerX - 0.12, outerX + 0.12]) {
      addBeam(
        landing,
        new THREE.Vector3(x, surfaceY - 0.15, northZ + 0.03),
        new THREE.Vector3(x, surfaceY - 0.15, southZ - 0.03),
        0.075, TAR_WOOD
      );
    }

    // Stilts run down below the waterline and are lashed like the main pier.
    const stiltX = outerX + 0.1;
    const stilts: readonly (readonly [number, number, number])[] = [
      [northZ + 0.14, -0.015, 0.052],
      [northZ + 0.58, 0.018, 0.048],
      [southZ - 0.58, -0.014, 0.05],
      [southZ - 0.14, 0.02, 0.047]
    ];
    for (let i = 0; i < stilts.length; i++) {
      const [z, lean, radius] = stilts[i];
      const base = new THREE.Vector3(stiltX + lean, STILT_BOTTOM_Y, z);
      const top = new THREE.Vector3(stiltX, surfaceY - 0.12, z + (i - 1.5) * 0.016);
      addPole(landing, base, top, radius, i % 2 === 0 ? TAR_WOOD : WOOD_DARK);
      addLashing(landing, base, top, 0.62, radius + 0.011);
      addLashing(landing, base, top, 0.9, radius + 0.01);
    }
    addBeam(landing, new THREE.Vector3(stiltX, 0.02, northZ + 0.14), new THREE.Vector3(innerX - 0.06, surfaceY - 0.16, northZ + 0.42), 0.04, WOOD);
    addBeam(landing, new THREE.Vector3(stiltX, 0.02, southZ - 0.14), new THREE.Vector3(innerX - 0.06, surfaceY - 0.16, southZ - 0.42), 0.04, WOOD_DARK);

    // Rope railing along the outer water edge and both end drops. The inner
    // side stays completely open to the main deck next to the front hatch.
    const railX = outerX + 0.045;
    const railZ = [northZ + 0.055, northZ + 0.58, southZ - 0.58, southZ - 0.055];
    const railTops: THREE.Vector3[] = [];
    let previous: THREE.Vector3 | null = null;
    for (let p = 0; p < railZ.length; p++) {
      const z = railZ[p];
      const lean = (p - 1.5) * 0.01;
      const base = new THREE.Vector3(railX, surfaceY - 0.012, z);
      const top = new THREE.Vector3(railX + lean, surfaceY + 0.355 + (p % 2) * 0.02, z + (p - 1.5) * 0.01);
      addPole(landing, base, top, 0.034, p % 2 === 1 ? WOOD : WOOD_DARK);
      railTops.push(top);
      if (previous !== null) {
        const ropeTop = new THREE.Vector3(top.x, top.y - 0.035, top.z);
        const prevTop = new THREE.Vector3(previous.x, previous.y - 0.035, previous.z);
        addRope(landing, prevTop, ropeTop, 0.011, ROPE);
        addRope(
          landing,
          new THREE.Vector3(prevTop.x, prevTop.y - 0.12, prevTop.z),
          new THREE.Vector3(ropeTop.x, ropeTop.y - 0.12, ropeTop.z),
          0.01, ROPE
        );
      }
      previous = top;
    }
    // Return rails close the two end drops, ending at the main deck edge.
    for (const corner of [railTops[0], railTops[railTops.length - 1]]) {
      const returnX = innerX + 0.025;
      const innerBase = new THREE.Vector3(returnX, surfaceY - 0.012, corner.z);
      const innerTop = new THREE.Vector3(returnX, surfaceY + 0.34, corner.z);
      addPole(landing, innerBase, innerTop, 0.033, WOOD);
      addRope(
        landing,
        new THREE.Vector3(corner.x, corner.y - 0.035, corner.z),
        new THREE.Vector3(innerTop.x, innerTop.y - 0.035, innerTop.z),
        0.011, ROPE
      );
      addRope(
        landing,
        new THREE.Vector3(corner.x, corner.y - 0.155, corner.z),
        new THREE.Vector3(innerTop.x, innerTop.y - 0.155, innerTop.z),
        0.011, ROPE
      );
    }
  }

  private fillCounterSlot(
    root: THREE.Group, items: THREE.Object3D[], resource: ResourceType
  ): void {
    root.clear();
    items.length = 0;
    const spots: readonly (readonly [number, number])[] = [
      [-0.066, -0.04], [0.064, -0.03], [0.0, 0.05]
    ];
    for (let i = 0; i < COUNTER_SLOTS; i++) {
      const prop = makeCounterProp(resource, i);
      prop.position.set(spots[i][0], 0, spots[i][1]);
      prop.rotation.y = (i - 1) * 0.28;
      prop.visible = false;
      root.add(prop);
      items.push(prop);
    }
  }

  private configureCounter(give: ResourceType, receive: ResourceType): void {
    if (this.counterGiveResource === give && this.counterReceiveResource === receive) return;
    this.counterGiveResource = give;
    this.counterReceiveResource = receive;
    this.fillCounterSlot(this.counterGiveRoot, this.counterGiveItems, give);
    this.fillCounterSlot(this.counterReceiveRoot, this.counterReceiveItems, receive);
    this.signGiveRoot.clear();
    this.signReceiveRoot.clear();
    this.signGiveRoot.add(makeSignIcon(give));
    this.signReceiveRoot.add(makeSignIcon(receive));
    // Newly added icons/props must stay out of the cached static shadow map.
    for (const root of [
      this.counterGiveRoot, this.counterReceiveRoot, this.signGiveRoot, this.signReceiveRoot
    ]) {
      disableShadows(root);
    }
  }

  private addMastAndFlag(): void {
    const base = new THREE.Vector3(-0.61, WALK_Y, -1.12);
    const top = new THREE.Vector3(-0.55, WALK_Y + 2.28, -1.1);
    addBeam(this.root, base, top, 0.09, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.61, 0.08, -1.12), new THREE.Vector3(-0.6, 0.95, -1.12), 0.06, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.58, WALK_Y + 1.45, -1.11), new THREE.Vector3(-0.9, WALK_Y + 0.75, -1.03), 0.035, WOOD);
    addBeam(this.root, new THREE.Vector3(-0.58, WALK_Y + 1.65, -1.11), new THREE.Vector3(-0.32, WALK_Y + 0.92, -0.96), 0.032, WOOD);
    addBeam(this.root, new THREE.Vector3(-0.56, WALK_Y + 2.05, -1.1), new THREE.Vector3(-0.28, WALK_Y + 2.03, -1.1), 0.035, WOOD_DARK);
    addLashing(this.root, base, top, 0.985, 0.1);
    part(this.root, new THREE.SphereGeometry(0.07, 8, 6), GOLD, top.x, top.y + 0.04, top.z);
    part(this.root, new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), GOLD_DARK, top.x, top.y + 0.14, top.z);

    const flagRoot = new THREE.Group();
    flagRoot.position.set(top.x + 0.045, top.y - 0.08, top.z);
    this.root.add(flagRoot);
    let parent: THREE.Object3D = flagRoot;
    for (let i = 0; i < FLAG_STRIP_HEIGHTS.length; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(i === 0 ? 0 : FLAG_SEGMENT_LENGTH, 0, 0);
      parent.add(pivot);
      parent = pivot;
      const height = FLAG_STRIP_HEIGHTS[i];
      const cloth = part(
        pivot, UNIT_BOX_GEO, FLAG_BLACK,
        FLAG_SEGMENT_LENGTH * 0.5 + 0.004, -height * 0.5, 0, 0.035 * (i % 2), 0, 0.025 * (i - 2)
      );
      cloth.scale.set(FLAG_SEGMENT_LENGTH + 0.012, height, 0.018);

      if (i === 2) {
        // Skull and crossbones sit through the cloth so both faces show them.
        const emblem = new THREE.Group();
        emblem.position.set(FLAG_SEGMENT_LENGTH * 0.5, -0.27, 0);
        pivot.add(emblem);
        const skull = part(emblem, new THREE.SphereGeometry(0.058, 9, 7), SKULL_BONE, 0, 0.025, 0);
        skull.scale.set(1.08, 1.02, 0.2);
        part(emblem, UNIT_BOX_GEO, SKULL_BONE, 0, -0.035, 0).scale.set(0.068, 0.062, 0.024);
        for (const x of [-0.024, 0.024]) {
          part(emblem, UNIT_BOX_GEO, FLAG_BLACK, x, 0.026, 0, 0, 0, 0).scale.set(0.021, 0.03, 0.027);
        }
        part(emblem, UNIT_BOX_GEO, FLAG_BLACK, 0, -0.058, 0).scale.set(0.057, 0.01, 0.026);
        for (const side of [-1, 1]) {
          const bone = part(emblem, UNIT_BOX_GEO, SKULL_BONE, 0, -0.063, 0, 0, 0, side * 0.64);
          bone.scale.set(0.19, 0.019, 0.022);
          for (const end of [-1, 1]) {
            part(emblem, new THREE.SphereGeometry(0.018, 6, 4), SKULL_BONE,
              end * Math.cos(side * 0.64) * 0.095, -0.063 + end * Math.sin(side * 0.64) * 0.095, 0)
              .scale.set(1, 1, 0.4);
          }
        }
      }
      if (i === FLAG_STRIP_HEIGHTS.length - 1) {
        const rag = part(pivot, UNIT_BOX_GEO, FLAG_BLACK, FLAG_SEGMENT_LENGTH * 0.42, -height - 0.07, 0, 0.06, 0, -0.08);
        rag.scale.set(0.085, 0.18, 0.015);
      }
      this.flagStrips.push({ pivot, index: i });
    }
  }

  private addCrane(): void {
    this.craneSlew.position.set(0.94, WALK_Y, -0.68);
    this.root.add(this.craneSlew);

    addBox(this.craneSlew, WOOD_DARK, 0, 0.045, 0, 0.34, 0.09, 0.22, 0, 0.12, 0.02);
    addPole(
      this.craneSlew, new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.025, 1.78, 0.01),
      0.072, WOOD_DARK
    );
    addLashing(
      this.craneSlew, new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.025, 1.78, 0.01),
      0.92, 0.082
    );
    addBeam(this.craneSlew, new THREE.Vector3(-0.04, 1.68, 0), new THREE.Vector3(0.98, 1.55, 0.015), 0.068, WOOD);
    addBeam(this.craneSlew, new THREE.Vector3(0.02, 1.59, 0.045), new THREE.Vector3(0.9, 1.48, 0.05), 0.032, WOOD_PALE);
    addBeam(this.craneSlew, new THREE.Vector3(0.02, 1.15, 0), new THREE.Vector3(0.5, 1.59, 0.02), 0.042, WOOD_DARK);
    addRope(this.craneSlew, new THREE.Vector3(0.02, 1.77, 0.02), new THREE.Vector3(0.93, 1.6, 0.02), 0.012, ROPE);
    addRope(this.craneSlew, new THREE.Vector3(0.0, 1.55, -0.01), new THREE.Vector3(0.93, 1.57, 0.02), 0.01, ROPE);
    addBox(this.craneSlew, IRON, 0.025, 1.4, 0.01, 0.14, 0.08, 0.14, 0, 0.2, 0.02);
    addBox(this.craneSlew, IRON, 0.03, 1.68, 0.01, 0.16, 0.11, 0.13);
    part(this.craneSlew, new THREE.CylinderGeometry(0.058, 0.058, 0.07, 10), GOLD_DARK, 0.93, 1.55, 0.02, HALF_PI, 0, 0);
    part(this.craneSlew, new THREE.TorusGeometry(0.045, 0.016, 6, 12), COPPER_DARK, 0.08, 0.46, 0.1);

    // The crane mast is tied into the harbor house and carries a fixed winch station.
    addBeam(
      this.root, new THREE.Vector3(0.08, WALK_Y + 0.68, -0.72),
      new THREE.Vector3(0.91, WALK_Y + 1.28, -0.68), 0.056, WOOD_DARK
    );
    addRope(
      this.root, new THREE.Vector3(0.09, WALK_Y + 0.66, -0.58),
      new THREE.Vector3(0.64, WALK_Y + 1.1, -0.66), 0.013, ROPE
    );

    // Fixed winch between the house and the mast, operated by its own pirate.
    const winch = new THREE.Group();
    winch.position.set(WINCH_X, WALK_Y, WINCH_Z);
    winch.rotation.y = WINCH_YAW;
    this.root.add(winch);
    addBox(winch, WOOD_DARK, 0, 0.04, 0, 0.62, 0.08, 0.44, 0, 0.01, 0.012);
    for (const side of [-1, 1]) {
      const frontBase = new THREE.Vector3(side * 0.2, 0.07, 0.13);
      const backBase = new THREE.Vector3(side * 0.2, 0.07, -0.16);
      const top = new THREE.Vector3(side * 0.17, 0.45, -0.03);
      addBeam(winch, frontBase, top, 0.052, WOOD_DARK);
      addBeam(winch, backBase, top, 0.048, WOOD);
      addLashing(winch, frontBase, top, 0.93, 0.037);
    }
    addBeam(winch, new THREE.Vector3(-0.18, 0.455, -0.03), new THREE.Vector3(0.18, 0.455, -0.03), 0.055, WOOD_DARK);
    part(winch, SMALL_CYLINDER_GEO, WOOD_DARK, 0, WINCH_WHEEL_Y, 0.225, 0, 0, HALF_PI)
      .scale.set(0.085, 0.26, 0.085);
    this.winchRopeRoll.position.set(0, WINCH_WHEEL_Y, 0.225);
    part(this.winchRopeRoll, SMALL_CYLINDER_GEO, ROPE, 0, 0, 0, 0, 0, HALF_PI)
      .scale.set(0.095, 0.15, 0.095);
    for (const x of [-0.05, 0.05]) {
      part(this.winchRopeRoll, new THREE.TorusGeometry(0.097, 0.011, 5, 12), ROPE, x, 0, 0, 0, HALF_PI, 0);
    }
    winch.add(this.winchRopeRoll);

    this.winchWheel.position.set(0, WINCH_WHEEL_Y, 0.11);
    winch.add(this.winchWheel);
    part(
      this.winchWheel, new THREE.TorusGeometry(WINCH_WHEEL_RADIUS, 0.024, 6, 20),
      WOOD_DARK, 0, 0, 0
    );
    part(
      this.winchWheel, new THREE.TorusGeometry(0.085, 0.015, 5, 12),
      COPPER_DARK, 0, 0, 0.008
    );
    part(this.winchWheel, SMALL_CYLINDER_GEO, COPPER, 0, 0, 0, HALF_PI, 0, 0)
      .scale.set(0.062, 0.085, 0.062);
    for (let i = 0; i < 3; i++) {
      addBox(
        this.winchWheel, WOOD_PALE, 0, 0, 0,
        WINCH_WHEEL_RADIUS * 2 - 0.03, 0.028, 0.036, 0, 0, (i * Math.PI) / 3
      );
    }
    for (const side of [-1, 1]) {
      const hx = side * WINCH_WHEEL_RADIUS;
      addBox(this.winchWheel, WOOD_PALE, hx, 0, 0.06, 0.038, 0.038, 0.12, 0, 0, 0);
      part(this.winchWheel, new THREE.SphereGeometry(0.03, 6, 5), GOLD_DARK, hx, 0, 0.13);
    }
    addRope(
      this.root, new THREE.Vector3(WINCH_X - 0.15, WALK_Y + 0.43, WINCH_Z + 0.18),
      new THREE.Vector3(0.91, WALK_Y + 0.78, -0.67), 0.012, ROPE
    );
    addBeam(
      this.root, new THREE.Vector3(0.06, WALK_Y + 0.46, -0.54),
      new THREE.Vector3(WINCH_X - 0.18, WALK_Y + 0.4, WINCH_Z - 0.16), 0.046, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(WINCH_X - 0.03, WALK_Y + 0.4, WINCH_Z - 0.2),
      new THREE.Vector3(0.82, WALK_Y + 0.43, -0.64), 0.04, WOOD
    );

    // Crane operator on the far side of the wheel, facing both wheel and camera.
    this.operatorRig.root.name = "crane-operator";
    this.operatorRig.root.position.set(OPERATOR_X, WALK_Y, OPERATOR_Z);
    this.operatorRig.root.rotation.y = OPERATOR_YAW;
    this.operatorRig.root.scale.setScalar(0.95);
    this.root.add(this.operatorRig.root);

    this.hoistPivot.position.set(0.9, 1.52, 0.015);
    this.craneSlew.add(this.hoistPivot);
    this.hoistRope.position.set(0, -0.4, 0);
    this.hoistRope.scale.set(0.014, 0.8, 0.014);
    this.hoistPivot.add(this.hoistRope);

    // The hanging canvas bale, the crane's oversized silhouette anchor.
    part(this.craneBale, LARGE_BALE_GEO, SACK_CLOTH, 0, 0, 0);
    part(this.craneBale, UNIT_BOX_GEO, SACK_PATCH, 0.075, 0.025, 0.166, 0, 0, 0.04).scale.set(0.14, 0.1, 0.02);
    part(this.craneBale, UNIT_BOX_GEO, SACK_PATCH, -0.09, -0.03, -0.166, 0, 0, -0.06).scale.set(0.11, 0.085, 0.02);
    for (const y of [-0.075, 0.075]) {
      part(this.craneBale, UNIT_BOX_GEO, ROPE, 0, y, 0, 0.02, 0, 0).scale.set(0.415, 0.032, 0.335);
    }
    for (const x of [-0.105, 0.105]) {
      part(this.craneBale, UNIT_BOX_GEO, WOOD_DARK, x, 0, 0).scale.set(0.028, 0.295, 0.335);
    }
    addRope(this.craneBale, new THREE.Vector3(-0.12, 0.13, 0), new THREE.Vector3(0, 0.25, 0), 0.012, ROPE);
    addRope(this.craneBale, new THREE.Vector3(0.12, 0.13, 0), new THREE.Vector3(0, 0.25, 0), 0.012, ROPE);
    part(this.craneBale, new THREE.TorusGeometry(0.045, 0.013, 5, 9), IRON_LIGHT, 0, 0.245, 0, 0, HALF_PI, 0);
    this.hoistPivot.add(this.craneBale);
  }

  private addSkiff(): void {
    const skiff = new THREE.Group();
    skiff.position.set(1.61, WATER_LOCAL_Y - 0.065, 0.2);
    skiff.rotation.y = 0.055;
    skiff.rotation.z = 0.045;
    skiff.scale.setScalar(1.08);
    this.root.add(skiff);

    const hull = new THREE.Mesh(HULL_GEOMETRY, HULL_WOOD);
    skiff.add(hull);
    // Dark keel strip and rubbing strakes.
    addBox(skiff, HULL_DARK, 0, 0.03, 0, 0.04, 0.04, 0.78, 0, 0, 0);
    for (const side of [-1, 1]) {
      const points: THREE.Vector3[] = [];
      for (const t of [0.02, 0.2, 0.45, 0.7, 0.9, 0.99]) {
        const w = hullWidthAt(t);
        const lift = 0.055 * (1 - Math.sin(Math.PI * t));
        points.push(new THREE.Vector3(side * 0.205 * w, 0.225 + lift, t - 0.5));
      }
      addCurvedTube(skiff, points, 0.024, WOOD_PALE, 16, 5);
      for (const z of [-0.22, 0.02, 0.2]) {
        const t = z + 0.5;
        const w = hullWidthAt(t);
        const lift = 0.055 * (1 - Math.sin(Math.PI * t));
        addBox(skiff, HULL_DARK, side * 0.175 * w, 0.145 + lift, z, 0.04, 0.07, 0.06, 0, 0, side * 0.24);
      }
    }

    for (const z of [-0.12, 0.17]) {
      const t = z + 0.5;
      const w = hullWidthAt(t) * 0.34;
      addBox(skiff, WOOD, 0, 0.145 + 0.055 * (1 - Math.sin(Math.PI * t)), z, w, 0.035, 0.095, 0, 0.03, 0.02);
    }
    // Oars resting inside the hull.
    addBeam(skiff, new THREE.Vector3(-0.11, 0.16, -0.36), new THREE.Vector3(0.06, 0.18, 0.32), 0.03, WOOD_PALE);
    addBeam(skiff, new THREE.Vector3(0.1, 0.165, -0.28), new THREE.Vector3(-0.02, 0.18, 0.34), 0.026, WOOD);
    addBox(skiff, WOOD_DARK, -0.145, 0.2, 0.34, 0.17, 0.028, 0.06, 0, 0.3, 0.12);
    addBox(skiff, WOOD_DARK, 0.14, 0.2, 0.34, 0.17, 0.028, 0.06, 0, -0.3, -0.12);
    // A tiny bow lantern post and mooring line to the pier.
    addBox(skiff, WOOD_DARK, 0.0, 0.32, 0.42, 0.035, 0.2, 0.035, 0.06, 0, 0);
    part(skiff, new THREE.CylinderGeometry(0.035, 0.045, 0.075, 6), WINDOW_GLOW, 0, 0.4, 0.42);
    addRope(this.root, new THREE.Vector3(1.35, WALK_Y + 0.02, 0.55), new THREE.Vector3(1.61, 0.16, 0.62), 0.012, ROPE);
    addRope(this.root, new THREE.Vector3(1.61, 0.16, 0.62), new THREE.Vector3(1.61, -0.02, 0.76), 0.012, ROPE);

    const rippleRoot = new THREE.Group();
    rippleRoot.position.set(1.63, WATER_LOCAL_Y + 0.007, 0.2);
    this.root.add(rippleRoot);
    for (let i = 0; i < RIPPLES.length; i++) {
      const ripple = new THREE.Mesh(RIPPLES[i], HULL_RIPPLE);
      ripple.rotation.x = -HALF_PI;
      ripple.rotation.z = i * 1.1;
      ripple.scale.set(0.72, 1.42, 1);
      rippleRoot.add(ripple);
      this.ripples.push(ripple);
    }
  }

  private addCargoAndClutter(): void {
    // Input cargo: six rope-tied bales and crates along the left-front deck.
    const inputRoot = new THREE.Group();
    inputRoot.position.set(-1.06, WALK_Y, 0.79);
    this.root.add(inputRoot);
    for (let i = 0; i < 6; i++) {
      const layer = Math.floor(i / 2);
      const col = i % 2;
      const item = new THREE.Group();
      item.position.set(
        col === 0 ? -0.145 : 0.14,
        layer * 0.205,
        (layer % 2 === 0 ? -0.03 : 0.025) + (col === 0 ? 0.015 : -0.02)
      );
      item.rotation.y = 0.16 * ((i % 3) - 1) + layer * 0.05;
      if (i % 3 === 1) {
        const crate = makeCrate(WOOD, WOOD_DARK);
        crate.scale.setScalar(0.68);
        item.add(crate);
      } else {
        const bale = makeCanvasBale(0.86);
        bale.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.035;
        item.add(bale);
      }
      item.visible = false;
      inputRoot.add(item);
      this.inputItems.push({ group: item });
    }

    // Output cargo: twelve small parcels stacked bottom-up in two layers.
    const outputRoot = new THREE.Group();
    outputRoot.position.set(0.91, WALK_Y, 0.82);
    this.root.add(outputRoot);
    const outputOrange = standardMaterial(0xc98f43, 0.88, 0.02, false, true);
    for (let i = 0; i < 12; i++) {
      const layer = Math.floor(i / 6);
      const inLayer = i % 6;
      const row = Math.floor(inLayer / 3);
      const col = inLayer % 3;
      const parcel = new THREE.Group();
      parcel.position.set(
        (col - 1) * 0.185 + (layer === 1 ? 0.02 : 0),
        layer * 0.158 + 0.078,
        (row - 0.5) * 0.2 + (layer === 1 ? -0.015 : 0)
      );
      parcel.rotation.y = 0.12 * ((i % 3) - 1) + layer * 0.08;
      const bodyMaterial = i % 3 === 0 ? WOOD_PALE : i % 3 === 1 ? CANVAS_DARK : outputOrange;
      const box = part(parcel, PARCEL_GEO, bodyMaterial, 0, 0, 0);
      box.scale.set(0.165, 0.145, 0.165);
      part(parcel, UNIT_BOX_GEO, WOOD_DARK, 0, 0, 0).scale.set(0.172, 0.026, 0.168);
      part(parcel, UNIT_BOX_GEO, WOOD_DARK, 0, 0, 0).scale.set(0.028, 0.15, 0.17);
      parcel.visible = false;
      outputRoot.add(parcel);
      this.outputItems.push({ group: parcel });
    }

    // Deck clutter: rum barrel on the front-right deck, away from the crew
    // passage between the staff landing and the main deck.
    const barrel = makeBarrel(true);
    barrel.position.set(0.96, WALK_Y, 0.28);
    barrel.rotation.set(0.03, 0.45, -0.025);
    barrel.scale.setScalar(0.82);
    this.root.add(barrel);
    const crate = makeCrate();
    crate.position.set(-0.36, WALK_Y, -0.03);
    crate.rotation.y = -0.24;
    crate.scale.setScalar(0.72);
    this.root.add(crate);
    const coil = makeRopeCoil(0.17);
    coil.position.set(-0.68, WALK_Y, 1.03);
    coil.rotation.y = 0.4;
    this.root.add(coil);
  }

  private addLantern(): void {
    // A crooked bracket bolted to the house's front-right corner carries the lantern.
    const house = this.houseRoot;
    addBeam(
      house, new THREE.Vector3(0.63, 0.73, 0.45),
      new THREE.Vector3(0.86, 0.86, 0.63), 0.046, COPPER_DARK
    );
    addBeam(
      house, new THREE.Vector3(0.63, 0.58, 0.45),
      new THREE.Vector3(0.79, 0.84, 0.6), 0.03, WOOD_DARK
    );
    part(
      house, new THREE.TorusGeometry(0.035, 0.012, 5, 9), IRON_LIGHT,
      0.835, 0.845, 0.62, 0, 0.2, 0
    );
    this.lanternPivot.position.set(0.81, 0.83, 0.62);
    house.add(this.lanternPivot);
    addRope(this.lanternPivot, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.065, 0), 0.011, ROPE);
    part(this.lanternPivot, new THREE.ConeGeometry(0.085, 0.065, 4), COPPER_DARK, 0, -0.085, 0, 0, Math.PI / 4, 0);
    addBox(this.lanternPivot, IRON, 0, -0.115, 0, 0.13, 0.028, 0.13);
    addBox(this.lanternPivot, IRON, 0, -0.25, 0, 0.13, 0.028, 0.13);
    for (const x of [-0.055, 0.055]) {
      for (const z of [-0.055, 0.055]) {
        addBox(this.lanternPivot, IRON, x, -0.182, z, 0.02, 0.15, 0.02);
      }
    }
    part(this.lanternPivot, SMALL_CYLINDER_GEO, this.lanternCoreMaterial, 0, -0.182, 0)
      .scale.set(0.048, 0.125, 0.048);
    part(this.lanternPivot, new THREE.SphereGeometry(0.155, 8, 6), this.lanternHaloMaterial, 0, -0.182, 0);
  }

  /** Rebuilds the shore boardwalk for the placed pier's corridor length in cells. */
  public setBoardwalkCells(cells: number): void {
    const clamped = Math.min(
      BOARDWALK_MAX_CELLS, Math.max(BOARDWALK_MIN_CELLS, Math.round(cells))
    );
    if (clamped === this.boardwalkCells) return;
    this.boardwalkCells = clamped;
    this.rebuildBoardwalk(clamped);
  }

  public sync(building: Building): void {
    const isPier = building instanceof TradingPier;
    const cells = isPier && building.boardwalk !== null
      ? building.boardwalk.length
      : BOARDWALK_DEFAULT_CELLS;
    this.setBoardwalkCells(cells);
    const offerDef = getTradeOfferDef(isPier ? building.offer : DEFAULT_TRADE_OFFER);
    this.configureCounter(offerDef.giveResource, offerDef.receiveResource);

    const inputFill = clamp01(building.getInputFill());
    const outputFill = clamp01(building.getOutputFill());
    const inputCount = Math.min(
      this.inputItems.length,
      Math.max(0, Math.round(inputFill * this.inputItems.length))
    );
    for (let i = 0; i < this.inputItems.length; i++) {
      this.inputItems[i].group.visible = i < inputCount;
    }
    const outputCount = Math.min(
      this.outputItems.length,
      Math.max(0, Math.round(outputFill * this.outputItems.length))
    );
    for (let i = 0; i < this.outputItems.length; i++) {
      this.outputItems[i].group.visible = i < outputCount;
    }

    // Counter goods: left side shows what the pier takes in, right side what it pays out.
    this.counterGiveCount = inputFill > 0 ? Math.max(1, Math.ceil(inputFill * COUNTER_SLOTS)) : 0;
    this.counterReceiveCount = outputFill > 0
      ? Math.max(1, Math.ceil(outputFill * COUNTER_SLOTS)) : 0;
    const coinFill = offerDef.giveResource === ResourceType.Doubloons
      ? inputFill
      : offerDef.receiveResource === ResourceType.Doubloons ? outputFill : 0;
    this.counterCoinCount = Math.round(coinFill * 4);
    this.applyCounterStock();
  }

  /** Countertop goods, ledger and strongbox disappear while the crew is away. */
  private applyCounterStock(): void {
    const open = this.crewVisible;
    this.counterFurnitureRoot.visible = open;
    for (let i = 0; i < this.counterGiveItems.length; i++) {
      this.counterGiveItems[i].visible = open && i < this.counterGiveCount;
    }
    for (let i = 0; i < this.counterReceiveItems.length; i++) {
      this.counterReceiveItems[i].visible = open && i < this.counterReceiveCount;
    }
    this.counterCoins.setCount(open ? this.counterCoinCount : 0);
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, Math.min(4, timeTicks - this.lastTime));
    this.lastTime = timeTicks;
    const target = working ? 1 : 0;
    this.activity += (target - this.activity) * (1 - Math.exp(-elapsed * 0.14));
    this.updateCrewShift(working, elapsed);

    this.animateFlag(timeTicks);
    this.animateCounter(timeTicks);
    this.animateClerk(timeTicks);
    this.animateCrane(timeTicks, working, elapsed);
    this.animateOperator(timeTicks);
    this.animateRipples(timeTicks);
    this.animateLantern(timeTicks, working);
  }

  private animateFlag(t: number): void {
    for (let i = 0; i < this.flagStrips.length; i++) {
      const strip = this.flagStrips[i];
      const phase = strip.index;
      strip.pivot.rotation.y = Math.sin(t * 0.085 - phase * 0.72) * 0.16
        + Math.sin(t * 0.17 - phase * 1.25) * 0.06;
      strip.pivot.rotation.z = -0.025 + Math.sin(t * 0.11 - phase * 0.6) * 0.032
        - phase * 0.015;
    }
  }

  private animateCounter(t: number): void {
    // The deal sign sways constantly and swings harder while a trade is running.
    const sway = 0.28 + this.activity * 0.72;
    this.dealSignPivot.rotation.x = Math.sin(t * 0.08) * 0.055 * sway
      + Math.sin(t * 0.17 + 0.6) * 0.018 * sway;
    this.dealSignPivot.rotation.y = Math.sin(t * 0.063 + 1.1) * 0.035 * sway;
    this.dealSignPivot.rotation.z = Math.sin(t * 0.047) * 0.02 * sway;
    // The strongbox opens while trading and snaps shut when the pier idles.
    this.counterChestLid.rotation.x = -0.03 - this.activity * 1.03
      + Math.sin(t * 0.19) * 0.035 * this.activity;
  }

  /** Opens the double door for a shift change and shows the crew only while working. */
  private updateCrewShift(working: boolean, elapsed: number): void {
    if (working !== this.workingRequested) {
      this.workingRequested = working;
      this.shiftOldVisible = this.crewVisible;
      this.shiftNewVisible = working;
      this.shiftProgress = 0;
    }
    let open = 0;
    if (this.shiftProgress < 1) {
      this.shiftProgress = Math.min(1, this.shiftProgress + elapsed / CREW_SHIFT_TICKS);
      const p = this.shiftProgress;
      const opening = smooth01(clamp01(p / 0.34));
      const closing = 1 - smooth01(clamp01((p - 0.64) / 0.36));
      open = Math.min(opening, closing);
      this.setCrewVisible(p < 0.5 ? this.shiftOldVisible : this.shiftNewVisible);
    } else {
      this.setCrewVisible(this.workingRequested);
    }
    this.crewDoorBack.rotation.y = -open * CREW_DOOR_OPEN_ANGLE;
    this.crewDoorFront.rotation.y = open * CREW_DOOR_OPEN_ANGLE;
  }

  private setCrewVisible(visible: boolean): void {
    if (this.crewVisible === visible) return;
    this.crewVisible = visible;
    this.clerkRig.root.visible = visible;
    this.operatorRig.root.visible = visible;
    this.applyCounterStock();
  }

  private animateClerk(t: number): void {
    const rig = this.clerkRig;
    const work = this.activity;
    // Glance up from the ledger toward the customer between notes.
    const lookUp = Math.pow(Math.max(0, Math.sin(t * 0.055 + 0.9)), 3) * (1 - 0.35 * work);
    const writing = 0.55 + work * 1.25;
    rig.torso.rotation.set(
      0.11 + 0.028 * Math.sin(t * 0.05) + work * 0.025,
      0.025 * Math.sin(t * 0.034),
      0.022 * Math.sin(t * 0.037 + 0.6)
    );
    rig.head.rotation.set(
      0.33 - lookUp * 0.29 + 0.012 * Math.sin(t * 0.2),
      Math.sin(t * 0.06 + 0.5) * 0.26 * (1 - lookUp * 0.8),
      0.03 * Math.sin(t * 0.043)
    );
    // Left hand holds the ledger page down; right hand works the quill.
    rig.armLeftUpper.rotation.set(-1.32 + 0.03 * Math.sin(t * 0.07), 0.04, -0.34);
    rig.armLeftFore.rotation.set(-0.86 + 0.035 * Math.sin(t * 0.09 + 0.5) - work * 0.04, 0, 0.16);
    rig.armRightUpper.rotation.set(
      -1.3 + 0.045 * Math.sin(t * 0.07 + 1),
      -0.02 + 0.055 * Math.sin(t * 0.31 * writing) * work,
      0.36
    );
    rig.armRightFore.rotation.set(
      -0.9 + 0.085 * Math.sin(t * 0.42 * writing) + 0.035 * Math.cos(t * 0.24),
      0.05 * Math.sin(t * 0.33 * writing),
      -0.2
    );
  }

  private animateOperator(t: number): void {
    const rig = this.operatorRig;
    const work = this.activity;
    const angle = this.winchWheel.rotation.z;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // The nearer crank peg to each hand alternates as the wheel turns.
    const side = cos >= 0 ? 1 : -1;
    const dy = WINCH_WHEEL_RADIUS * sin * side;
    const spread = Math.abs(cos);
    const breathe = Math.sin(t * 0.06);
    rig.torso.rotation.set(
      0.08 + work * 0.07 + Math.sin(angle * 2) * 0.045 * work + breathe * 0.012,
      Math.sin(angle) * 0.13 * work,
      Math.sin(angle) * 0.075 * work
    );
    rig.head.rotation.set(
      -0.14 - 0.16 * work + Math.sin(t * 0.07) * 0.03,
      -0.26 * work + Math.sin(t * 0.048 + 0.4) * 0.2 * (1 - work),
      0.04 * Math.sin(angle) * work
    );
    const raise = -1.12 - dy * 1.05 + Math.sin(t * 0.07 + 0.5) * 0.025;
    const inward = 0.18 + spread * 0.55 - work * 0.04;
    rig.armLeftUpper.rotation.set(raise - (dy < 0 ? 0.08 : 0), 0, -inward);
    rig.armLeftFore.rotation.set(-0.5 - dy * 0.55 + Math.sin(t * 0.08) * 0.03, 0, 0.1);
    rig.armRightUpper.rotation.set(raise + (dy < 0 ? 0.08 : 0), 0, inward);
    rig.armRightFore.rotation.set(-0.5 + dy * 0.55 + Math.sin(t * 0.08 + 1) * 0.03, 0, -0.1);
  }

  private animateCrane(t: number, working: boolean, elapsed: number): void {
    if (working) this.cranePhase = (this.cranePhase + elapsed) % CRANE_CYCLE_TICKS;
    // Two turns of the winch wheel per crane cycle; the drum winds the hoist rope.
    const wheelAngle = -this.cranePhase * (TAU * 2 / CRANE_CYCLE_TICKS);
    this.winchWheel.rotation.z = wheelAngle;
    this.winchRopeRoll.rotation.x = wheelAngle * 2.2;
    const u = this.cranePhase / CRANE_CYCLE_TICKS;
    const wave = 0.5 - 0.5 * Math.cos(TAU * u);
    const workYaw = lerp(CRANE_PICKUP_YAW, CRANE_DROP_YAW, wave);
    const workCable = lerp(CRANE_LOWER_CABLE, CRANE_UPPER_CABLE, wave);
    const idleYaw = CRANE_IDLE_YAW + Math.sin(t * 0.033) * 0.045;
    const idleCable = CRANE_IDLE_CABLE + Math.sin(t * 0.047 + 0.7) * 0.035;
    const yaw = lerp(idleYaw, workYaw, this.activity);
    const cable = lerp(idleCable, workCable, this.activity);

    this.craneSlew.rotation.y = yaw;
    this.craneSlew.rotation.z = Math.sin(t * 0.04) * 0.012;
    this.hoistRope.position.y = -cable * 0.5;
    this.hoistRope.scale.set(0.014, cable, 0.014);
    this.craneBale.position.y = -cable - CRANE_BALE_HALF;
    this.craneBale.rotation.z = Math.sin(t * 0.085) * 0.035 + Math.sin(TAU * u) * 0.05 * this.activity;
    this.craneBale.rotation.x = Math.cos(t * 0.07 + 0.3) * 0.026;
  }

  private animateRipples(t: number): void {
    for (let i = 0; i < this.ripples.length; i++) {
      const ripple = this.ripples[i];
      const phase = mod(t * 0.012 + i * 0.29, 1);
      ripple.rotation.z = i * 1.25 + Math.sin(t * 0.018 + i) * 0.16;
      const scale = 0.88 + Math.sin(phase * Math.PI) * 0.2;
      ripple.scale.set(0.72 * scale, 1.42 * scale, 1);
      ripple.visible = phase < 0.88;
    }
  }

  private animateLantern(t: number, working: boolean): void {
    this.lanternPivot.rotation.x = Math.sin(t * 0.1 + 0.4) * 0.1;
    this.lanternPivot.rotation.z = Math.cos(t * 0.14 + 0.9) * 0.085;
    const flicker = 0.055 * Math.sin(t * 0.29) + 0.035 * Math.sin(t * 0.53 + 1.3);
    let brightness: number;
    if (working) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 0.78);
      brightness = 0.35 + 0.65 * Math.pow(pulse, 2.4);
    } else {
      brightness = 0.72 + flicker;
    }
    this.lanternCoreMaterial.emissiveIntensity = 0.55 + brightness * 1.65;
    this.lanternCoreMaterial.color.setRGB(1.0, 0.63 + brightness * 0.16, 0.28 + brightness * 0.2);
    this.lanternHaloMaterial.opacity = 0.05 + brightness * 0.25;
  }
}

export function createTradingPierModel(): BuildingModel {
  return new TradingPierModel();
}
