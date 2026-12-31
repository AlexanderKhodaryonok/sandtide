import { Building, BuildingType, getBuildingDef } from "@sandtide/core-sim";
import * as THREE from "three";
import { DoorAnimatedModel } from "./BuildingModel";
import { makeParkedWheatCart } from "./WheatFarmCartModel";
import {
  CANVAS, IRON, RIBBON, ROPE, SCARLET, STEEL_BLADE, STRAW, STRAW_DARK,
  TUNNEL_DARK, UNIT_BOX_GEO, WHEAT_GOLD, WHEAT_LIGHT, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, addRope, disableShadows, enableShadows, makeBarrel, makeOpenCrate,
  makeWheatSheaf, part, standardMaterial
} from "./BuildingParts";

const OUTPUT_MAX = getBuildingDef(BuildingType.WheatFarm).outputBufferMax;
const DECK_TOP = 0.1;
const BARN_X = 0.28;
/** Local doorway centre of the reaper's annex, shared with its world renderer. */
export const WHEAT_FARM_ANNEX_DOOR = { x: -0.51, z: 0.88 } as const;
const BARN_Z = -0.2;
const WALL_HEIGHT = 0.84;
const ROOF_BASE_Y = DECK_TOP + WALL_HEIGHT;
const ROOF_TIP_X = 0.16;
const ROOF_TIP_Z = 0.05;
const GATE_Z = 0.62;
const ANNEX_X = -0.53;
const ANNEX_Z = 0.43;
const ANNEX_W = 0.86;
const ANNEX_H = 0.86;
const ANNEX_FRONT_Z = 0.81;
const ANNEX_DOOR_HINGE_X = -0.7;
const ANNEX_DOOR_WIDTH = 0.38;
const ANNEX_DOOR_HEIGHT = 0.64;

const WALL_PLANK = standardMaterial(0x7a4a28, 0.88, 0.03, false, true);
const THATCH_LIGHT = standardMaterial(0xdcc27a, 0.93, 0.02, true, true);
const THATCH_MID = standardMaterial(0xcfa64c, 0.93, 0.02, true, true);
const THATCH_DARK = standardMaterial(0xb58a38, 0.94, 0.02, true, true);
const DOOR_WOOD = standardMaterial(0x6f4426, 0.86, 0.03, false, true);
const DOOR_LIGHT = standardMaterial(0x8a5a30, 0.86, 0.03, false, true);
const SACK = standardMaterial(0xcbb387, 0.92, 0.02, false, true);
const LANTERN = WINDOW_LIT.clone();
LANTERN.emissiveIntensity = 0.9;

type ProfilePoint = readonly [number, number];

const WALL_PROFILE: readonly ProfilePoint[] = [
  [0.73, 0], [0.79, 0.16], [0.82, 0.38], [0.8, 0.62], [0.75, 0.84]
];
const ROOF_TIERS: readonly { profile: readonly ProfilePoint[]; material: THREE.Material }[] = [
  {
    profile: [[0.92, -0.02], [0.88, 0.08], [0.82, 0.26], [0.75, 0.46]],
    material: THATCH_MID
  },
  {
    profile: [[0.85, 0.34], [0.81, 0.44], [0.73, 0.62], [0.63, 0.82], [0.55, 0.94]],
    material: THATCH_DARK
  },
  {
    profile: [[0.68, 0.76], [0.6, 0.9], [0.45, 1.08], [0.28, 1.24]],
    material: THATCH_LIGHT
  },
  {
    profile: [[0.4, 1.1], [0.31, 1.24], [0.18, 1.38], [0.06, 1.46], [0, 1.5]],
    material: THATCH_DARK
  }
];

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

/** Samples a shell profile into a lumpy lathe geometry around the barn axis. */
function shell(profile: readonly ProfilePoint[], bend: boolean, material: THREE.Material): THREE.Mesh {
  const points = profile.map(([radius, y]) => new THREE.Vector2(radius, y));
  const geometry = new THREE.LatheGeometry(points, 14);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const lump = y > 0.015 ? 1 + 0.022 * Math.sin(angle * 3 + y * 11 + 0.6) : 1;
    let nx = x * lump;
    let nz = z * lump;
    if (bend) {
      const t = Math.max(0, (y - 0.72) / 0.78);
      nx += ROOF_TIP_X * t * t;
      nz += ROOF_TIP_Z * t * t;
    }
    position.setXYZ(i, nx, y, nz);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(BARN_X, bend ? ROOF_BASE_Y : DECK_TOP, BARN_Z);
  return mesh;
}

/**
 * Wheat farm: a tall inflated-cone barn (bulging round timber drum under tiered
 * thatch), a roomy lean-to annex where the reaper lives, a pulley hoist, a wind
 * pennant and the grain bin. Reaper, cart and scarecrow live in the world renderer.
 */
export class WheatFarmModel implements DoorAnimatedModel {
  public readonly root = new THREE.Group();
  private readonly swayers: { node: THREE.Object3D; offset: number; amplitude: number; speed: number }[] = [];
  private readonly barnDoorLeft = new THREE.Group();
  private readonly barnDoorRight = new THREE.Group();
  private readonly annexDoor = new THREE.Group();
  private readonly hoist = new THREE.Group();
  private readonly pennant = new THREE.Group();
  private readonly outputBin = new THREE.Group();
  private readonly outputSheaves: THREE.Group[] = [];
  private annexOpen = 0;
  private annexTarget = 0;
  private lastTime: number | null = null;

  public constructor() {
    this.addDeck();
    this.addConeBarn();
    this.addGate();
    this.addAnnex();
    this.addHoist();
    this.addDetails();
    this.addParkedCart();

    enableShadows(this.root);
    disableShadows(this.annexDoor);
    disableShadows(this.hoist);
    disableShadows(this.pennant);
    disableShadows(this.outputBin);
  }

  private addDeck(): void {
    const deck = new THREE.Group();
    deck.position.set(-0.02, 0, -0.02);
    this.root.add(deck);
    addCrookedDeck(deck, 6, WOOD, WOOD_PALE, 1.92, 1.86);
    box(this.root, WOOD_DARK, BARN_X, 0.06, 0.83, 0.64, 0.055, 0.13, 0.04, 0.015, 0.012);
    box(this.root, WOOD, BARN_X + 0.015, 0.09, 0.78, 0.58, 0.035, 0.11, 0.025, -0.02, -0.012);
  }

  private addConeBarn(): void {
    this.root.add(shell(WALL_PROFILE, false, WALL_PLANK));
    // Bulging barrel staves and two crooked iron-banded timber hoops.
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.13;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const material = i % 3 === 0 ? WOOD_DARK : i % 3 === 1 ? WOOD : WOOD_PALE;
      addBeam(this.root,
        new THREE.Vector3(BARN_X + cos * 0.758, DECK_TOP + 0.03, BARN_Z + sin * 0.758),
        new THREE.Vector3(BARN_X + cos * 0.838, ROOF_BASE_Y - 0.45, BARN_Z + sin * 0.838),
        0.046, material);
      addBeam(this.root,
        new THREE.Vector3(BARN_X + cos * 0.838, ROOF_BASE_Y - 0.45, BARN_Z + sin * 0.838),
        new THREE.Vector3(BARN_X + cos * 0.77, ROOF_BASE_Y - 0.02, BARN_Z + sin * 0.77),
        0.042, material);
    }
    part(this.root, new THREE.TorusGeometry(0.835, 0.026, 6, 16), WOOD_DARK,
      BARN_X, ROOF_BASE_Y - 0.45, BARN_Z, Math.PI / 2, 0, 0);
    part(this.root, new THREE.TorusGeometry(0.795, 0.024, 6, 16), WOOD_DARK,
      BARN_X, ROOF_BASE_Y - 0.8, BARN_Z, Math.PI / 2, 0, 0.012);

    for (let t = 0; t < ROOF_TIERS.length; t++) {
      this.root.add(shell(ROOF_TIERS[t].profile, true, ROOF_TIERS[t].material));
    }
    // Two sagging rope bands bind the haystack tiers together.
    part(this.root, new THREE.TorusGeometry(0.805, 0.021, 6, 18), ROPE,
      BARN_X, ROOF_BASE_Y + 0.46, BARN_Z, Math.PI / 2 + 0.025, 0.02, 0.03);
    part(this.root, new THREE.TorusGeometry(0.635, 0.019, 6, 18), ROPE,
      BARN_X + 0.015, ROOF_BASE_Y + 0.88, BARN_Z, Math.PI / 2 - 0.02, -0.015, 0.025);
    part(this.root, new THREE.SphereGeometry(0.036, 6, 5), STRAW_DARK,
      BARN_X + 0.1, ROOF_BASE_Y + 0.44, BARN_Z + 0.8);
    part(this.root, new THREE.SphereGeometry(0.03, 6, 5), STRAW_DARK,
      BARN_X + 0.12, ROOF_BASE_Y + 0.87, BARN_Z + 0.63);
    const angle = Math.atan2(1.1, 0.85);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const patch = box(this.root, i === 1 ? THATCH_LIGHT : STRAW_DARK,
          BARN_X + side * (0.45 + i * 0.085), ROOF_BASE_Y + 0.58 - i * 0.19, BARN_Z + 0.36,
          0.3 - i * 0.04, 0.036, 0.3, 0, 0.35 * side, -side * angle);
        patch.visible = i !== 2;
      }
    }
    // Ragged straw fringe around the eaves.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.1;
      const tuft = part(this.root, new THREE.ConeGeometry(0.06, 0.17, 4),
        i % 2 === 0 ? STRAW : STRAW_DARK,
        BARN_X + Math.cos(a) * 0.925, ROOF_BASE_Y - 0.05, BARN_Z + Math.sin(a) * 0.925,
        Math.PI, 0, Math.cos(a) * 0.35);
      tuft.rotation.z -= Math.sin(a) * 0.32;
      tuft.scale.set(1, 1, 0.68);
    }

    // Hayloft hatch tucked into the front thatch tier.
    const loftY = 1.52;
    const loftZ = BARN_Z + 0.765;
    box(this.root, TUNNEL_DARK, BARN_X, loftY, loftZ, 0.24, 0.21, 0.045, 0, 0, 0.025);
    for (const side of [-1, 1]) {
      box(this.root, WOOD_DARK, BARN_X + side * 0.145, loftY, loftZ + 0.022,
        0.06, 0.3, 0.06, 0, 0, side * 0.03);
    }
    box(this.root, WOOD_DARK, BARN_X, loftY + 0.15, loftZ + 0.022, 0.35, 0.06, 0.06, 0, 0, 0.02);
    box(this.root, WOOD, BARN_X, loftY - 0.12, loftZ + 0.025, 0.37, 0.055, 0.075, 0, 0, -0.015);
    for (let i = 0; i < 3; i++) {
      const tuft = makeWheatSheaf(0.24, i + 7);
      tuft.position.set(BARN_X - 0.1 + i * 0.09, loftY - 0.1, loftZ + 0.07);
      tuft.rotation.set(0.15, i * 0.8, 1.15 + (i - 1) * 0.12);
      this.root.add(tuft);
      this.swayers.push({ node: tuft, offset: i * 1.1, amplitude: 0.04, speed: 0.085 });
    }
    box(this.root, SACK, BARN_X + 0.02, loftY - 0.02, loftZ + 0.082, 0.13, 0.14, 0.05, 0.08, 0, 0.08);

    // Fluttering red pennant on the crooked tip of the cone.
    const tipX = BARN_X + ROOF_TIP_X;
    const tipZ = BARN_Z + ROOF_TIP_Z;
    const tipY = ROOF_BASE_Y + 1.46;
    const pole = new THREE.Group();
    pole.position.set(tipX, tipY - 0.02, tipZ);
    pole.rotation.z = -0.1;
    this.root.add(pole);
    box(pole, WOOD_DARK, 0, 0.2, 0, 0.035, 0.42, 0.035);
    part(pole, new THREE.SphereGeometry(0.04, 7, 5), WHEAT_GOLD, 0, 0.43, 0);
    this.pennant.position.set(0, 0.35, 0);
    pole.add(this.pennant);
    for (let i = 0; i < 3; i++) {
      box(this.pennant, i === 1 ? SCARLET : RIBBON, 0.105 + i * 0.165, -i * 0.018, 0,
        0.17, 0.115 - i * 0.022, 0.018, 0, 0, -0.06 * i);
    }
    this.swayers.push({ node: this.pennant, offset: 0.4, amplitude: 0.16, speed: 0.11 });
  }

  private addGate(): void {
    box(this.root, TUNNEL_DARK, BARN_X, DECK_TOP + 0.4, GATE_Z, 0.46, 0.8, 0.06);
    for (const side of [-1, 1]) {
      box(this.root, WOOD_DARK, BARN_X + side * 0.275, DECK_TOP + 0.45, GATE_Z + 0.045,
        0.075, 0.92, 0.095, 0.01, 0, side * 0.018);
    }
    box(this.root, WOOD_DARK, BARN_X, DECK_TOP + 0.88, GATE_Z + 0.045, 0.66, 0.1, 0.12, 0, 0, 0.02);
    box(this.root, WOOD_PALE, BARN_X, DECK_TOP + 0.985, GATE_Z + 0.035, 0.46, 0.095, 0.065, 0, 0, -0.035);
    for (let i = 0; i < 3; i++) {
      part(this.root, new THREE.SphereGeometry(0.027, 6, 4), i === 1 ? WHEAT_LIGHT : WHEAT_GOLD,
        BARN_X - 0.06 + i * 0.06, DECK_TOP + 1.0 + (i === 1 ? 0.025 : 0) - Math.abs(i - 1) * 0.012,
        GATE_Z + 0.075).scale.set(0.8, 1.8, 0.65);
    }
    const hingeY = DECK_TOP + 0.02;
    this.barnDoorLeft.position.set(BARN_X - 0.23, hingeY, GATE_Z + 0.085);
    this.barnDoorRight.position.set(BARN_X + 0.23, hingeY, GATE_Z + 0.085);
    this.root.add(this.barnDoorLeft, this.barnDoorRight);
    this.buildDoorLeaf(this.barnDoorLeft, 1, DOOR_WOOD, WOOD_DARK);
    this.buildDoorLeaf(this.barnDoorRight, -1, DOOR_LIGHT, WOOD_DARK);
  }

  private buildDoorLeaf(parent: THREE.Group, direction: number, body: THREE.Material, trim: THREE.Material): void {
    const leafW = 0.225;
    const leafH = 0.76;
    const cx = direction * leafW * 0.5;
    for (let i = 0; i < 2; i++) {
      box(parent, i % 2 === 0 ? body : trim, cx, leafH * 0.5, 0,
        leafW * 0.5 + 0.004, leafH, 0.036, 0, 0, direction * (i === 0 ? -0.012 : 0.014));
    }
    box(parent, trim, cx, 0.11, 0.026, leafW - 0.015, 0.055, 0.022, 0, 0, 0.01);
    box(parent, trim, cx, leafH - 0.12, 0.026, leafW - 0.015, 0.055, 0.022, 0, 0, -0.01);
    box(parent, trim, cx + direction * 0.015, leafH * 0.5, 0.028, 0.045, leafH * 0.88, 0.022,
      0, 0, direction * 0.62);
    for (const y of [0.18, 0.58]) {
      box(parent, IRON, direction * 0.085, y, 0.032, 0.155, 0.03, 0.02);
    }
    part(parent, new THREE.TorusGeometry(0.03, 0.008, 5, 9), IRON,
      -direction * 0.075, 0.38, 0.042);
  }

  private addAnnex(): void {
    const floorY = DECK_TOP + 0.02;
    const top = DECK_TOP + ANNEX_H;
    box(this.root, DOOR_WOOD, ANNEX_X, floorY, ANNEX_Z, ANNEX_W, 0.04, 0.76);
    // Hollow room walls: left, right, back and front strips around the doorway.
    box(this.root, WOOD_DARK, -0.96, DECK_TOP + ANNEX_H * 0.5, ANNEX_Z, 0.05, ANNEX_H, 0.76);
    box(this.root, WOOD_DARK, -0.1, DECK_TOP + ANNEX_H * 0.5, ANNEX_Z, 0.05, ANNEX_H, 0.76);
    box(this.root, WOOD_DARK, ANNEX_X, DECK_TOP + ANNEX_H * 0.5, 0.055, ANNEX_W, ANNEX_H, 0.05);
    box(this.root, WOOD_PALE, -0.83, DECK_TOP + ANNEX_H * 0.5, ANNEX_FRONT_Z, 0.26, ANNEX_H, 0.05, 0, 0, -0.018);
    box(this.root, WOOD, -0.21, DECK_TOP + ANNEX_H * 0.5, ANNEX_FRONT_Z, 0.22, ANNEX_H, 0.05, 0, 0, 0.016);
    box(this.root, WOOD_DARK, ANNEX_X, top - 0.1, ANNEX_FRONT_Z, ANNEX_W, 0.2, 0.06, 0, 0, 0.012);
    for (const x of [-0.96, -0.7, -0.32, -0.1]) {
      box(this.root, WOOD_DARK, x, DECK_TOP + ANNEX_H * 0.5, ANNEX_FRONT_Z + 0.04,
        0.052, ANNEX_H + 0.04, 0.055, 0, 0, (x + 0.5) * 0.035);
    }
    // Visible vertical planks on the annex front and left side.
    for (let i = 0; i < 2; i++) {
      box(this.root, i === 0 ? WOOD_PALE : WOOD, -0.87 + i * 0.085, DECK_TOP + 0.42,
        ANNEX_FRONT_Z + 0.03, 0.078, 0.75, 0.025, 0, 0, 0.015 * (i * 2 - 1));
    }
    for (let i = 0; i < 3; i++) {
      box(this.root, i % 2 === 0 ? WOOD : WOOD_PALE, -0.99, DECK_TOP + 0.42,
        0.17 + i * 0.25, 0.028, 0.76, 0.23, 0, 0, i === 1 ? 0.015 : -0.012);
    }

    // Roomy plank door hinged on the left, swinging outward toward +Z.
    this.annexDoor.position.set(ANNEX_DOOR_HINGE_X, DECK_TOP + 0.008, ANNEX_FRONT_Z + 0.055);
    this.root.add(this.annexDoor);
    const doorW = ANNEX_DOOR_WIDTH;
    for (let i = 0; i < 2; i++) {
      box(this.annexDoor, i === 0 ? DOOR_WOOD : DOOR_LIGHT, doorW * 0.5, ANNEX_DOOR_HEIGHT * 0.5, 0,
        doorW * 0.5 + 0.002, ANNEX_DOOR_HEIGHT, 0.036, 0, 0, i === 0 ? -0.012 : 0.014);
    }
    box(this.annexDoor, WOOD_DARK, doorW * 0.5, 0.1, 0.025, doorW - 0.02, 0.055, 0.02, 0, 0, 0.01);
    box(this.annexDoor, WOOD_DARK, doorW * 0.5, ANNEX_DOOR_HEIGHT - 0.12, 0.025, doorW - 0.02, 0.055, 0.02, 0, 0, -0.012);
    box(this.annexDoor, WOOD_DARK, doorW * 0.5, ANNEX_DOOR_HEIGHT * 0.5, 0.027, 0.045, ANNEX_DOOR_HEIGHT * 0.75, 0.02, 0, 0, 0.55);
    part(this.annexDoor, new THREE.TorusGeometry(0.026, 0.008, 5, 9), IRON,
      doorW - 0.05, ANNEX_DOOR_HEIGHT * 0.48, 0.042);
    box(this.annexDoor, WHEAT_GOLD, doorW * 0.5, ANNEX_DOOR_HEIGHT * 0.62, 0.043, 0.11, 0.07, 0.02, 0, 0, 0.14);

    // Interior: bunk along the back wall, pillow, blanket, shelf and hanging lantern.
    box(this.root, WOOD_DARK, -0.56, DECK_TOP + 0.14, 0.19, 0.56, 0.07, 0.25);
    box(this.root, CANVAS, -0.56, DECK_TOP + 0.205, 0.19, 0.53, 0.065, 0.23, 0, 0.01, 0.01);
    box(this.root, SCARLET, -0.5, DECK_TOP + 0.245, 0.2, 0.32, 0.025, 0.225, 0, 0.02, 0.01);
    part(this.root, new THREE.SphereGeometry(0.07, 8, 6), CANVAS, -0.75, DECK_TOP + 0.27, 0.18, 0, 0, 0.1)
      .scale.set(1.15, 0.55, 0.82);
    box(this.root, WOOD_DARK, -0.24, DECK_TOP + 0.55, 0.25, 0.28, 0.035, 0.13);
    box(this.root, WOOD_PALE, -0.3, DECK_TOP + 0.585, 0.25, 0.05, 0.075, 0.05);
    box(this.root, WHEAT_GOLD, -0.21, DECK_TOP + 0.595, 0.24, 0.09, 0.075, 0.07, 0, 0.2, 0.1);
    const spare = makeWheatSheaf(0.46, 4);
    spare.position.set(-0.84, DECK_TOP + 0.05, 0.57);
    spare.rotation.set(0.05, 0.2, 0.14);
    this.root.add(spare);
    const tinyBarrel = makeBarrel(false, WOOD_PALE, IRON);
    tinyBarrel.scale.setScalar(0.34);
    tinyBarrel.position.set(-0.25, DECK_TOP + 0.04, 0.56);
    this.root.add(tinyBarrel);
    part(this.root, UNIT_BOX_GEO, LANTERN, -0.23, DECK_TOP + 0.68, 0.5).scale.set(0.06, 0.09, 0.06);
    box(this.root, IRON, -0.23, DECK_TOP + 0.74, 0.5, 0.045, 0.025, 0.045);
    const glow = new THREE.PointLight(0xffb347, 0.45, 0.7, 2);
    glow.position.set(-0.26, DECK_TOP + 0.63, 0.5);
    this.root.add(glow);

    // Outside bench, boots and a spare sickle on the front strip beside the door.
    box(this.root, WOOD_PALE, -0.83, DECK_TOP + 0.18, 0.9, 0.22, 0.035, 0.11, 0, 0.04, 0);
    box(this.root, WOOD_DARK, -0.9, DECK_TOP + 0.09, 0.88, 0.04, 0.18, 0.09);
    box(this.root, WOOD_DARK, -0.76, DECK_TOP + 0.09, 0.9, 0.04, 0.18, 0.09);
    box(this.root, WOOD_DARK, -0.21, DECK_TOP + 0.27, ANNEX_FRONT_Z + 0.075, 0.035, 0.035, 0.34, 0.16, 0, 0.1);
    part(this.root, new THREE.TorusGeometry(0.08, 0.02, 4, 10, Math.PI * 1.15), STEEL_BLADE,
      -0.21, DECK_TOP + 0.42, ANNEX_FRONT_Z + 0.09, 0.15, Math.PI / 2, 0.5).scale.set(1, 1.25, 0.7);

    // Wide layered thatch roof leaning onto the cone barn.
    const roof = new THREE.Group();
    roof.position.set(ANNEX_X, DECK_TOP + 1.0, ANNEX_Z);
    roof.rotation.z = 0.27;
    roof.rotation.x = 0.018;
    this.root.add(roof);
    box(roof, STRAW_DARK, 0, 0, 0, 1.0, 0.075, 0.94);
    const strips: readonly [number, THREE.Material][] = [
      [-0.37, STRAW_DARK], [-0.13, STRAW], [0.12, THATCH_LIGHT], [0.36, STRAW]
    ];
    for (const [x, material] of strips) {
      box(roof, material, x, 0.05, -0.01, 0.245, 0.05, 0.93, 0, 0, 0.012 * (x > 0 ? 1 : -1));
    }
    for (let i = 0; i < 6; i++) {
      const fringe = part(roof, new THREE.ConeGeometry(0.055, 0.16, 4), i % 2 === 0 ? STRAW : STRAW_DARK,
        -0.51, -0.055, -0.39 + i * 0.155, Math.PI, 0, 0.38);
      fringe.scale.set(1, 1, 0.65);
    }
    addBeam(this.root, new THREE.Vector3(-0.94, DECK_TOP, 0.86), new THREE.Vector3(-0.98, 1.03, 0.86), 0.06, WOOD_DARK);
    addBeam(this.root, new THREE.Vector3(-0.96, 1.0, 0.84), new THREE.Vector3(-0.5, 1.17, 0.84), 0.045, WOOD_DARK);
  }

  private addHoist(): void {
    const beamY = ROOF_BASE_Y + 0.86;
    const start = new THREE.Vector3(BARN_X + 0.08, beamY, BARN_Z + 0.55);
    const end = new THREE.Vector3(BARN_X + 0.08, beamY, BARN_Z + 1.12);
    addBeam(this.root, start, end, 0.065, WOOD_DARK);
    addBeam(this.root,
      new THREE.Vector3(BARN_X + 0.08, beamY - 0.27, BARN_Z + 0.58), end, 0.045, WOOD);
    part(this.root, new THREE.TorusGeometry(0.06, 0.018, 6, 12), IRON,
      BARN_X + 0.08, beamY - 0.055, BARN_Z + 1.08, 0, Math.PI / 2, 0);
    part(this.root, new THREE.CylinderGeometry(0.038, 0.038, 0.065, 8), WOOD_DARK,
      BARN_X + 0.08, beamY - 0.055, BARN_Z + 1.08, 0, 0, Math.PI / 2);
    this.hoist.position.set(BARN_X + 0.08, beamY - 0.07, BARN_Z + 1.12);
    this.root.add(this.hoist);
    addRope(this.hoist, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.45, 0), 0.014);
    const sack = new THREE.Group();
    sack.position.set(0, -0.53, 0);
    const sackGeo = new THREE.SphereGeometry(0.09, 8, 6);
    part(sack, sackGeo, SACK, 0, 0, 0, 0.1, 0.1, 0.14).scale.set(0.9, 0.85, 0.78);
    box(sack, WHEAT_GOLD, 0, 0.075, 0.015, 0.075, 0.03, 0.06, 0, 0.1, 0.15);
    this.hoist.add(sack);
    this.swayers.push({ node: this.hoist, offset: 1.6, amplitude: 0.075, speed: 0.08 });
  }

  private addDetails(): void {
    const giant = makeWheatSheaf(1.28, 5);
    giant.position.set(1.03, DECK_TOP - 0.02, 0.16);
    giant.rotation.set(-0.03, 0.3, -0.15);
    this.root.add(giant);
    this.swayers.push({ node: giant, offset: 2.7, amplitude: 0.025, speed: 0.06 });
    const companion = makeWheatSheaf(0.9, 8);
    companion.position.set(1.01, DECK_TOP - 0.01, 0.34);
    companion.rotation.set(0.03, -0.2, -0.17);
    this.root.add(companion);
    addRope(this.root, new THREE.Vector3(0.92, 1.02, 0.12), new THREE.Vector3(0.9, 1.16, 0.12), 0.018);
    const barrel = makeBarrel(false, WOOD, IRON);
    barrel.scale.setScalar(0.56);
    barrel.position.set(0.93, DECK_TOP, -0.2);
    this.root.add(barrel);

    this.outputBin.position.set(0.8, DECK_TOP, 0.62);
    this.outputBin.rotation.y = 0.08;
    this.root.add(this.outputBin);
    const crate = makeOpenCrate(WOOD_PALE, WOOD_DARK);
    crate.scale.setScalar(0.74);
    this.outputBin.add(crate);
    for (let i = 0; i < OUTPUT_MAX; i++) {
      const sheaf = makeWheatSheaf(0.34, i + 11);
      const col = i % 4;
      const row = Math.floor(i / 4);
      sheaf.position.set((col - 1.5) * 0.059, 0.028, (row - 0.5) * 0.08);
      sheaf.rotation.set(0.03 * ((i % 2) * 2 - 1), 0.2 * ((i % 3) - 1), 0.04 * (row - 0.5));
      sheaf.scale.setScalar(0.86);
      sheaf.visible = false;
      this.outputBin.add(sheaf);
      this.outputSheaves.push(sheaf);
    }
    const sackA = new THREE.Group();
    sackA.position.set(0.88, DECK_TOP + 0.06, 0.44);
    sackA.rotation.y = -0.25;
    part(sackA, new THREE.SphereGeometry(0.085, 8, 6), SACK, 0, 0.02, 0, 0.04, 0, 0.06).scale.set(0.95, 0.8, 0.78);
    box(sackA, WHEAT_GOLD, 0, 0.09, 0.02, 0.07, 0.03, 0.055, 0, 0.1, 0.12);
    this.root.add(sackA);
  }

  private addParkedCart(): void {
    const cart = makeParkedWheatCart();
    cart.position.set(0.78, 0.025, 1.04);
    cart.rotation.y = -0.36;
    this.root.add(cart);
  }

  public sync(building: Building): void {
    const count = Math.min(OUTPUT_MAX, Math.max(0, Math.round(building.getOutputFill() * OUTPUT_MAX)));
    for (let i = 0; i < this.outputSheaves.length; i++) {
      this.outputSheaves[i].visible = i < count;
    }
  }

  public setDoorOpen(open: boolean): void {
    this.annexTarget = open ? 1 : 0;
  }

  public animate(timeTicks: number, _working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const dt = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    for (const swayer of this.swayers) {
      swayer.node.rotation.z = Math.sin(timeTicks * swayer.speed + swayer.offset) * swayer.amplitude;
      swayer.node.rotation.x = Math.cos(timeTicks * swayer.speed * 0.7 + swayer.offset) * swayer.amplitude * 0.45;
    }
    this.annexOpen = stepToward(this.annexOpen, this.annexTarget, dt * 0.26);
    this.annexDoor.rotation.y = -this.annexOpen * 1.18 - Math.sin(this.annexOpen * Math.PI) * 0.04;
  }
}

function stepToward(current: number, target: number, maxStep: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maxStep) return target;
  return current + Math.sign(delta) * maxStep;
}

export function createWheatFarmModel(): WheatFarmModel {
  return new WheatFarmModel();
}
