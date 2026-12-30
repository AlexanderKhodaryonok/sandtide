import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { shortestAngleDelta } from "../../utils/angles";
import { clamp01 } from "../../utils/workerMotion";
import { BuildingModel } from "./BuildingModel";
import {
  BAMBOO, BONE, CANVAS, CANVAS_DARK, FISH_BELLY, FISH_BLUE, FISH_EYE, FISH_SILVER,
  OCHRE, ROPE, SCARLET, TURQUOISE, UNIT_BOX_GEO, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCurvedTube, addRope, disableShadows, enableShadows, part
} from "./BuildingParts";
import { createSawmillPirateRig, SAWMILL_PIRATE_LAYOUT } from "./SawmillPirate";

const HUT_DEF = getBuildingDef(BuildingType.FishermanHut);
const OUTPUT_MAX = HUT_DEF.outputBufferMax;
const CYCLE_TICKS = Math.max(1, HUT_DEF.cycleTicks);
const BASKET_SLOTS_A = Math.ceil(OUTPUT_MAX / 2);
const BASKET_SLOTS_B = OUTPUT_MAX - BASKET_SLOTS_A;

const HALF_PI = Math.PI / 2;
const TWO_PI = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// Walking surface of the pier. The lower frames and stilt tops sit underneath it.
const DECK_Y = 0.4;
const WALK_Y = 0.405;
const JOIST_Y = 0.32;
const BOARD_THICKNESS = 0.055;
const DECK_FRONT = 0.55;

// Entrance lane on +Z stays empty from the end of the gangway to the access arrow.
const RAMP_END_Z = 0.955;

// The two fish baskets flank the gangway, leaving the centre corridor open.
const BASKET_A_X = -0.55;
const BASKET_B_X = 0.55;
const BASKET_Z = 0.28;
const DROP_A_X = -0.18;
const DROP_B_X = 0.18;
const DROP_Z = 0.25;

// Built-in fisherman.
const PIRATE_SCALE = 0.72;
const REST_X = -0.3;
const REST_Z = -0.43;
const REST_YAW = 0.35;
const ROD_STAND_X = 0.35;
const ROD_STAND_Z = -0.14;
const ROD_YAW = HALF_PI;
const CARRY_REACH = 0.27;
const CARRY_HEIGHT = 0.34;

// Work cycle stages as fractions of the building's production cycle.
const WALK_TO_ROD_END = 0.18;
const WATCH_END = 0.4;
const BITE_END = 0.58;
const HAUL_END = 0.68;
const CARRY_END = 0.86;
const DROP_END = 0.91;

// Giant bamboo rod rooted at the eastern edge, curved out past the footprint.
const ROD_BASE = new THREE.Vector3(0.58, 0.47, -0.15);
const ROD_TIP = new THREE.Vector3(0.98, 1.0, 0.25);
const LINE_LENGTH = 1.33;
const BOBBER_X = ROD_BASE.x + ROD_TIP.x;
const BOBBER_Y = ROD_BASE.y + ROD_TIP.y - LINE_LENGTH;
const BOBBER_Z = ROD_BASE.z + ROD_TIP.z;
const RIPPLE_Y = 0.03;

const ROD_POINTS: readonly THREE.Vector3[] = [
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0.16, 0.26, 0.04),
  new THREE.Vector3(0.35, 0.56, 0.08),
  new THREE.Vector3(0.55, 0.82, 0.13),
  new THREE.Vector3(0.74, 1.0, 0.19),
  new THREE.Vector3(0.88, 1.07, 0.22),
  new THREE.Vector3(0.98, 1.0, 0.25)
];
const ROD_RADII = [0.065, 0.058, 0.05, 0.041, 0.031, 0.023, 0.014];

// Sailcloth canopy over the rear of the pier, sloping down toward the open front.
const CANOPY_BL = new THREE.Vector3(-0.84, 1.5, -0.84);
const CANOPY_BR = new THREE.Vector3(0.74, 1.34, -0.86);
const CANOPY_FR = new THREE.Vector3(0.64, 1.1, 0.08);
const CANOPY_FL = new THREE.Vector3(-0.76, 1.2, 0.16);
const CANOPY_SAG = 0.2;

const TAPERED_POLE_GEO = new THREE.CylinderGeometry(0.76, 1, 1, 7);
const CYLINDER_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);
const TORUS_HOOP_GEO = new THREE.TorusGeometry(1, 0.08, 5, 16);
const RIPPLE_GEO = new THREE.TorusGeometry(0.15, 0.011, 4, 16);
const BASKET_FLOOR_GEO = new THREE.CylinderGeometry(0.155, 0.145, 0.028, 12);
const BOBBER_GEO = new THREE.SphereGeometry(0.074, 10, 8);
const BOBBER_CAP_GEO = new THREE.SphereGeometry(0.078, 10, 6, 0, TWO_PI, 0, Math.PI * 0.56);

const FISH_BODY_GEO = new THREE.SphereGeometry(0.075, 9, 7);
const FISH_BELLY_GEO = new THREE.SphereGeometry(0.066, 8, 5);
const FISH_TAIL_GEO = new THREE.ConeGeometry(0.055, 0.095, 5);
const FISH_FIN_GEO = new THREE.ConeGeometry(0.032, 0.07, 4);
const FISH_EYE_GEO = new THREE.SphereGeometry(0.012, 6, 4);

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function smooth01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function angleLerp(from: number, to: number, t: number): number {
  return from + shortestAngleDelta(from, to) * t;
}

function makeRodSegmentGeometry(
  from: THREE.Vector3, to: THREE.Vector3, radiusFrom: number, radiusTo: number
): THREE.BufferGeometry {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const geometry = new THREE.CylinderGeometry(radiusTo, radiusFrom, length, 8);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize());
  geometry.applyQuaternion(quaternion);
  const middle = from.clone().addScaledVector(direction, 0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry;
}

function makeRodCollarGeometry(
  point: THREE.Vector3, direction: THREE.Vector3, radius: number, length: number
): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 8);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize()));
  geometry.translate(point.x, point.y, point.z);
  return geometry;
}

const ROD_SEGMENT_GEOS: readonly THREE.BufferGeometry[] = ROD_POINTS.slice(0, -1).map(
  (point, i) => makeRodSegmentGeometry(point, ROD_POINTS[i + 1], ROD_RADII[i], ROD_RADII[i + 1])
);
const ROD_NODE_GEOS: readonly THREE.BufferGeometry[] = ROD_POINTS.slice(1, -1).map((point, i) => {
  const index = i + 1;
  const direction = ROD_POINTS[index + 1].clone().sub(ROD_POINTS[index - 1]);
  return makeRodCollarGeometry(point, direction, ROD_RADII[index] * 1.22, 0.048);
});
const ROD_HANDLE_GEOS: readonly THREE.BufferGeometry[] = [0.13, 0.29].map((t) => {
  const point = ROD_POINTS[0].clone().lerp(ROD_POINTS[1], t);
  return makeRodCollarGeometry(point, ROD_POINTS[1].clone().sub(ROD_POINTS[0]), 0.079, 0.06);
});

function addRoundBeam(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  geometry: THREE.BufferGeometry = TAPERED_POLE_GEO
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  mesh.scale.set(radius, length, radius);
  parent.add(mesh);
  return mesh;
}

function addBoardBetween(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  width: number,
  thickness: number,
  material: THREE.Material
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const mesh = new THREE.Mesh(UNIT_BOX_GEO, material);
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(Z_AXIS, direction.normalize());
  mesh.scale.set(width, thickness, length);
  parent.add(mesh);
  return mesh;
}

function addLashingBand(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  t: number,
  radius: number
): void {
  const a = from.clone().lerp(to, t - 0.025);
  const b = from.clone().lerp(to, t + 0.025);
  addRoundBeam(parent, a, b, radius, ROPE, CYLINDER_GEO);
}

/** Generates a sagging, slightly wavy sailcloth patch from the canopy's four corners. */
function makeClothGeometry(
  cols: number, rows: number,
  u0: number, u1: number, v0: number, v1: number,
  lift: number, raggedCorner: boolean
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rows; r++) {
    const v = lerp(v0, v1, r / rows);
    for (let c = 0; c <= cols; c++) {
      const u = lerp(u0, u1, c / cols);
      const backX = lerp(CANOPY_BL.x, CANOPY_BR.x, u);
      const backY = lerp(CANOPY_BL.y, CANOPY_BR.y, u);
      const backZ = lerp(CANOPY_BL.z, CANOPY_BR.z, u);
      const frontX = lerp(CANOPY_FL.x, CANOPY_FR.x, u);
      const frontY = lerp(CANOPY_FL.y, CANOPY_FR.y, u);
      const frontZ = lerp(CANOPY_FL.z, CANOPY_FR.z, u);
      const x = lerp(backX, frontX, v);
      const z = lerp(backZ, frontZ, v);
      const y = lerp(backY, frontY, v)
        - CANOPY_SAG * Math.sin(Math.PI * u) * Math.sin(Math.PI * v)
        + lift + 0.018 * Math.sin(u * 7.3 + v * 4.7);
      positions.push(x, y, z);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (raggedCorner && r === rows - 1 && c === cols - 1) continue;
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 1;
      const e = d + 1;
      indices.push(a, d, b);
      if (!(raggedCorner && r === rows - 1 && c === cols - 2)) indices.push(b, d, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeFish(index: number): THREE.Group {
  const fish = new THREE.Group();
  const main = index % 2 === 0 ? FISH_BLUE : FISH_SILVER;
  const body = part(fish, FISH_BODY_GEO, main, 0, 0, 0);
  body.scale.set(1.45, 0.82, 0.62);
  const belly = part(fish, FISH_BELLY_GEO, FISH_BELLY, 0.01, -0.012, 0);
  belly.scale.set(1.35, 0.52, 0.66);
  const tail = part(fish, FISH_TAIL_GEO, main, -0.155, 0.01, 0, 0, 0, HALF_PI);
  tail.scale.set(1, 1, 0.45);
  const fin = part(fish, FISH_FIN_GEO, main, 0, 0.062, 0);
  fin.scale.set(1, 1, 0.35);
  part(fish, FISH_EYE_GEO, FISH_EYE, 0.068, 0.014, 0.038);
  part(fish, FISH_EYE_GEO, FISH_EYE, 0.068, 0.014, -0.038);
  return fish;
}

/**
 * Fisherman's pier: a crooked boardwalk on lashed stilts with an open patched-sail
 * canopy, a giant segmented bamboo rod fishing over the side, and two woven baskets
 * whose stacked fish slots follow the building's real output buffer.
 */
class FishermanHutModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly rodPivot = new THREE.Group();
  private readonly tipPivot = new THREE.Group();
  private readonly bobber = new THREE.Group();
  private readonly rippleRoot = new THREE.Group();
  private readonly ripples: THREE.Mesh[] = [];
  private readonly pirate = createSawmillPirateRig();
  private readonly caughtFish = makeFish(1);
  private readonly fishSlots: THREE.Group[] = [];
  private readonly baskets: THREE.Group[] = [];
  private fishCount = 0;
  private workTicks = 0;
  private lastTime: number | null = null;
  private wasWorking = false;
  private activity = 0;
  private targetBasket = 0;
  private carryLatched = false;

  public constructor() {
    this.buildPier();
    this.buildCanopy();
    this.buildRod();
    this.buildPirate();
    this.buildBaskets();
    this.rodPivot.name = "fishing-rod";
    this.rippleRoot.name = "fishing-ripples";
    this.caughtFish.name = "caught-fish";
    this.caughtFish.visible = false;
    this.root.add(this.caughtFish);

    enableShadows(this.root);
    // Animated hardware, indicator fish and stock baskets never enter the cached shadow map.
    disableShadows(this.rodPivot);
    disableShadows(this.rippleRoot);
    disableShadows(this.pirate.root);
    disableShadows(this.caughtFish);
    for (const basket of this.baskets) disableShadows(basket);
  }

  private addDeckBoard(
    left: number, right: number, z: number, depth: number, material: THREE.Material,
    yaw: number, roll: number, pitch: number, lift: number
  ): void {
    const board = part(
      this.root, UNIT_BOX_GEO, material,
      (left + right) * 0.5, DECK_Y - BOARD_THICKNESS * 0.5 + lift, z,
      pitch, yaw, roll
    );
    board.scale.set(right - left, BOARD_THICKNESS, depth);
  }

  private buildPier(): void {
    // Main deck: uneven boards running across the pier with open seams between them.
    this.addDeckBoard(-0.78, 0.7, -0.86, 0.16, WOOD_DARK, 0.018, -0.02, 0.008, 0.004);
    this.addDeckBoard(-0.82, 0.64, -0.67, 0.17, WOOD, -0.024, 0.026, -0.012, -0.002);
    this.addDeckBoard(-0.75, 0.75, -0.48, 0.158, WOOD_PALE, 0.014, 0.015, 0.016, 0.006);
    this.addDeckBoard(-0.805, -0.025, -0.295, 0.155, WOOD, 0.016, -0.018, 0.01, 0.001);
    this.addDeckBoard(0.015, 0.735, -0.285, 0.16, WOOD_DARK, -0.02, 0.02, -0.011, -0.003);
    this.addDeckBoard(-0.79, 0.69, -0.1, 0.166, WOOD, -0.016, -0.024, 0.01, -0.004);
    this.addDeckBoard(-0.83, 0.72, 0.09, 0.162, WOOD_PALE, 0.022, 0.02, -0.014, 0.002);
    this.addDeckBoard(-0.74, 0.66, 0.28, 0.168, WOOD, -0.02, 0.03, 0.009, 0.003);
    this.addDeckBoard(-0.69, 0.59, 0.47, 0.16, WOOD_DARK, 0.016, -0.018, 0.014, -0.003);

    // Small nailed repair boards sitting on top of the deck.
    const patchA = part(this.root, UNIT_BOX_GEO, WOOD_PALE, -0.47, DECK_Y + 0.026, 0.37, 0.01, 0.28, 0.02);
    patchA.scale.set(0.42, 0.022, 0.07);
    const patchB = part(this.root, UNIT_BOX_GEO, WOOD, 0.43, DECK_Y + 0.025, -0.57, -0.008, -0.22, -0.015);
    patchB.scale.set(0.36, 0.022, 0.065);

    // Dark joists and stringers carry the planks over the gaps.
    for (const z of [-0.74, -0.25, 0.22, 0.45]) {
      const joist = part(this.root, UNIT_BOX_GEO, WOOD_DARK, 0.0, JOIST_Y, z, 0, 0.012 * Math.sign(z), 0);
      joist.scale.set(1.45, 0.075, 0.085);
    }
    addBeam(
      this.root, new THREE.Vector3(-0.58, JOIST_Y - 0.025, -0.82),
      new THREE.Vector3(-0.58, JOIST_Y - 0.025, 0.44), 0.075, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.6, JOIST_Y - 0.028, -0.8),
      new THREE.Vector3(0.6, JOIST_Y - 0.028, 0.42), 0.075, WOOD_DARK
    );

    // Crooked stilts all finish exactly on y = 0 and disappear into the joists above.
    const stilts: readonly (readonly [number, number, number, number, number])[] = [
      [-0.64, -0.76, -0.58, -0.71, 0.068],
      [0.64, -0.78, 0.59, -0.72, 0.06],
      [-0.66, 0.3, -0.59, 0.34, 0.064],
      [0.66, 0.36, 0.59, 0.34, 0.056],
      [-0.08, -0.77, -0.12, -0.73, 0.05],
      [0.1, -0.36, 0.08, -0.37, 0.047],
      [-0.16, -0.08, -0.12, -0.1, 0.052],
      [0.18, 0.06, 0.22, 0.04, 0.05],
      [0.0, 0.44, 0.04, 0.38, 0.042]
    ];
    for (let i = 0; i < stilts.length; i++) {
      const [gx, gz, tx, tz, radius] = stilts[i];
      const from = new THREE.Vector3(gx, 0, gz);
      const to = new THREE.Vector3(tx, JOIST_Y, tz);
      addRoundBeam(this.root, from, to, radius, i % 2 === 0 ? WOOD_DARK : WOOD);
      addLashingBand(this.root, from, to, 0.87, radius + 0.009);
      addLashingBand(this.root, from, to, 0.92, radius + 0.009);
    }

    // Diagonal braces live on the side and rear faces, clear of the south entrance.
    addBeam(
      this.root, new THREE.Vector3(-0.63, 0.12, 0.24),
      new THREE.Vector3(-0.6, 0.29, -0.7), 0.044, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.63, 0.09, 0.28),
      new THREE.Vector3(0.6, 0.28, -0.71), 0.042, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(-0.6, 0.1, -0.73),
      new THREE.Vector3(0.62, 0.29, -0.73), 0.04, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.62, 0.11, -0.75),
      new THREE.Vector3(-0.59, 0.29, -0.72), 0.04, WOOD_DARK
    );

    // Short crooked gangway down to the beach. Nothing is placed past RAMP_END_Z.
    const gangway: readonly (readonly [number, number, number, number, number, THREE.Material])[] = [
      [-0.17, -0.175, 0.06, 0.925, 0.0, WOOD_DARK],
      [-0.06, -0.055, 0.085, 0.94, 0.012, WOOD],
      [0.055, 0.065, 0.07, 0.935, -0.014, WOOD_PALE],
      [0.165, 0.16, 0.095, 0.92, 0.018, WOOD]
    ];
    for (const [startX, endX, endY, endZ, side, material] of gangway) {
      addBoardBetween(
        this.root,
        new THREE.Vector3(startX, DECK_Y + 0.008, 0.555 + Math.abs(startX) * 0.015),
        new THREE.Vector3(endX, endY, Math.min(endZ + side, RAMP_END_Z)),
        0.092, 0.036, material
      );
    }
    const sleeper = part(this.root, UNIT_BOX_GEO, WOOD_DARK, 0, 0.025, 0.89);
    sleeper.scale.set(0.42, 0.045, 0.06);
    sleeper.rotation.y = 0.035;
  }

  private buildCanopy(): void {
    const posts: readonly (readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Material])[] = [
      [
        new THREE.Vector3(-0.64, WALK_Y, -0.68),
        new THREE.Vector3(-0.72, 1.0, -0.78),
        CANOPY_BL, WOOD_DARK
      ],
      [
        new THREE.Vector3(0.62, WALK_Y, -0.7),
        new THREE.Vector3(0.68, 0.92, -0.79),
        CANOPY_BR, WOOD
      ],
      [
        new THREE.Vector3(0.67, WALK_Y, -0.26),
        new THREE.Vector3(0.7, 0.74, -0.12),
        CANOPY_FR, WOOD_DARK
      ],
      [
        new THREE.Vector3(-0.66, WALK_Y, -0.28),
        new THREE.Vector3(-0.72, 0.8, -0.1),
        CANOPY_FL, WOOD
      ]
    ];
    for (const [base, middle, top, material] of posts) {
      addRoundBeam(this.root, base, middle, 0.047, material);
      addRoundBeam(this.root, middle, top, 0.042, material);
      addLashingBand(this.root, base, middle, 0.9, 0.047);
      addLashingBand(this.root, middle, top, 0.86, 0.042);
    }

    // Bamboo spars along the cloth edges.
    addRoundBeam(this.root, CANOPY_BL, CANOPY_BR, 0.026, BAMBOO, CYLINDER_GEO);
    addRoundBeam(this.root, CANOPY_BL, CANOPY_FL, 0.024, BAMBOO, CYLINDER_GEO);
    addRoundBeam(this.root, CANOPY_BR, CANOPY_FR, 0.023, BAMBOO, CYLINDER_GEO);
    addRoundBeam(this.root, CANOPY_FL, CANOPY_FR, 0.026, BAMBOO, CYLINDER_GEO);

    const mainCloth = new THREE.Mesh(
      makeClothGeometry(6, 5, 0, 1, 0, 1, 0, true), CANVAS
    );
    this.root.add(mainCloth);
    const darkCloth = new THREE.Mesh(
      makeClothGeometry(3, 3, 0, 0.56, 0, 0.55, 0.016, false), CANVAS_DARK
    );
    this.root.add(darkCloth);

    const patches: readonly (readonly [number, number, number, number, THREE.Material])[] = [
      [0.12, 0.28, 0.25, 0.45, SCARLET],
      [0.57, 0.74, 0.48, 0.66, OCHRE],
      [0.38, 0.5, 0.08, 0.22, TURQUOISE]
    ];
    for (const [u0, u1, v0, v1, material] of patches) {
      this.root.add(new THREE.Mesh(makeClothGeometry(2, 2, u0, u1, v0, v1, 0.032, false), material));
    }

    // Rope stays pull the sailcloth down to small deck stakes.
    const stays: readonly (readonly [THREE.Vector3, THREE.Vector3])[] = [
      [CANOPY_BL, new THREE.Vector3(-0.8, WALK_Y, -0.86)],
      [CANOPY_BR, new THREE.Vector3(0.74, WALK_Y, -0.64)],
      [CANOPY_FL, new THREE.Vector3(-0.8, WALK_Y, 0.42)],
      [CANOPY_FR, new THREE.Vector3(0.74, WALK_Y, 0.02)]
    ];
    for (const [top, anchor] of stays) {
      const pegTop = new THREE.Vector3(anchor.x, anchor.y + 0.1, anchor.z);
      addRoundBeam(this.root, new THREE.Vector3(anchor.x, DECK_Y - 0.03, anchor.z), pegTop, 0.022, WOOD_DARK);
      addRope(this.root, top, new THREE.Vector3(anchor.x, anchor.y + 0.07, anchor.z), 0.011, ROPE);
    }

  }

  private buildRod(): void {
    // Crossed deck foot and a lashed rest hold the butt of the giant rod.
    addBeam(
      this.root, new THREE.Vector3(0.47, DECK_Y + 0.025, -0.17),
      new THREE.Vector3(0.76, DECK_Y + 0.025, -0.13), 0.058, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.64, DECK_Y + 0.02, -0.3),
      new THREE.Vector3(0.61, DECK_Y + 0.02, 0.01), 0.054, WOOD
    );
    const restBase = new THREE.Vector3(0.65, DECK_Y - 0.01, -0.165);
    const restTop = new THREE.Vector3(0.625, 0.575, -0.15);
    addRoundBeam(this.root, restBase, restTop, 0.038, WOOD_DARK);
    addLashingBand(this.root, restBase, restTop, 0.82, 0.046);

    this.rodPivot.position.copy(ROD_BASE);
    this.root.add(this.rodPivot);
    for (const geometry of ROD_SEGMENT_GEOS) part(this.rodPivot, geometry, BAMBOO, 0, 0, 0);
    for (const geometry of ROD_NODE_GEOS) part(this.rodPivot, geometry, OCHRE, 0, 0, 0);
    for (const geometry of ROD_HANDLE_GEOS) part(this.rodPivot, geometry, ROPE, 0, 0, 0);

    // Small wooden reel on the handle side.
    const reel = part(this.rodPivot, CYLINDER_GEO, WOOD_DARK, 0.185, 0.245, 0.065, HALF_PI, 0, 0);
    reel.scale.set(0.055, 0.042, 0.055);
    const reelHub = part(this.rodPivot, CYLINDER_GEO, OCHRE, 0.185, 0.245, 0.07, HALF_PI, 0, 0);
    reelHub.scale.set(0.024, 0.054, 0.024);
    const reelHandle = part(this.rodPivot, CYLINDER_GEO, WOOD_PALE, 0.225, 0.265, 0.095, 0.3, 0, 0);
    reelHandle.scale.set(0.012, 0.055, 0.012);

    // Tip pivot lets the line hang plumb while the bamboo rod sways above it.
    this.tipPivot.position.copy(ROD_TIP);
    this.rodPivot.add(this.tipPivot);
    const line = part(this.tipPivot, CYLINDER_GEO, BONE, 0, -LINE_LENGTH * 0.5, 0);
    line.scale.set(0.007, LINE_LENGTH, 0.007);

    this.bobber.position.set(0, -LINE_LENGTH, 0);
    this.tipPivot.add(this.bobber);
    const floatBody = part(this.bobber, BOBBER_GEO, BONE, 0, -0.012, 0);
    floatBody.scale.set(1, 1.22, 0.95);
    part(this.bobber, BOBBER_CAP_GEO, SCARLET, 0, 0.012, 0);
    const stem = part(this.bobber, CYLINDER_GEO, WOOD_DARK, 0, 0.06, 0);
    stem.scale.set(0.012, 0.2, 0.012);
    const weight = part(this.bobber, CYLINDER_GEO, WOOD_DARK, 0, -0.1, 0);
    weight.scale.set(0.02, 0.045, 0.02);

    this.rippleRoot.position.set(BOBBER_X, RIPPLE_Y, BOBBER_Z);
    this.root.add(this.rippleRoot);
    for (let i = 0; i < 3; i++) {
      const ring = part(
        this.rippleRoot, RIPPLE_GEO, i === 0 ? BONE : TURQUOISE, 0, 0, 0, HALF_PI, 0, 0
      );
      ring.visible = i === 0;
      this.ripples.push(ring);
    }
  }

  private buildPirate(): void {
    this.pirate.root.name = "fisherman-pirate";
    this.pirate.root.position.set(REST_X, WALK_Y, REST_Z);
    this.pirate.root.rotation.y = REST_YAW;
    this.pirate.root.scale.setScalar(PIRATE_SCALE);
    this.root.add(this.pirate.root);
    this.caughtFish.scale.setScalar(1.15);
  }

  private addBasket(
    capacity: number, slotOffset: number, x: number, z: number,
    scale: number, yaw: number, roll: number, phase: number
  ): void {
    const basket = new THREE.Group();
    basket.name = slotOffset === 0 ? "fish-basket-a" : "fish-basket-b";
    basket.position.set(x, WALK_Y, z);
    basket.rotation.set(0, yaw, roll);
    basket.scale.setScalar(scale);
    this.root.add(basket);
    this.baskets.push(basket);

    part(basket, BASKET_FLOOR_GEO, WOOD_DARK, 0, 0.025, 0);
    const bottomRadius = 0.148;
    const topRadius = 0.218;
    const height = 0.17;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * TWO_PI + phase;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      addRoundBeam(
        basket,
        new THREE.Vector3(cos * bottomRadius, 0.018, sin * bottomRadius),
        new THREE.Vector3(cos * topRadius, height, sin * topRadius),
        i % 2 === 0 ? 0.012 : 0.0105,
        i % 2 === 0 ? OCHRE : WOOD_PALE,
        CYLINDER_GEO
      );
    }
    for (let i = 0; i < 4; i++) {
      const t = 0.27 + i * 0.23;
      const radius = lerp(bottomRadius, topRadius, t) + 0.004;
      const hoop = part(
        basket, TORUS_HOOP_GEO, i % 2 === 0 ? OCHRE : ROPE, 0, t * height + 0.008, 0, HALF_PI, 0, 0
      );
      hoop.scale.setScalar(radius);
    }
    const rim = part(basket, TORUS_HOOP_GEO, ROPE, 0, height, 0, HALF_PI, 0, 0);
    rim.scale.setScalar(topRadius + 0.008);

    addCurvedTube(
      basket,
      [
        new THREE.Vector3(0, height - 0.02, -topRadius),
        new THREE.Vector3(0, height + 0.14, 0),
        new THREE.Vector3(0, height - 0.02, topRadius)
      ],
      0.011, ROPE, 10, 5
    );

    for (let i = 0; i < capacity; i++) {
      const layer = Math.floor(i / 2);
      const slot = i % 2;
      const inLayer = Math.min(2, capacity - layer * 2);
      const fish = makeFish(slotOffset + i);
      fish.name = `fish-slot-${slotOffset + i}`;
      const fx = inLayer === 2 ? (slot === 0 ? -0.07 : 0.07) : 0;
      const fz = inLayer === 2 ? (slot === 0 ? 0.02 : -0.02) : -0.055;
      fish.position.set(fx, 0.108 + layer * 0.075, fz);
      fish.rotation.set(
        layer === 0 ? 0.03 : -0.05,
        inLayer === 2
          ? (slot === 0 ? -HALF_PI + 0.16 : HALF_PI - 0.2)
          : (layer % 2 === 0 ? 0.28 : -0.4),
        layer === 0 ? 0.04 : -0.06
      );
      fish.scale.setScalar(0.92);
      fish.visible = false;
      basket.add(fish);
      this.fishSlots.push(fish);
    }
  }

  private buildBaskets(): void {
    this.addBasket(BASKET_SLOTS_A, 0, BASKET_A_X, BASKET_Z, 0.98, 0.14, -0.035, 0.1);
    this.addBasket(BASKET_SLOTS_B, BASKET_SLOTS_A, BASKET_B_X, BASKET_Z, 0.91, -0.18, 0.04, 0.35);
  }

  public sync(building: Building): void {
    const fill = clamp01(building.getOutputFill());
    const count = Math.min(OUTPUT_MAX, Math.max(0, Math.round(fill * OUTPUT_MAX)));
    this.fishCount = count;
    for (let i = 0; i < this.fishSlots.length; i++) {
      this.fishSlots[i].visible = i < count;
    }
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;

    if (working) {
      if (!this.wasWorking) {
        this.workTicks = 0;
        this.carryLatched = false;
      } else {
        this.workTicks = (this.workTicks + elapsed) % CYCLE_TICKS;
      }
      this.activity = Math.min(1, this.activity + elapsed * 0.08);
    } else {
      this.activity = Math.max(0, this.activity - elapsed * 0.07);
    }
    this.wasWorking = working;

    const t = this.workTicks / CYCLE_TICKS;
    if (t < HAUL_END) {
      this.carryLatched = false;
    } else if (!this.carryLatched) {
      this.targetBasket = this.fishCount < BASKET_SLOTS_A ? 0 : 1;
      this.carryLatched = true;
    }

    this.animateRod(timeTicks, t);
    this.animatePirate(timeTicks, working, t);
  }

  private animateRod(timeTicks: number, t: number): void {
    let biteEnv = 0;
    let biteJerk = 0;
    let haulLift = 0;
    if (t >= WATCH_END && t < BITE_END) {
      const u = (t - WATCH_END) / (BITE_END - WATCH_END);
      biteEnv = Math.sin(Math.PI * u);
      biteJerk = Math.sin(u * Math.PI * 6) * biteEnv;
    } else if (t >= BITE_END && t < HAUL_END) {
      const u = (t - BITE_END) / (HAUL_END - BITE_END);
      haulLift = Math.sin(Math.PI * u);
    }

    const swayA = Math.sin(timeTicks * 0.045);
    const swayB = Math.sin(timeTicks * 0.061 + 1.7);
    this.rodPivot.rotation.set(
      swayB * 0.011 + this.activity * biteJerk * 0.02,
      Math.sin(timeTicks * 0.033) * 0.012,
      0.025 + swayA * 0.014 + this.activity * (-biteJerk * 0.055 + haulLift * 0.075)
    );
    this.tipPivot.rotation.set(-this.rodPivot.rotation.x, 0, -this.rodPivot.rotation.z);

    const dip = this.activity * biteEnv * -0.075;
    this.bobber.position.y = -LINE_LENGTH + swayA * 0.022 + dip;
    this.bobber.rotation.z = swayB * 0.08 + this.activity * biteJerk * 0.14;

    for (let i = 0; i < this.ripples.length; i++) {
      const ring = this.ripples[i];
      const speed = this.activity > 0.05 ? 0.055 : 0.022;
      const phase = (timeTicks * speed + i * 0.34) % 1;
      const visible = this.activity > 0.05 ? phase < 0.8 : i === 0 && phase < 0.7;
      ring.visible = visible;
      if (!visible) continue;
      const scale = this.activity > 0.05 ? 0.55 + phase * 1.1 : 0.5 + phase * 0.75;
      ring.scale.set(scale, scale, 1);
    }
  }

  private animatePirate(timeTicks: number, working: boolean, t: number): void {
    const dropX = this.targetBasket === 0 ? DROP_A_X : DROP_B_X;
    const dropYaw = this.targetBasket === 0 ? -HALF_PI : HALF_PI;

    let wX = REST_X;
    let wZ = REST_Z;
    let wYaw = REST_YAW;
    let wLegL = 0;
    let wLegR = 0;
    let wArmLX = 0.04;
    let wArmRX = 0.04;
    let wArmLZ = -0.14;
    let wArmRZ = 0.14;
    let wForeL = 0.08;
    let wForeR = 0.08;
    let wTorsoX = 0.03;
    let wTorsoZ = 0;
    let wTorsoY = 0;
    let wHeadX = 0;
    let wHeadY = 0;
    let wHeadZ = 0;
    let wBob = 0;

    if (t < WALK_TO_ROD_END) {
      const u = t / WALK_TO_ROD_END;
      const s = smooth01(u);
      const swing = Math.sin(u * Math.PI * 4) * 0.55;
      wX = lerp(REST_X, ROD_STAND_X, s);
      wZ = lerp(REST_Z, ROD_STAND_Z, s);
      wYaw = ROD_YAW;
      wLegL = swing;
      wLegR = -swing;
      wArmLX = swing * 0.45;
      wArmRX = -swing * 0.45;
      wTorsoX = 0.08;
      wTorsoY = Math.sin(u * Math.PI * 4) * 0.06;
      wHeadY = -0.05;
      wBob = Math.abs(Math.sin(u * Math.PI * 4)) * 0.018;
    } else if (t < WATCH_END) {
      const wait = Math.sin(timeTicks * 0.09) * 0.025;
      wX = ROD_STAND_X;
      wZ = ROD_STAND_Z;
      wYaw = ROD_YAW;
      wArmLX = -1.02 + wait;
      wArmRX = -1.16 + wait;
      wArmLZ = -0.22;
      wArmRZ = 0.22;
      wForeL = -0.55;
      wForeR = -0.36;
      wTorsoX = 0.1;
      wHeadX = 0.03;
      wHeadY = 0.06;
    } else if (t < BITE_END) {
      const u = (t - WATCH_END) / (BITE_END - WATCH_END);
      const env = Math.sin(Math.PI * u);
      const jerk = Math.sin(u * Math.PI * 6) * env;
      wX = ROD_STAND_X - env * 0.04;
      wZ = ROD_STAND_Z;
      wYaw = ROD_YAW;
      wLegL = -0.13 * env;
      wLegR = 0.1 * env;
      wArmLX = -0.86 + jerk * 0.18;
      wArmRX = -1.02 + jerk * 0.15;
      wArmLZ = -0.22;
      wArmRZ = 0.22;
      wForeL = -0.75;
      wForeR = -0.55;
      wTorsoX = 0.08 - env * 0.28;
      wTorsoZ = jerk * 0.05;
      wTorsoY = -jerk * 0.04;
      wHeadX = -0.1 * env;
      wBob = env * 0.008;
    } else if (t < HAUL_END) {
      const u = (t - BITE_END) / (HAUL_END - BITE_END);
      const env = Math.sin(Math.PI * u);
      wX = ROD_STAND_X - (1 - u) * 0.04;
      wZ = ROD_STAND_Z;
      wYaw = ROD_YAW;
      wArmLX = -1.04 - env * 0.28;
      wArmRX = -1.13 - env * 0.3;
      wArmLZ = -0.2;
      wArmRZ = 0.2;
      wForeL = -0.5;
      wForeR = -0.4;
      wTorsoX = lerp(-0.06, 0.12, u);
      wHeadX = -0.08 * (1 - u);
      wBob = env * 0.01;
    } else if (t < CARRY_END) {
      const u = (t - HAUL_END) / (CARRY_END - HAUL_END);
      const s = smooth01(u);
      const swing = Math.sin(u * Math.PI * 4) * 0.5;
      wX = lerp(ROD_STAND_X, dropX, s);
      wZ = lerp(ROD_STAND_Z, DROP_Z, s);
      wYaw = dropYaw;
      wLegL = swing;
      wLegR = -swing;
      wArmLX = -1.15;
      wArmRX = -1.15;
      wArmLZ = -0.18;
      wArmRZ = 0.18;
      wForeL = -0.65;
      wForeR = -0.65;
      wTorsoX = 0.08;
      wTorsoY = Math.sin(u * Math.PI * 4) * 0.05;
      wBob = Math.abs(Math.sin(u * Math.PI * 4)) * 0.018;
    } else if (t < DROP_END) {
      const u = (t - CARRY_END) / (DROP_END - CARRY_END);
      wX = dropX;
      wZ = DROP_Z;
      wYaw = dropYaw;
      wArmLX = -1.15 + u * 0.5;
      wArmRX = -1.15 + u * 0.5;
      wArmLZ = -0.18;
      wArmRZ = 0.18;
      wForeL = -0.65 + u * 0.25;
      wForeR = -0.65 + u * 0.25;
      wTorsoX = 0.2 + u * 0.32;
      wTorsoY = -u * 0.08;
      wHeadX = 0.1 + u * 0.12;
    } else {
      const u = (t - DROP_END) / (1 - DROP_END);
      const s = smooth01(u);
      const swing = Math.sin(u * Math.PI * 2) * 0.48;
      wX = lerp(dropX, REST_X, s);
      wZ = lerp(DROP_Z, REST_Z, s);
      wYaw = REST_YAW;
      wLegL = swing;
      wLegR = -swing;
      wArmLX = swing * 0.42;
      wArmRX = -swing * 0.42;
      wTorsoX = 0.07;
      wTorsoY = Math.sin(u * Math.PI * 2) * 0.05;
      wBob = Math.abs(Math.sin(u * Math.PI * 2)) * 0.018;
    }

    const a = this.activity;
    const idleSway = Math.sin(timeTicks * 0.05);
    const idleBreath = Math.sin(timeTicks * 0.07 + 0.4);
    const px = lerp(REST_X, wX, a);
    const pz = lerp(REST_Z, wZ, a);
    const yaw = angleLerp(REST_YAW, wYaw, a);
    const rig = this.pirate;

    rig.root.position.set(px, WALK_Y + wBob * a, pz);
    rig.root.rotation.y = yaw;
    rig.torso.position.y = SAWMILL_PIRATE_LAYOUT.hipY + wBob * a * 0.5;
    rig.torso.rotation.set(
      lerp(0.02 + idleBreath * 0.008, wTorsoX, a),
      lerp(0, wTorsoY, a),
      lerp(idleSway * 0.018, wTorsoZ, a)
    );
    rig.legLeft.rotation.set(lerp(0, wLegL, a), 0, lerp(-0.05, -0.05 - wLegL * 0.08, a));
    rig.legRight.rotation.set(lerp(0, wLegR, a), 0, lerp(0.05, 0.05 - wLegR * 0.08, a));
    rig.armLeftUpper.rotation.set(lerp(0.04 + idleSway * 0.025, wArmLX, a), 0, lerp(-0.14, wArmLZ, a));
    rig.armRightUpper.rotation.set(lerp(0.04 - idleSway * 0.025, wArmRX, a), 0, lerp(0.14, wArmRZ, a));
    rig.armLeftFore.rotation.x = lerp(0.08, wForeL, a);
    rig.armRightFore.rotation.x = lerp(0.08, wForeR, a);
    rig.head.rotation.set(
      lerp(0.02, wHeadX, a),
      lerp(0.25 + Math.sin(timeTicks * 0.027) * 0.28, wHeadY, a),
      lerp(idleSway * 0.015, wHeadZ, a)
    );
    rig.tails.rotation.set(
      lerp(0.08 + idleSway * 0.025, 0.12 + Math.abs(wLegL) * 0.25, a),
      0,
      lerp(idleSway * 0.05, wTorsoY * 1.5, a)
    );

    let fishVisible = false;
    let fx = 0;
    let fy = 0;
    let fz = 0;
    let fishYaw = 0;
    let fishRoll = 0;

    if (working && a > 0.35 && t >= BITE_END && t < DROP_END) {
      fishVisible = true;
      if (t < HAUL_END) {
        const u = smooth01((t - BITE_END) / (HAUL_END - BITE_END));
        const inv = 1 - u;
        const handX = ROD_STAND_X + Math.sin(ROD_YAW) * CARRY_REACH;
        const handZ = ROD_STAND_Z + Math.cos(ROD_YAW) * CARRY_REACH;
        const handY = WALK_Y + CARRY_HEIGHT;
        const ctrlX = 1.08;
        const ctrlY = 1.24;
        const ctrlZ = 0.03;
        fx = inv * inv * BOBBER_X + 2 * inv * u * ctrlX + u * u * handX;
        fy = inv * inv * BOBBER_Y + 2 * inv * u * ctrlY + u * u * handY;
        fz = inv * inv * BOBBER_Z + 2 * inv * u * ctrlZ + u * u * handZ;
        fishYaw = ROD_YAW - HALF_PI;
        fishRoll = -0.8 * inv;
      } else {
        const forwardX = Math.sin(yaw);
        const forwardZ = Math.cos(yaw);
        const startX = px + forwardX * CARRY_REACH;
        const startZ = pz + forwardZ * CARRY_REACH;
        const startY = WALK_Y + CARRY_HEIGHT;
        if (t < CARRY_END) {
          fx = startX;
          fy = startY;
          fz = startZ;
          fishYaw = yaw - HALF_PI;
        } else {
          const u = smooth01((t - CARRY_END) / (DROP_END - CARRY_END));
          const basketX = this.targetBasket === 0 ? BASKET_A_X : BASKET_B_X;
          fx = lerp(startX, basketX, u);
          fy = lerp(startY, WALK_Y + 0.14, u);
          fz = lerp(startZ, BASKET_Z, u);
          fishYaw = yaw - HALF_PI;
          fishRoll = -0.25 * u;
        }
      }
    }
    this.caughtFish.visible = fishVisible;
    if (fishVisible) {
      this.caughtFish.position.set(fx, fy, fz);
      this.caughtFish.rotation.set(0, fishYaw, fishRoll);
    }
  }
}

export function createFishermanHutModel(): BuildingModel {
  return new FishermanHutModel();
}
