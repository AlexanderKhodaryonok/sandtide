import { Building, RESOURCE_ORDER, ResourceType } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { resourceColorHex } from "../../utils/resourceColors";
import { BuildingModel } from "./BuildingModel";
import {
  CANVAS, CANVAS_DARK, GOLD, IRON, IRON_LIGHT, ROPE, SCARLET, TUNNEL_DARK,
  TURQUOISE, UNIT_BOX_GEO, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addCrookedDeck, addRope, disableShadows, enableShadows, makeLifebuoy,
  makeRopeCoil, part
} from "./BuildingParts";
import { makeCargoPiece, ResourceBay } from "./WarehouseCargo";

const UP = new THREE.Vector3(0, 1, 0);
const DECK_BASE_Y = 0.3;
const DECK_TOP_Y = DECK_BASE_Y + 0.09;
const DECK_SIZE = 2.84;
const BODY_Z = -0.45;
const GROUND_HEIGHT = 0.9;
const FLOOR2_BASE = DECK_TOP_Y + GROUND_HEIGHT;
const FLOOR2_HEIGHT = 0.58;
const FLOOR3_BASE = FLOOR2_BASE + 0.08 + FLOOR2_HEIGHT;
const FLOOR3_HEIGHT = 0.54;
const ROOF_Y = FLOOR3_BASE + 0.08 + FLOOR3_HEIGHT;
const HULL_Z = -0.44;
const HULL_RX = 1.3;
const HULL_RY = 0.6;
const HULL_RZ = 0.86;
const CARGO_ROWS = 4;
const CARGO_SPACING = 0.22;
const CARGO_STEP = 0.19;
const CARGO_X = 0.42;
const CARGO_Z = 0.86;
const CRANE_BASE = new THREE.Vector3(-0.3, 3.14, -0.45);
const CRANE_TIP = new THREE.Vector3(0.55, 3.88, 1.02);
const HOOK_ROPE_LEN = 2.25;

const STILTS: readonly (readonly [number, number, number])[] = [
  [-1.16, -1.16, 0.045], [1.16, -1.16, -0.04], [-1.16, 1.16, -0.05],
  [1.16, 1.16, 0.04], [-1.18, 0, 0.03], [1.18, 0, -0.035],
  [0, -1.18, -0.025], [0, 1.18, 0.03]
];
const BOLLARDS: readonly (readonly [number, number])[] = [
  [-0.78, 1.28], [0.78, 1.28]
];

const STILT_GEO = new THREE.CylinderGeometry(0.08, 0.115, 1, 8);
const STILT_WRAP_GEO = new THREE.TorusGeometry(0.115, 0.028, 5, 10);
const BOLLARD_GEO = new THREE.CylinderGeometry(0.055, 0.08, 0.24, 7);
const BLOCK_GEO = new RoundedBoxGeometry(1, 1, 1, 2, 0.04);
const HULL_GEO = new THREE.SphereGeometry(1, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
const HULL_RING_GEO = new THREE.TorusGeometry(1, 0.032, 5, 24);
const KEEL_GEO = new RoundedBoxGeometry(2.62, 0.1, 0.13, 2, 0.03);
const END_POST_GEO = new RoundedBoxGeometry(0.14, 0.46, 0.19, 2, 0.04);
const PATCH_GEO = new THREE.BoxGeometry(0.42, 0.18, 0.045);
const DOOR_GEO = new THREE.BoxGeometry(0.54, 0.74, 0.06);
const DOOR_POST_GEO = new THREE.BoxGeometry(0.09, 0.86, 0.1);
const DOOR_LINTEL_GEO = new THREE.BoxGeometry(0.78, 0.1, 0.12);
const WINDOW_GLOW_GEO = new THREE.BoxGeometry(0.21, 0.26, 0.04);
const WINDOW_FRAME_X_GEO = new THREE.BoxGeometry(0.29, 0.05, 0.06);
const WINDOW_FRAME_Z_GEO = new THREE.BoxGeometry(0.05, 0.36, 0.06);
const SHUTTER_GEO = new THREE.BoxGeometry(0.095, 0.27, 0.035);
const BOWSPRIT_GEO = new THREE.CylinderGeometry(0.045, 0.11, 1, 8);
const SPAR_BAND_GEO = new THREE.TorusGeometry(1, 0.16, 5, 10);
const PULLEY_GEO = new THREE.TorusGeometry(0.065, 0.024, 6, 12);
const HOOK_ROPE_GEO = new THREE.CylinderGeometry(0.021, 0.021, 1, 6);
const HOOK_EYE_GEO = new THREE.TorusGeometry(0.048, 0.017, 5, 9);
const HOOK_GEO = new THREE.TorusGeometry(0.125, 0.032, 6, 14, Math.PI * 1.55);
const ANCHOR_RING_GEO = new THREE.TorusGeometry(0.04, 0.014, 5, 10);
const ANCHOR_SHANK_GEO = new THREE.BoxGeometry(0.045, 0.42, 0.045);
const ANCHOR_STOCK_GEO = new THREE.BoxGeometry(0.27, 0.045, 0.05);
const ANCHOR_ARMS_GEO = new THREE.TorusGeometry(0.14, 0.024, 6, 12, Math.PI);
const ANCHOR_FLUKE_GEO = new THREE.ConeGeometry(0.06, 0.15, 4);

/** Raises a crooked timber beam between two local points. */
function addBeam(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  thickness: number, material: THREE.Material
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const beam = new THREE.Mesh(UNIT_BOX_GEO, material);
  beam.position.copy(from).addScaledVector(direction, 0.5);
  beam.quaternion.setFromUnitVectors(UP, direction.normalize());
  beam.scale.set(thickness, length, thickness);
  parent.add(beam);
  return beam;
}

function addBox(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number,
  sx: number, sy: number, sz: number,
  rx = 0, ry = 0, rz = 0, rounded = false
): THREE.Mesh {
  const mesh = part(parent, rounded ? BLOCK_GEO : UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

/**
 * The main warehouse: a tall crooked three-storey timber depot on a stilted pier.
 * Its ground floor hides behind colour-coded resource bays, the two jettied upper
 * floors carry warm windows, balconies and timber framing, and a giant upturned
 * longboat hull crowns the roof under a swaying bowsprit crane.
 */
class WarehouseModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly cargo: THREE.Group[] = [];
  private readonly bays: { type: ResourceType; bay: ResourceBay }[] = [];
  private readonly accents: THREE.Material[] = [];
  private readonly hookPivot = new THREE.Group();
  private phase = 0;
  private lastTime: number | null = null;

  public constructor() {
    for (const type of RESOURCE_ORDER) {
      const color = resourceColorHex(type);
      this.accents.push(new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.22, roughness: 0.5, metalness: 0.05
      }));
    }
    this.addStiltsAndDeck();
    this.addBuilding();
    this.addRoofHull();
    this.addDeckProps();
    this.addBays();
    this.addCargo();
    this.addCrane();

    enableShadows(this.root);
    disableShadows(this.hookPivot);
    for (const piece of this.cargo) disableShadows(piece);
    for (const entry of this.bays) disableShadows(entry.bay.root);
  }

  private addStiltsAndDeck(): void {
    for (let i = 0; i < STILTS.length; i++) {
      const [x, z, tilt] = STILTS[i];
      const stilt = part(
        this.root, STILT_GEO, i % 2 === 0 ? WOOD_DARK : WOOD,
        x, 0.15, z, tilt, 0, -tilt * 0.8
      );
      stilt.scale.y = 0.31;
    }
    for (const z of [-1.18, 1.18]) {
      addBox(this.root, WOOD_DARK, 0, 0.16, z, 2.28, 0.07, 0.09, 0.02, 0, 0.025);
    }
    for (const x of [-1.18, 1.18]) {
      addBox(this.root, WOOD_DARK, x, 0.17, 0, 0.09, 0.07, 2.28, -0.015, 0, 0.02);
    }
    for (const [x, z] of [[-1.16, 1.16], [1.16, -1.16]]) {
      const wrap = part(this.root, STILT_WRAP_GEO, ROPE, x, 0.16, z, Math.PI / 2, 0, 0.06);
      wrap.scale.setScalar(1.05);
    }
    const deck = new THREE.Group();
    deck.position.set(0.01, DECK_BASE_Y, -0.01);
    addCrookedDeck(deck, 11, WOOD, WOOD_PALE, DECK_SIZE, DECK_SIZE);
    this.root.add(deck);
  }

  private addBuilding(): void {
    // Ground floor: dark plinth, oak walls, heavy crooked corner posts.
    addBox(this.root, WOOD_DARK, 0, DECK_TOP_Y + 0.11, BODY_Z, 1.76, 0.22, 1.72, 0, 0, 0.012, true);
    addBox(this.root, WOOD, 0, DECK_TOP_Y + GROUND_HEIGHT * 0.5, BODY_Z, 1.68, GROUND_HEIGHT, 1.64,
      0.008, 0, 0.014, true);
    for (const [x, z, tilt] of [
      [-0.8, 0.34, 0.035], [0.8, 0.33, -0.03], [-0.8, -1.23, -0.025], [0.8, -1.23, 0.03]
    ]) {
      addBox(this.root, WOOD_DARK, x, DECK_TOP_Y + 0.47, z, 0.13, 0.94, 0.13, 0.02, 0, tilt);
    }
    addBox(this.root, WOOD_DARK, 0, FLOOR2_BASE - 0.02, 0.37, 1.74, 0.08, 0.1, 0, 0, 0.015);
    this.addDoor();

    // Second floor: pale plaster timber-frame storey, jettied out over the bays.
    addBox(this.root, WOOD_DARK, 0, FLOOR2_BASE + 0.04, BODY_Z, 2.14, 0.085, 1.94, 0, 0, 0.015, true);
    const floor2Y = FLOOR2_BASE + 0.08 + FLOOR2_HEIGHT * 0.5;
    addBox(this.root, CANVAS, 0.02, floor2Y, BODY_Z - 0.01, 2.02, FLOOR2_HEIGHT, 1.82,
      0.012, -0.012, 0.02, true);
    this.addFloorFrame(0.46, FLOOR2_BASE + 0.08, FLOOR2_HEIGHT, 2.06, [-0.95, -0.34, 0.34, 0.95]);
    this.addWindow(-0.66, floor2Y + 0.03, 0.485, 1, -0.03, TURQUOISE, -1);
    this.addWindow(-0.04, floor2Y + 0.02, 0.485, 1, 0.025, null, 0);
    this.addWindow(0.58, floor2Y + 0.03, 0.485, 1, -0.02, SCARLET, 1);

    // Jettied side brackets under the second floor.
    for (const side of [-1, 1]) {
      addBeam(this.root, new THREE.Vector3(side * 0.8, FLOOR2_BASE - 0.18, 0.36),
        new THREE.Vector3(side * 1.03, FLOOR2_BASE + 0.02, 0.44), 0.085, WOOD_DARK);
      addBeam(this.root, new THREE.Vector3(side * 0.83, FLOOR2_BASE - 0.16, -0.9),
        new THREE.Vector3(side * 1.04, FLOOR2_BASE + 0.01, -0.98), 0.085, WOOD_DARK);
    }
    this.addBalcony(floor2Y);

    // Third floor: warm pale-oak upper storey, leaning and slightly twisted.
    addBox(this.root, WOOD_DARK, 0, FLOOR3_BASE + 0.04, BODY_Z, 2.3, 0.08, 2.04, 0, 0, -0.012, true);
    const floor3Y = FLOOR3_BASE + 0.08 + FLOOR3_HEIGHT * 0.5;
    addBox(this.root, WOOD_PALE, -0.015, floor3Y, BODY_Z - 0.02, 2.16, FLOOR3_HEIGHT, 1.94,
      0.01, 0.018, -0.026, true);
    addBox(this.root, TURQUOISE, 0, FLOOR3_BASE + 0.115, 0.515, 2.22, 0.065, 0.045, 0, 0, -0.02);
    this.addFloorFrame(0.515, FLOOR3_BASE + 0.08, FLOOR3_HEIGHT, 2.2, [-1.0, -0.36, 0.35, 1.0]);
    this.addWindow(-0.68, floor3Y + 0.02, 0.54, 0.88, 0.03, SCARLET, 1);
    this.addWindow(0.0, floor3Y + 0.03, 0.54, 0.88, -0.025, null, 0);
    this.addWindow(0.68, floor3Y + 0.01, 0.54, 0.88, 0.02, TURQUOISE, -1);
    addBox(this.root, WOOD_DARK, 0, ROOF_Y - 0.03, BODY_Z, 2.3, 0.09, 2.02, 0, 0, 0.015, true);
  }

  private addFloorFrame(
    frontZ: number, baseY: number, height: number, width: number, posts: readonly number[]
  ): void {
    const topY = baseY + height;
    addBox(this.root, WOOD_DARK, 0, baseY + 0.04, frontZ, width, 0.075, 0.1, 0, 0, 0.02);
    addBox(this.root, WOOD_DARK, 0.02, topY - 0.035, frontZ, width + 0.02, 0.07, 0.1, 0, 0, -0.015);
    for (let i = 0; i < posts.length; i++) {
      const tilt = ((i % 2) * 2 - 1) * 0.025;
      addBox(this.root, WOOD_DARK, posts[i], baseY + height * 0.5, frontZ + 0.005,
        0.095, height, 0.095, 0.015, 0, tilt);
    }
    for (const side of [-1, 1]) {
      addBox(this.root, WOOD_DARK, side * (width * 0.5 - 0.03), baseY + height * 0.5, BODY_Z,
        0.09, height, 0.62, 0, 0, side * 0.02);
    }
  }

  private addWindow(
    x: number, y: number, z: number, scale: number, tilt: number,
    shutter: THREE.Material | null, shutterSide: number
  ): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.z = tilt;
    this.root.add(group);
    const glow = part(group, WINDOW_GLOW_GEO, WINDOW_LIT, 0, 0, 0);
    glow.scale.setScalar(scale);
    const top = part(group, WINDOW_FRAME_X_GEO, WOOD_DARK, 0, 0.155 * scale, 0.015);
    top.scale.setScalar(scale);
    const bottom = part(group, WINDOW_FRAME_X_GEO, WOOD_DARK, 0, -0.155 * scale, 0.015);
    bottom.scale.setScalar(scale);
    for (const side of [-1, 1]) {
      const post = part(group, WINDOW_FRAME_Z_GEO, WOOD_DARK, side * 0.125 * scale, 0, 0.015);
      post.scale.setScalar(scale);
    }
    if (shutter !== null) {
      const leaf = part(group, SHUTTER_GEO, shutter, shutterSide * 0.205 * scale, 0, 0.02,
        0, -shutterSide * 0.35, shutterSide * 0.05);
      leaf.scale.setScalar(scale);
    }
  }

  private addDoor(): void {
    const doorZ = 0.385;
    addBox(this.root, TUNNEL_DARK, -0.42, DECK_TOP_Y + 0.37, doorZ, 0.54, 0.74, 0.06);
    addBox(this.root, WOOD_PALE, -0.72, DECK_TOP_Y + 0.43, doorZ + 0.02, 0.09, 0.86, 0.1, 0, 0, 0.04);
    addBox(this.root, WOOD_DARK, -0.12, DECK_TOP_Y + 0.43, doorZ + 0.02, 0.09, 0.86, 0.1, 0, 0, -0.03);
    addBox(this.root, WOOD_PALE, -0.42, DECK_TOP_Y + 0.82, doorZ + 0.03, 0.78, 0.1, 0.12, 0, 0, 0.03);
    addBox(this.root, WOOD_DARK, -0.55, DECK_TOP_Y + 0.37, doorZ + 0.04, 0.22, 0.7, 0.035, 0, 0.55, 0.03);
    part(this.root, new THREE.TorusGeometry(0.045, 0.014, 5, 10), GOLD,
      -0.26, DECK_TOP_Y + 0.38, doorZ + 0.07);
  }

  private addBalcony(floor2Y: number): void {
    const y = FLOOR2_BASE + 0.16;
    addBox(this.root, WOOD, 0, y, 0.61, 1.56, 0.055, 0.28, 0.015, 0, 0.02, true);
    const railY = y + 0.26;
    addBox(this.root, WOOD_DARK, 0, railY, 0.74, 1.6, 0.055, 0.06, 0, 0, 0.025);
    for (const x of [-0.77, -0.27, 0.27, 0.77]) {
      addBox(this.root, WOOD_DARK, x, y + 0.14, 0.74, 0.065, 0.3, 0.065, 0.02, 0, x * 0.03);
    }
    for (const side of [-1, 1]) {
      addBox(this.root, WOOD_DARK, side * 0.77, railY, 0.61, 0.06, 0.055, 0.28, 0, 0, 0.02);
    }
    const coil = makeRopeCoil(0.11);
    coil.position.set(0.58, y + 0.03, 0.6);
    coil.rotation.y = 0.6;
    this.root.add(coil);
    addBox(this.root, WOOD_DARK, -0.5, railY + 0.0, 0.74, 0.1, 0.09, 0.08, 0, 0, 0.1);
    addRope(this.root, new THREE.Vector3(-0.5, railY - 0.04, 0.74),
      new THREE.Vector3(-0.28, floor2Y - 0.14, 0.46), 0.018, ROPE);
  }

  private addRoofHull(): void {
    const hull = new THREE.Group();
    hull.position.set(0, ROOF_Y - 0.02, HULL_Z);
    hull.rotation.set(0.012, 0.03, -0.015);
    this.root.add(hull);

    const shell = part(hull, HULL_GEO, WOOD, 0, 0, 0);
    shell.scale.set(HULL_RX, HULL_RY, HULL_RZ);
    this.addHullRing(hull, 0.03, WOOD_DARK);
    this.addHullRing(hull, 0.36, WOOD_DARK);
    this.addHullRing(hull, 0.68, TURQUOISE);
    part(hull, KEEL_GEO, WOOD_DARK, 0.01, HULL_RY + 0.02, 0, 0.02, 0.015, 0.012);
    part(hull, END_POST_GEO, WOOD_DARK, -HULL_RX + 0.05, 0.21, 0, 0.04, 0, 0.25);
    part(hull, END_POST_GEO, WOOD, HULL_RX - 0.05, 0.21, 0, -0.03, 0, -0.27);
    part(hull, PATCH_GEO, WOOD_PALE, 0.48, 0.31, 0.67, -0.35, 0.25, 0.12);
    part(hull, PATCH_GEO, CANVAS_DARK, -0.62, 0.24, -0.64, 0.4, -0.5, -0.15);

    const buoys: readonly (readonly [number, number, number, number, number, number, number])[] = [
      [-0.62, 0.17, 0.77, -0.32, -0.12, -0.16, 1.1],
      [0.5, 0.22, 0.79, -0.36, 0.06, 0.1, 1.12],
      [-1.25, 0.22, 0.0, 0.05, -Math.PI / 2 - 0.1, 0.15, 1.05]
    ];
    for (const [x, y, z, rx, ry, rz, scale] of buoys) {
      const buoy = makeLifebuoy();
      buoy.position.set(x, y, z);
      buoy.rotation.set(rx, ry, rz);
      buoy.scale.setScalar(scale);
      hull.add(buoy);
    }
  }

  private addHullRing(hull: THREE.Group, fraction: number, material: THREE.Material): void {
    const cross = Math.sqrt(1 - fraction * fraction);
    const ring = part(
      hull, HULL_RING_GEO, material, 0, fraction * HULL_RY + 0.01, 0, Math.PI / 2
    );
    ring.scale.set(HULL_RX * cross, HULL_RZ * cross, 0.8);
  }

  private addDeckProps(): void {
    for (const [x, z] of BOLLARDS) {
      part(this.root, BOLLARD_GEO, WOOD_DARK, x, DECK_TOP_Y + 0.12, z, 0.04 * x, 0, 0.05 * z);
    }
    const coilA = makeRopeCoil(0.14);
    coilA.position.set(0.84, DECK_TOP_Y + 0.005, -1.24);
    coilA.rotation.y = 0.4;
    const coilB = makeRopeCoil(0.13);
    coilB.position.set(-0.72, DECK_TOP_Y + 0.005, 1.02);
    coilB.rotation.y = -0.7;
    this.root.add(coilA, coilB);

    // Side anchor hanging from a crooked bracket above the right-hand cargo bays.
    addBeam(this.root, new THREE.Vector3(0.98, 2.06, -0.18), new THREE.Vector3(1.2, 2.04, -0.18),
      0.075, WOOD_DARK);
    const anchor = new THREE.Group();
    anchor.position.set(1.12, 1.82, -0.18);
    anchor.rotation.set(0, Math.PI / 2, 0.1);
    anchor.scale.setScalar(1.05);
    this.root.add(anchor);
    part(anchor, ANCHOR_RING_GEO, IRON_LIGHT, 0, 0, 0);
    part(anchor, ANCHOR_SHANK_GEO, IRON, 0, -0.21, 0);
    part(anchor, ANCHOR_STOCK_GEO, IRON_LIGHT, 0, -0.075, 0, 0, 0, 0.08);
    part(anchor, ANCHOR_ARMS_GEO, IRON_LIGHT, 0, -0.315, 0, 0, 0, Math.PI);
    const leftFluke = part(anchor, ANCHOR_FLUKE_GEO, IRON_LIGHT, -0.15, -0.245, 0, 0, 0, 0.45);
    leftFluke.scale.z = 0.45;
    const rightFluke = part(anchor, ANCHOR_FLUKE_GEO, IRON_LIGHT, 0.15, -0.245, 0, 0, 0, -0.45);
    rightFluke.scale.z = 0.45;
    addRope(this.root, new THREE.Vector3(1.2, 2.02, -0.18), new THREE.Vector3(1.12, 1.82, -0.18),
      0.022, ROPE);
  }

  private addBays(): void {
    const resources = RESOURCE_ORDER;
    const leftCount = Math.ceil(resources.length / 2);
    const rightCount = resources.length - leftCount;
    const spacing = 0.44;
    for (let i = 0; i < resources.length; i++) {
      const type = resources[i];
      const accent = this.accents[i % this.accents.length];
      const left = i < leftCount;
      const slot = left ? i : i - leftCount;
      const count = left ? leftCount : rightCount;
      const z = (slot - (count - 1) * 0.5) * spacing;
      const bay = new ResourceBay(type, accent, !left);
      bay.root.position.set(left ? -1.15 : 1.15, DECK_TOP_Y + 0.005, z);
      bay.root.rotation.y = ((i % 3) - 1) * 0.03;
      this.root.add(bay.root);
      this.bays.push({ type, bay });
    }
  }

  private addCargo(): void {
    for (let layer = 0; layer < CARGO_ROWS; layer++) {
      const row = CARGO_ROWS - layer;
      for (let i = 0; i < row; i++) {
        const index = this.cargo.length;
        const accent = this.accents[index % this.accents.length];
        const piece = makeCargoPiece(index, accent);
        const x = CARGO_X + (i - (row - 1) * 0.5) * CARGO_SPACING + (layer % 2 === 0 ? 0.006 : -0.006);
        const z = CARGO_Z + ((index % 3) - 1) * 0.025;
        piece.position.set(x, DECK_TOP_Y + layer * CARGO_STEP + 0.005, z);
        piece.rotation.y = (((index * 37) % 11) - 5) * 0.055;
        piece.visible = false;
        this.root.add(piece);
        this.cargo.push(piece);
      }
    }
  }

  private addCrane(): void {
    const direction = CRANE_TIP.clone().sub(CRANE_BASE);
    const length = direction.length();
    const unit = direction.clone().normalize();
    const spar = new THREE.Group();
    spar.position.copy(CRANE_BASE);
    spar.quaternion.setFromUnitVectors(UP, unit);
    this.root.add(spar);

    const pole = part(spar, BOWSPRIT_GEO, WOOD, 0, length * 0.5, 0);
    pole.scale.y = length;
    for (const t of [0.12, 0.55, 0.95]) {
      const radius = (0.11 - 0.065 * t) * 1.02;
      const band = part(
        spar, SPAR_BAND_GEO, t > 0.9 ? IRON_LIGHT : IRON, 0, length * t, 0, Math.PI / 2
      );
      band.scale.setScalar(radius);
    }

    const saddle = addBox(this.root, WOOD_DARK, -0.3, 3.17, -0.45, 0.44, 0.14, 0.34,
      0.2, 0.15, -0.35, true);
    saddle.castShadow = true;
    const crutchTop = CRANE_BASE.clone().addScaledVector(unit, length * 0.26);
    addBeam(this.root, new THREE.Vector3(-0.02, 3.14, -0.35), crutchTop, 0.09, WOOD_DARK);
    const cheek = addBox(this.root, WOOD_DARK, CRANE_TIP.x - 0.03, CRANE_TIP.y + 0.01,
      CRANE_TIP.z - 0.03, 0.12, 0.15, 0.12, 0.3, 0.7, 0.2);
    cheek.castShadow = true;
    part(this.root, PULLEY_GEO, IRON_LIGHT, CRANE_TIP.x, CRANE_TIP.y, CRANE_TIP.z, 0, Math.PI / 2);

    addRope(this.root, CRANE_TIP, new THREE.Vector3(-1.16, ROOF_Y + 0.3, HULL_Z), 0.018, ROPE);
    addRope(this.root, CRANE_TIP, new THREE.Vector3(1.16, ROOF_Y + 0.3, HULL_Z), 0.018, ROPE);

    this.hookPivot.position.copy(CRANE_TIP);
    this.root.add(this.hookPivot);
    const hookRope = part(this.hookPivot, HOOK_ROPE_GEO, ROPE, 0, -HOOK_ROPE_LEN * 0.5, 0);
    hookRope.scale.y = HOOK_ROPE_LEN;
    part(this.hookPivot, HOOK_EYE_GEO, IRON_LIGHT, 0, -HOOK_ROPE_LEN, 0, Math.PI / 2);
    part(this.hookPivot, HOOK_GEO, IRON_LIGHT, 0.02, -HOOK_ROPE_LEN - 0.12, 0, 0, 0, 0.9);
  }

  public sync(building: Building): void {
    for (const entry of this.bays) entry.bay.setStock(building.getGoodsCount(entry.type));
    const fill = building.getOutputFill();
    const shown = fill <= 0 ? 0 : Math.ceil(fill * this.cargo.length);
    const count = Math.min(Math.max(shown, 0), this.cargo.length);
    for (let i = 0; i < this.cargo.length; i++) this.cargo[i].visible = i < count;
  }

  public animate(timeTicks: number, _working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    this.phase += elapsed * 0.09;
    this.hookPivot.rotation.z = Math.sin(this.phase * 1.7) * 0.04;
    this.hookPivot.rotation.x = Math.cos(this.phase * 1.2 + 0.6) * 0.018;
  }
}

export function createWarehouseModel(): BuildingModel {
  return new WarehouseModel();
}
