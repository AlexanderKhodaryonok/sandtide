import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  BALL, TUNNEL_DARK, UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, disableShadows, enableShadows, makeLifebuoy, part, standardMaterial
} from "./BuildingParts";
import { createPirateCannoneerRig, PirateCannoneerRig } from "../units/PirateCannoneerModel";

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

// Palette: dark oak, cast iron and a scarlet fuse accent from the building style guide.
const CAST_IRON = standardMaterial(0x2f3338, 0.35, 0.6, false, true);
const CAST_IRON_DARK = standardMaterial(0x1f2429, 0.42, 0.55, false, true);

const PILE_SPECS = [
  { baseX: -0.74, baseZ: -0.68, topX: -0.34, topZ: -0.32, topY: 1.02, radius: 0.105 },
  { baseX: 0.74, baseZ: -0.68, topX: 0.35, topZ: -0.31, topY: 0.96, radius: 0.1 },
  { baseX: -0.74, baseZ: 0.68, topX: -0.35, topZ: 0.33, topY: 0.94, radius: 0.1 },
  { baseX: 0.74, baseZ: 0.68, topX: 0.34, topZ: 0.33, topY: 1.04, radius: 0.105 },
  { baseX: -0.78, baseZ: 0.02, topX: -0.4, topZ: 0.02, topY: 1.12, radius: 0.085 },
  { baseX: 0.78, baseZ: -0.02, topX: 0.39, topZ: -0.01, topY: 1.1, radius: 0.085 }
] as const;

const SHAFT_BASE_Y = 0.68;
const SHAFT_HEIGHT = 1.58;
const SHAFT_TILT_X = 0.03;
const SHAFT_TILT_Z = -0.06;
const PLATFORM_RADIUS = 0.92;
const PLATFORM_THICKNESS = 0.085;
const DECK_TOP_LOCAL = PLATFORM_THICKNESS * 0.5 + 0.047;
const PLATFORM_CENTER = new THREE.Vector3(0, SHAFT_HEIGHT, 0)
  .applyEuler(new THREE.Euler(SHAFT_TILT_X, 0, SHAFT_TILT_Z))
  .add(new THREE.Vector3(0, SHAFT_BASE_Y, 0));

const PIVOT_DISC_TOP = 0.045;
const CARRIAGE_BASE_Y = PIVOT_DISC_TOP;
const CARRIAGE_BASE_Z = 0;
const MORTAR_ELEVATION = 0.76;
const CANNONEER_BASE = new THREE.Vector3(-0.36, PIVOT_DISC_TOP, -0.15);
const CANNONEER_YAW = 0.24;
const CANNONEER_SCALE = 0.92;
const PYRAMID_POSITION = new THREE.Vector3(-0.33, 0, -0.52);
const PYRAMID_YAW = Math.atan2(PYRAMID_POSITION.x, PYRAMID_POSITION.z);
const BALL_RADIUS = 0.068;
const BALL_SPACING = BALL_RADIUS * 2 * 1.03;
const PYRAMID_TRAY_TOP = 0.035;

// Piles, shaft and platform.
const PILE_GEO = new THREE.CylinderGeometry(0.92, 1.06, 1, 7);
const PILE_BAND_GEO = new THREE.CylinderGeometry(1.07, 1.09, 0.09, 7);
const SHAFT_LOWER_GEO = new THREE.CylinderGeometry(0.4, 0.52, 0.9, 9);
const SHAFT_UPPER_GEO = new THREE.CylinderGeometry(0.34, 0.42, 0.66, 9);
const CORBEL_GEO = new THREE.CylinderGeometry(0.8, 0.34, 0.34, 10);
const SHAFT_HOOP_GEO = new THREE.TorusGeometry(1, 0.058, 6, 18);
const DECK_DISC_GEO = new THREE.CylinderGeometry(PLATFORM_RADIUS, PLATFORM_RADIUS * 0.96, PLATFORM_THICKNESS, 20);
const DECK_RIM_GEO = new THREE.TorusGeometry(PLATFORM_RADIUS, 0.055, 6, 24);
const DECK_IRON_RIM_GEO = new THREE.TorusGeometry(PLATFORM_RADIUS * 0.93, 0.03, 5, 22);
const GROOVE_GEO = new THREE.TorusGeometry(0.53, 0.022, 5, 24);

// Turntable, carriage and mortar.
const PIVOT_DISC_GEO = new THREE.CylinderGeometry(0.49, 0.47, 0.045, 18);
const PIVOT_RIM_GEO = new THREE.TorusGeometry(0.46, 0.024, 5, 20);
const PIVOT_STUD_GEO = new THREE.SphereGeometry(0.024, 6, 4);
const CARRIAGE_BED_GEO = new RoundedBoxGeometry(0.44, 0.1, 0.68, 2, 0.035);
const CARRIAGE_CHEEK_GEO = new RoundedBoxGeometry(0.075, 0.28, 0.56, 2, 0.03);
const WHEEL_GEO = new THREE.CylinderGeometry(0.085, 0.085, 0.055, 14);
const WHEEL_RIM_GEO = new THREE.TorusGeometry(0.078, 0.016, 5, 14);
const HUB_GEO = new THREE.CylinderGeometry(0.034, 0.034, 0.07, 10);
const AXLE_GEO = new THREE.CylinderGeometry(0.024, 0.024, 0.55, 6);
const TRUNNION_GEO = new THREE.CylinderGeometry(0.05, 0.05, 0.46, 10);
const TRUNNION_CAP_GEO = new THREE.CylinderGeometry(0.072, 0.072, 0.032, 10);
const BARREL_BODY_GEO = new THREE.CylinderGeometry(0.115, 0.155, 0.4, 14);
const BARREL_BREECH_GEO = new THREE.SphereGeometry(0.148, 12, 10);
const BARREL_KNOB_GEO = new THREE.SphereGeometry(0.085, 10, 8);
const BARREL_FLARE_GEO = new THREE.CylinderGeometry(0.19, 0.135, 0.14, 14);
const BARREL_BORE_GEO = new THREE.CylinderGeometry(0.132, 0.132, 0.012, 14);
const MUZZLE_RING_GEO = new THREE.TorusGeometry(0.178, 0.034, 6, 16);
const BARREL_BAND_BIG_GEO = new THREE.TorusGeometry(0.158, 0.028, 6, 16);
const BARREL_BAND_MID_GEO = new THREE.TorusGeometry(0.146, 0.025, 6, 16);
const BARREL_BAND_SMALL_GEO = new THREE.TorusGeometry(0.128, 0.022, 6, 16);
const BALL_GEO = new THREE.SphereGeometry(BALL_RADIUS, 12, 9);
const PYRAMID_TRAY_GEO = new RoundedBoxGeometry(0.5, 0.035, 0.21, 2, 0.012);

export interface FalconetTowerModel {
  readonly root: THREE.Group;
  readonly turretPivot: THREE.Group;
  readonly carriage: THREE.Group;
  readonly muzzle: THREE.Object3D;
  readonly cannoneer: PirateCannoneerRig;
  readonly cannoneerBase: THREE.Vector3;
  readonly ballSlots: readonly THREE.Mesh[];
  readonly carriageBaseY: number;
  readonly carriageBaseZ: number;
}

function pilePoint(spec: (typeof PILE_SPECS)[number], t: number): THREE.Vector3 {
  return new THREE.Vector3(
    THREE.MathUtils.lerp(spec.baseX, spec.topX, t),
    THREE.MathUtils.lerp(0.05, spec.topY, t),
    THREE.MathUtils.lerp(spec.baseZ, spec.topZ, t)
  );
}

function addPile(
  parent: THREE.Object3D, spec: (typeof PILE_SPECS)[number], wood: THREE.Material, index: number
): void {
  const base = new THREE.Vector3(spec.baseX, 0.05, spec.baseZ);
  const top = new THREE.Vector3(spec.topX, spec.topY, spec.topZ);
  const direction = top.clone().sub(base);
  const length = direction.length();
  const pile = new THREE.Group();
  pile.position.copy(base);
  pile.quaternion.setFromUnitVectors(UP, direction.normalize());
  parent.add(pile);

  const shaft = part(pile, PILE_GEO, wood, 0, length * 0.5, 0);
  shaft.scale.set(spec.radius, length, spec.radius);
  for (const fraction of [0.28, 0.72]) {
    const band = part(pile, PILE_BAND_GEO, CAST_IRON, 0, length * fraction, 0);
    band.scale.set(spec.radius, 1, spec.radius);
    band.rotation.y = index * 0.4;
  }
}

function addPiles(root: THREE.Group): void {
  for (let i = 0; i < PILE_SPECS.length; i++) {
    addPile(root, PILE_SPECS[i], i % 2 === 0 ? WOOD_DARK : WOOD, i);
  }
  // Cross-braces between the splayed piles on all four faces, plus a waist girt.
  const bracePairs: readonly (readonly [number, number])[] = [[2, 3], [0, 1], [0, 2], [1, 3]];
  for (const [a, b] of bracePairs) {
    addBeam(root, pilePoint(PILE_SPECS[a], 0.38), pilePoint(PILE_SPECS[b], 0.72), 0.07, WOOD_DARK);
    addBeam(root, pilePoint(PILE_SPECS[b], 0.38), pilePoint(PILE_SPECS[a], 0.72), 0.07, WOOD_DARK);
    addBeam(root, pilePoint(PILE_SPECS[a], 0.55), pilePoint(PILE_SPECS[b], 0.55), 0.06, WOOD);
  }
}

function addShaft(root: THREE.Group): void {
  const shaft = new THREE.Group();
  shaft.position.set(0, SHAFT_BASE_Y, 0);
  shaft.rotation.set(SHAFT_TILT_X, 0, SHAFT_TILT_Z);
  root.add(shaft);

  // Two stacked, offset timber drums wrapped in plank battens.
  part(shaft, SHAFT_LOWER_GEO, WOOD_DARK, 0, 0.43, 0, 0, 0.16, 0.015);
  part(shaft, SHAFT_UPPER_GEO, WOOD, 0.02, 0.99, -0.015, 0, -0.22, -0.02);
  part(shaft, CORBEL_GEO, WOOD_DARK, 0, 1.4, 0, 0, 0.1, -0.015);

  // Crooked plank cladding: lower ring and upper ring with varying heights and tilts.
  for (let i = 0; i < 9; i++) {
    const angle = (i * TAU) / 9 + 0.12;
    const height = 0.52 + ((i * 3) % 4) * 0.055;
    const material = i % 4 === 0 ? WOOD_PALE : i % 2 === 0 ? WOOD : WOOD_DARK;
    const plank = part(
      shaft, UNIT_BOX_GEO, material,
      Math.sin(angle) * 0.455, 0.42 + ((i % 3) - 1) * 0.025, Math.cos(angle) * 0.455,
      0.02 * (((i * 2) % 3) - 1), angle, 0.035 * ((i % 3) - 1)
    );
    plank.scale.set(0.17, height, 0.05);
  }
  for (let i = 0; i < 8; i++) {
    const angle = (i * TAU) / 8 + 0.32;
    const height = 0.42 + ((i * 5) % 3) * 0.06;
    const material = i % 3 === 0 ? WOOD_PALE : i % 2 === 0 ? WOOD_DARK : WOOD;
    const plank = part(
      shaft, UNIT_BOX_GEO, material,
      Math.sin(angle) * 0.385 + 0.02, 0.99 + ((i % 3) - 1) * 0.02, Math.cos(angle) * 0.385 - 0.015,
      0.025 * ((i % 3) - 1), angle, 0.04 * (((i * 2) % 3) - 1)
    );
    plank.scale.set(0.16, height, 0.05);
  }
  // Nailed-on patch boards.
  part(shaft, UNIT_BOX_GEO, WOOD_PALE, -0.32, 0.58, 0.3, 0.06, -0.82, 0.22).scale.set(0.3, 0.12, 0.045);
  part(shaft, UNIT_BOX_GEO, WOOD, 0.27, 0.8, 0.31, -0.05, 0.68, -0.16).scale.set(0.26, 0.11, 0.045);

  // Dark arrow slit with a crooked timber frame on the +Z face.
  part(shaft, UNIT_BOX_GEO, TUNNEL_DARK, 0.01, 0.94, 0.372, -0.02, 0.02, 0.05).scale.set(0.08, 0.2, 0.035);
  part(shaft, UNIT_BOX_GEO, WOOD_DARK, 0.01, 0.94, 0.386, 0, 0, 0.14).scale.set(0.2, 0.035, 0.035);
  part(shaft, UNIT_BOX_GEO, WOOD_DARK, -0.045, 0.94, 0.386, 0, 0, 0.06).scale.set(0.035, 0.24, 0.04);
  part(shaft, UNIT_BOX_GEO, WOOD_DARK, 0.065, 0.94, 0.386, 0, 0, -0.05).scale.set(0.035, 0.24, 0.04);

  // Hand-hammered iron hoops binding the shaft, slightly askew at each height.
  const hoops: readonly (readonly [number, number, number])[] = [
    [0.22, 0.5, 0.03], [0.6, 0.46, -0.03], [0.98, 0.415, 0.025], [1.18, 0.385, -0.02]
  ];
  for (const [y, radius, tilt] of hoops) {
    const hoop = part(shaft, SHAFT_HOOP_GEO, CAST_IRON, 0, y, 0, Math.PI / 2 + tilt, 0, tilt * 0.8);
    hoop.scale.set(radius, radius, 1);
  }

  // Flared struts from the shaft shoulders to the round platform rim.
  shaft.updateMatrix();
  for (const angle of [0.55, 2.1, 3.7, 5.25]) {
    const anchor = new THREE.Vector3(
      Math.sin(angle) * 0.42, 1.04, Math.cos(angle) * 0.42
    ).applyMatrix4(shaft.matrix);
    const tip = new THREE.Vector3(
      PLATFORM_CENTER.x + Math.sin(angle) * 0.7,
      PLATFORM_CENTER.y - 0.06,
      PLATFORM_CENTER.z + Math.cos(angle) * 0.7
    );
    addBeam(root, anchor, tip, 0.072, WOOD_DARK);
  }
}

function addPlatform(root: THREE.Group): void {
  const deck = new THREE.Group();
  deck.position.copy(PLATFORM_CENTER);
  root.add(deck);

  part(deck, DECK_DISC_GEO, WOOD_DARK, 0, 0, 0);
  part(deck, DECK_RIM_GEO, WOOD_DARK, 0, 0.012, 0, Math.PI / 2);
  part(deck, DECK_IRON_RIM_GEO, CAST_IRON, 0, -0.04, 0, Math.PI / 2);
  // Static iron track on which the turntable rotates.
  part(deck, GROOVE_GEO, CAST_IRON, 0, DECK_TOP_LOCAL + 0.004, 0, Math.PI / 2);

  // Top boards laid chord-wise across the round deck, with gaps and slight skew.
  const usable = PLATFORM_RADIUS - 0.08;
  for (let i = 0; i < 9; i++) {
    const x = -0.72 + i * 0.18;
    const chord = Math.sqrt(Math.max(0.08, usable * usable - x * x)) * 2;
    const material = i % 3 === 0 ? WOOD_PALE : i % 2 === 0 ? WOOD : WOOD_DARK;
    const board = part(
      deck, UNIT_BOX_GEO, material,
      x + ((i % 3) - 1) * 0.009, 0.065 + (i % 2) * 0.004, ((i % 2) * 2 - 1) * 0.018,
      0, 0.024 * ((i % 3) - 1), ((i % 2) * 2 - 1) * 0.012
    );
    board.scale.set(0.168, 0.045, chord * (0.95 + (i % 3) * 0.02));
  }

  // Crooked fence: eight uneven posts, a top rail and a palisade of loose boards.
  const postAngles: number[] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i * TAU) / 8 + 0.22;
    postAngles.push(angle);
    const height = 0.28 + (i % 3) * 0.03;
    const post = part(
      deck, UNIT_BOX_GEO, WOOD_DARK,
      Math.sin(angle) * 0.82, DECK_TOP_LOCAL + height * 0.5 - 0.01, Math.cos(angle) * 0.82,
      0.03 * ((i % 2) * 2 - 1), angle, 0.045 * (((i * 2) % 3) - 1)
    );
    post.scale.set(0.075, height, 0.075);
  }
  for (let i = 0; i < 20; i++) {
    if (i === 4 || i === 9 || i === 13) continue;
    const angle = (i * TAU) / 20 + 0.07;
    const height = 0.2 + ((i * 7) % 5) * 0.025;
    const material = i % 5 === 0 ? WOOD_PALE : i % 2 === 0 ? WOOD : WOOD_DARK;
    const board = part(
      deck, UNIT_BOX_GEO, material,
      Math.sin(angle) * 0.822, DECK_TOP_LOCAL + height * 0.5 - 0.005, Math.cos(angle) * 0.822,
      0.025 * (((i * 3) % 3) - 1), angle, 0.055 * ((i % 3) - 1)
    );
    board.scale.set(0.16, height, 0.042);
  }
  for (let i = 0; i < 8; i++) {
    const mid = postAngles[i] + Math.PI / 8;
    const chord = 2 * 0.8 * Math.sin(Math.PI / 8);
    const rail = part(
      deck, UNIT_BOX_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
      Math.sin(mid) * 0.79, DECK_TOP_LOCAL + 0.19 + ((i % 3) - 1) * 0.02, Math.cos(mid) * 0.79,
      0, mid, ((i % 2) * 2 - 1) * 0.035
    );
    rail.scale.set(chord * 1.04, 0.055, 0.06);
  }

  // Lifebuoys hung on the outside of the railing.
  const buoys: readonly (readonly [number, number, number])[] = [
    [0.85, 0.22, 0.8], [2.65, -0.02, 0.86], [4.15, 0.05, 0.78]
  ];
  for (let i = 0; i < buoys.length; i++) {
    const [angle, rise, scale] = buoys[i];
    const buoy = makeLifebuoy();
    buoy.position.set(
      Math.sin(angle) * 0.9, DECK_TOP_LOCAL + 0.18 + rise, Math.cos(angle) * 0.9
    );
    buoy.rotation.set(0.08 * (i % 2 === 0 ? 1 : -1), angle, 0.14 * (i - 1));
    buoy.scale.setScalar(scale);
    deck.add(buoy);
  }
}

function pyramidPositions(count: number, spacing: number): { x: number; y: number }[] {
  if (count <= 0) return [];
  let base = 1;
  while ((base * (base + 1)) / 2 < count) base++;
  const rows: number[] = [];
  let left = count;
  for (let rowSize = base; rowSize > 0 && left > 0; rowSize--) {
    const take = Math.min(rowSize, left);
    rows.push(take);
    left -= take;
  }
  const positions: { x: number; y: number }[] = [];
  const rise = spacing * Math.sqrt(3) * 0.5;
  for (let row = 0; row < rows.length; row++) {
    const rowCount = rows[row];
    for (let i = 0; i < rowCount; i++) {
      positions.push({ x: (i - (rowCount - 1) / 2) * spacing, y: row * rise });
    }
  }
  return positions;
}

function addPivot(root: THREE.Group, maxAmmo: number): {
  pivot: THREE.Group;
  carriage: THREE.Group;
  muzzle: THREE.Object3D;
  cannoneer: PirateCannoneerRig;
  ballSlots: THREE.Mesh[];
} {
  const pivot = new THREE.Group();
  pivot.name = "turretPivot";
  pivot.position.set(PLATFORM_CENTER.x, PLATFORM_CENTER.y + DECK_TOP_LOCAL, PLATFORM_CENTER.z);
  root.add(pivot);

  // Rotating wooden turntable plate with iron rim and bolt heads.
  part(pivot, PIVOT_DISC_GEO, WOOD, 0, PIVOT_DISC_TOP * 0.5, 0, 0, 0.18);
  part(pivot, PIVOT_RIM_GEO, CAST_IRON, 0, PIVOT_DISC_TOP, 0, Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const angle = (i * TAU) / 8;
    part(
      pivot, PIVOT_STUD_GEO, CAST_IRON_DARK,
      Math.sin(angle) * 0.4, PIVOT_DISC_TOP + 0.008, Math.cos(angle) * 0.4
    );
  }

  // Wheeled carriage carrying the thick cast-iron mortar.
  const carriage = new THREE.Group();
  carriage.name = "carriage";
  carriage.position.set(0, CARRIAGE_BASE_Y, CARRIAGE_BASE_Z);
  pivot.add(carriage);

  part(carriage, CARRIAGE_BED_GEO, WOOD_DARK, 0, 0.17, -0.02);
  part(carriage, UNIT_BOX_GEO, WOOD, 0, 0.225, 0.1, 0, 0, 0.02).scale.set(0.36, 0.035, 0.12);
  part(carriage, UNIT_BOX_GEO, CAST_IRON_DARK, 0, 0.225, -0.17).scale.set(0.4, 0.03, 0.07);
  for (const z of [-0.2, 0.2]) {
    part(carriage, AXLE_GEO, CAST_IRON_DARK, 0, 0.085, z, 0, 0, Math.PI / 2);
  }
  for (const side of [-1, 1]) {
    part(carriage, CARRIAGE_CHEEK_GEO, WOOD, side * 0.17, 0.32, -0.04, 0, 0, side * 0.02);
    part(carriage, UNIT_BOX_GEO, CAST_IRON_DARK, side * 0.212, 0.31, -0.04).scale.set(0.016, 0.22, 0.07);
    part(carriage, UNIT_BOX_GEO, CAST_IRON, side * 0.212, 0.25, 0.05).scale.set(0.016, 0.07, 0.08);
    for (const z of [-0.2, 0.2]) {
      part(carriage, WHEEL_GEO, WOOD_DARK, side * 0.245, 0.085, z, 0, 0, Math.PI / 2);
      part(carriage, WHEEL_RIM_GEO, CAST_IRON_DARK, side * 0.245, 0.085, z, 0, Math.PI / 2);
      part(carriage, HUB_GEO, CAST_IRON, side * 0.245, 0.085, z, 0, 0, Math.PI / 2);
    }
  }
  // Trunnion pins through the cheek boards.
  part(carriage, TRUNNION_GEO, CAST_IRON_DARK, 0, 0.42, -0.02, 0, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    part(carriage, TRUNNION_CAP_GEO, CAST_IRON, side * 0.222, 0.42, -0.02, 0, 0, Math.PI / 2);
  }

  const barrel = new THREE.Group();
  barrel.position.set(0, 0.42, -0.02);
  barrel.rotation.x = Math.PI / 2 - MORTAR_ELEVATION;
  carriage.add(barrel);
  part(barrel, BARREL_BODY_GEO, CAST_IRON, 0, 0.05, 0);
  part(barrel, BARREL_BREECH_GEO, CAST_IRON, 0, -0.16, 0, 0, 0, 0).scale.set(1, 0.92, 1);
  part(barrel, BARREL_KNOB_GEO, CAST_IRON_DARK, 0, -0.255, 0);
  part(barrel, BARREL_FLARE_GEO, CAST_IRON, 0, 0.27, 0);
  part(barrel, MUZZLE_RING_GEO, CAST_IRON_DARK, 0, 0.338, 0, Math.PI / 2);
  part(barrel, BARREL_BORE_GEO, TUNNEL_DARK, 0, 0.339, 0);
  for (const [y, geometry] of [
    [-0.08, BARREL_BAND_BIG_GEO], [0.06, BARREL_BAND_MID_GEO], [0.17, BARREL_BAND_SMALL_GEO]
  ] as const) {
    part(barrel, geometry, CAST_IRON_DARK, 0, y, 0, Math.PI / 2);
  }
  // Marker at the mortar mouth; its local +Y is the bore direction.
  const muzzle = new THREE.Object3D();
  muzzle.name = "muzzle";
  muzzle.position.set(0, 0.35, 0);
  barrel.add(muzzle);

  // Pirate cannoneer with the absurdly huge captain's tricorn, standing on the turntable.
  const cannoneer = createPirateCannoneerRig();
  cannoneer.root.position.copy(CANNONEER_BASE);
  cannoneer.root.rotation.y = CANNONEER_YAW;
  cannoneer.root.scale.setScalar(CANNONEER_SCALE);
  pivot.add(cannoneer.root);

  // Ammo pyramid on a small plank behind the cannoneer, one ball per unit of ammo.
  const pyramid = new THREE.Group();
  pyramid.position.copy(PYRAMID_POSITION);
  pyramid.rotation.y = PYRAMID_YAW;
  pivot.add(pyramid);
  part(pyramid, PYRAMID_TRAY_GEO, WOOD_DARK, 0, PYRAMID_TRAY_TOP * 0.5, 0);
  part(pyramid, UNIT_BOX_GEO, WOOD, 0, PYRAMID_TRAY_TOP + 0.01, 0.088).scale.set(0.5, 0.03, 0.03);
  part(pyramid, UNIT_BOX_GEO, WOOD, 0, PYRAMID_TRAY_TOP + 0.01, -0.088).scale.set(0.5, 0.03, 0.03);
  const ballSlots: THREE.Mesh[] = [];
  const slots = pyramidPositions(maxAmmo, BALL_SPACING);
  for (let i = 0; i < slots.length; i++) {
    const ball = part(
      pyramid, BALL_GEO, BALL,
      slots[i].x, PYRAMID_TRAY_TOP + BALL_RADIUS + slots[i].y, 0
    );
    ball.visible = false;
    ballSlots.push(ball);
  }

  return { pivot, carriage, muzzle, cannoneer, ballSlots };
}

/**
 * Tall, crooked wooden falconet tower on heavy splayed piles: a plank-clad
 * shaft bound by cast-iron hoops, a wide round deck ringed by crooked boards
 * and lifebuoys, and a rotating turret pivot with a fat cast-iron mortar, a
 * huge-hatted pirate cannoneer and a real-ammo cannonball pyramid.
 */
export function createFalconetTowerModel(maxAmmo: number): FalconetTowerModel {
  const root = new THREE.Group();
  root.name = "falconet-tower";
  addCrookedDeck(root, 7, WOOD_DARK, WOOD, 1.92, 1.92);
  addPiles(root);
  addShaft(root);
  addPlatform(root);
  const { pivot, carriage, muzzle, cannoneer, ballSlots } = addPivot(root, maxAmmo);

  enableShadows(root);
  // Everything on the pivot turns, recoils or toggles as an indicator: keep it out of
  // the cached shadow map so animations never need a per-frame shadow invalidation.
  disableShadows(pivot);

  return {
    root,
    turretPivot: pivot,
    carriage,
    muzzle,
    cannoneer,
    cannoneerBase: CANNONEER_BASE.clone(),
    ballSlots,
    carriageBaseY: CARRIAGE_BASE_Y,
    carriageBaseZ: CARRIAGE_BASE_Z
  };
}
