import { TownHall } from "@sandtide/core-sim";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { buildingYaw } from "../utils/buildingRotation";
import {
  CANVAS,
  GOLD,
  GOLD_DARK,
  PopIn,
  ROPE,
  TUNNEL_DARK,
  UNIT_BOX_GEO,
  WINDOW_LIT,
  WOOD,
  WOOD_DARK,
  WOOD_PALE,
  addCrookedDeck,
  addRope,
  disableShadows,
  enableShadows,
  makeLifebuoy,
  makeRopeCoil,
  part
} from "./buildings/BuildingParts";

const DECK_WIDTH = 2.9;
const DECK_BOARDS = 11;
const DECK_TOP = 0.104;
const HULL_LEAN = THREE.MathUtils.degToRad(15);
const SHIP_X = 0.08;
const SHIP_Y = 0.015;
const SHIP_Z = -0.04;
const WHEEL_Y = 0.68;
const WHEEL_Z = 0.84;
const FLAG_WIDTH = 1.22;
const FLAG_HEIGHT = 0.76;
const FLAG_CENTER_Y = 2.0;
const FLAG_UV_HEIGHT = 320;
const HEALTHY_TINT = 0xffffff;
const HURT_TINT = 0x8a6f6f;
const HURT_HP_FRACTION = 0.35;
const BONE_HEX = "#f4ead2";
const INK_HEX = "#1f1714";
const FLAG_RED_HEX = "#c93b2b";
const FLAG_RED_DARK_HEX = "#a52f23";
const FLAG_RED_LIGHT_HEX = "#d94b38";

function makeHullGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.44, -0.14);
  shape.lineTo(0.44, -0.14);
  shape.quadraticCurveTo(0.8, 0.32, 0.9, 1.18);
  shape.lineTo(0.98, 1.94);
  shape.lineTo(-1.0, 1.99);
  shape.lineTo(-0.92, 1.2);
  shape.quadraticCurveTo(-0.8, 0.32, -0.44, -0.14);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1.2,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.045,
    bevelSegments: 1,
    curveSegments: 4
  });
  geometry.translate(0, 0, -0.6);
  return geometry;
}

function makeArchGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.5, 0.5);
  shape.absarc(0, 0.5, 0.5, 0, Math.PI, false);
  shape.lineTo(-0.5, 0);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 4
  });
  geometry.translate(0, 0, -0.02);
  return geometry;
}

function makeHalfCylinder(radius: number, length: number): THREE.CylinderGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 10, 1, false, 0, Math.PI);
  geometry.rotateZ(Math.PI / 2);
  return geometry;
}

const HULL_GEO = makeHullGeometry();
const ARCH_GEO = makeArchGeometry();
const BALUSTER_GEO = new THREE.LatheGeometry(
  [
    new THREE.Vector2(0.04, 0),
    new THREE.Vector2(0.024, 0.055),
    new THREE.Vector2(0.044, 0.14),
    new THREE.Vector2(0.022, 0.225),
    new THREE.Vector2(0.034, 0.29)
  ],
  6
);
const CORKSCREW_GEO = new THREE.TorusGeometry(0.17, 0.035, 5, 8, Math.PI / 2);
const MEDALLION_GEO = new THREE.CylinderGeometry(0.095, 0.095, 0.04, 8);
const MAST_GEO = new THREE.CylinderGeometry(0.045, 0.085, 2.38, 8);
const CROW_NEST_GEO = new THREE.CylinderGeometry(0.24, 0.17, 0.17, 8);
const CROW_RIM_GEO = new THREE.TorusGeometry(0.235, 0.026, 5, 10);
const YARD_GEO = new THREE.CylinderGeometry(0.035, 0.05, 1.32, 6);
const SAIL_ROLL_GEO = new THREE.CylinderGeometry(0.078, 0.078, 0.86, 7);
const SAIL_TIE_GEO = new THREE.TorusGeometry(0.086, 0.014, 4, 8);
const FINIAL_GEO = new THREE.SphereGeometry(0.065, 8, 6);
const WHEEL_RIM_GEO = new THREE.TorusGeometry(0.4, 0.045, 6, 12);
const WHEEL_SPOKE_GEO = new THREE.CylinderGeometry(0.022, 0.028, 0.94, 6);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.1, 0.115, 0.12, 8);
const WHEEL_AXLE_GEO = new THREE.CylinderGeometry(0.055, 0.055, 0.18, 6);
const CHEST_BASE_GEO = new RoundedBoxGeometry(0.48, 0.22, 0.34, 2, 0.035);
const CHEST_LID_GEO = makeHalfCylinder(0.17, 0.5);
const CHEST_LID_BAND_GEO = makeHalfCylinder(0.183, 0.045);
const COIN_GEO = new THREE.CylinderGeometry(0.04, 0.04, 0.012, 8);
const PORTHOLE_RING_GEO = new THREE.TorusGeometry(0.105, 0.026, 5, 10);
const PORTHOLE_GLASS_GEO = new THREE.CylinderGeometry(0.082, 0.082, 0.022, 8);

function addBox(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number, y: number, z: number,
  width: number, height: number, depth: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(width, height, depth);
  return mesh;
}

function addArch(
  parent: THREE.Object3D,
  material: THREE.Material,
  x: number, bottomY: number, z: number,
  width: number, height: number
): THREE.Mesh {
  const mesh = part(parent, ARCH_GEO, material, x, bottomY, z);
  mesh.scale.set(width, height, 1);
  return mesh;
}

function addSternWindow(
  ship: THREE.Group,
  glass: THREE.Group,
  x: number, bottomY: number, width: number, height: number
): void {
  addArch(ship, GOLD_DARK, x, bottomY - 0.035, 0.665, width + 0.07, height + 0.07);
  addArch(glass, WINDOW_LIT, x, bottomY, 0.688, width, height);
  addBox(ship, WOOD_DARK, x, bottomY + height * 0.5, 0.72, 0.024, height * 0.78, 0.018);
  addBox(ship, WOOD_DARK, x, bottomY + height * 0.44, 0.72, width * 0.88, 0.024, 0.018);
}

/** Adds a low-poly, slightly crooked balcony with carved corbels and a railing. */
function addCaptainBalcony(ship: THREE.Group): void {
  addBox(ship, WOOD_DARK, 0, 1.16, 0.86, 1.72, 0.075, 0.44, 0, 0, -0.012);
  for (let i = 0; i < 3; i++) {
    addBox(
      ship, i % 2 === 0 ? WOOD : WOOD_PALE,
      0, 1.205, 0.72 + i * 0.14, 1.66, 0.03, 0.12,
      0, 0.02 * (i - 1), 0.015 * (i % 2 === 0 ? -1 : 1)
    );
  }
  addBox(ship, WOOD_DARK, 0, 1.525, 1.065, 1.68, 0.065, 0.07, 0, 0, 0.015);
  for (const x of [-0.82, 0.82]) {
    addBox(ship, WOOD_DARK, x, 1.525, 0.87, 0.065, 0.065, 0.42, 0, 0, 0.01 * Math.sign(x));
  }
  for (let i = 0; i < 7; i++) {
    const x = -0.72 + i * 0.24;
    part(ship, BALUSTER_GEO, i % 2 === 0 ? WOOD_PALE : WOOD, x, 1.22, 1.06, 0, 0, 0.025 * ((i % 3) - 1));
  }
  for (const x of [-0.82, 0.82]) {
    for (const z of [0.78, 0.96]) {
      part(ship, BALUSTER_GEO, WOOD_PALE, x, 1.22, z, 0, 0, 0.02 * Math.sign(x));
    }
  }
  part(ship, CORKSCREW_GEO, GOLD_DARK, 0.62, 1.06, 0.715);
  part(ship, CORKSCREW_GEO, GOLD_DARK, -0.62, 1.06, 0.715, 0, 0, Math.PI / 2);
  part(ship, MEDALLION_GEO, GOLD, 0, 1.08, 0.705, Math.PI / 2);
}

/** Overlapping strake rows across a hull face; front and back share the same layout. */
function addHullStrakeRows(ship: THREE.Group, z: number): void {
  const plankY = [0.1, 0.36, 0.62, 0.88, 1.14, 1.4, 1.66];
  const plankW = [1.13, 1.36, 1.54, 1.68, 1.78, 1.84, 1.88];
  for (let i = 0; i < plankY.length; i++) {
    addBox(
      ship, i % 2 === 0 ? WOOD : WOOD_DARK,
      0.012 * ((i % 3) - 1), plankY[i], z,
      plankW[i], 0.045, 0.032,
      0, 0, 0.008 * ((i % 3) - 1)
    );
  }
}

/** Adds overlapping side strakes and warm portholes so the broadside is not a blank slab. */
function addHullSideDetails(ship: THREE.Group, glass: THREE.Group): void {
  const plankY = [0.28, 0.56, 0.84, 1.12, 1.4, 1.68];
  // Hull contour plus bevel thickness, so the strakes sit proud of the broadside.
  const sideX = [0.733, 0.833, 0.899, 0.945, 0.975, 1.005];
  for (const side of [-1, 1]) {
    for (let i = 0; i < plankY.length; i++) {
      addBox(
        ship, i % 2 === 0 ? WOOD : WOOD_DARK,
        side * sideX[i], plankY[i], 0.02,
        0.96, 0.05, 0.035,
        0, side * (Math.PI / 2 + 0.012 * ((i % 3) - 1)), 0.008 * ((i % 2) * 2 - 1)
      );
    }
    const portholeX = side * 0.908;
    part(glass, PORTHOLE_GLASS_GEO, WINDOW_LIT, portholeX, 0.84, -0.27, 0, 0, Math.PI / 2);
    part(ship, PORTHOLE_RING_GEO, GOLD_DARK, portholeX, 0.84, -0.27, 0, Math.PI / 2, 0);
  }
}

/** Fits the steering wheel over the dark entrance arch on the stern. */
function addSteeringWheelDoor(ship: THREE.Group): void {
  addArch(ship, WOOD_DARK, 0, 0.17, 0.67, 0.76, 0.98);
  addArch(ship, TUNNEL_DARK, 0, 0.2, 0.69, 0.63, 0.9);

  const wheel = new THREE.Group();
  wheel.position.set(-0.02, WHEEL_Y, WHEEL_Z);
  wheel.rotation.z = 0.11;
  ship.add(wheel);
  part(wheel, WHEEL_AXLE_GEO, TUNNEL_DARK, 0, 0, -0.08, Math.PI / 2);
  part(wheel, WHEEL_RIM_GEO, WOOD_PALE, 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    part(wheel, WHEEL_SPOKE_GEO, i % 2 === 0 ? WOOD_PALE : WOOD, 0, 0, 0, 0, 0, angle);
  }
  part(wheel, WHEEL_HUB_GEO, GOLD, 0, 0, 0.02, Math.PI / 2);
}

/** Builds the leaning stern, mast and rigging, and returns the animated flag pieces. */
function addGalleonStern(model: THREE.Object3D): {
  flag: THREE.Mesh;
  flagGeometry: THREE.PlaneGeometry;
  flagMaterial: THREE.MeshStandardMaterial;
  glass: THREE.Group;
} {
  const ship = new THREE.Group();
  ship.position.set(SHIP_X, SHIP_Y, SHIP_Z);
  ship.rotation.set(0, -0.045, HULL_LEAN);
  model.add(ship);

  part(ship, HULL_GEO, WOOD_DARK, 0, 0, 0);
  addHullStrakeRows(ship, 0.657);
  addHullStrakeRows(ship, -0.657);
  addBox(ship, GOLD_DARK, 0, 1.955, 0.69, 2.02, 0.065, 0.065, 0, 0, 0.022);
  addBox(ship, GOLD_DARK, 0, 1.98, -0.69, 2.02, 0.065, 0.065, 0, 0, -0.02);
  addBox(ship, GOLD_DARK, 0, 1.245, 0.688, 1.88, 0.045, 0.05, 0, 0, -0.008);

  const glass = new THREE.Group();
  ship.add(glass);
  addHullSideDetails(ship, glass);
  addSternWindow(ship, glass, -0.6, 0.62, 0.22, 0.34);
  addSternWindow(ship, glass, 0.6, 0.62, 0.22, 0.34);
  for (const x of [-0.56, 0, 0.56]) {
    addSternWindow(ship, glass, x, 1.3, 0.3, 0.56);
  }

  addSteeringWheelDoor(ship);
  addCaptainBalcony(ship);

  const buoy = makeLifebuoy();
  buoy.position.set(0.95, 0.78, 0.18);
  buoy.rotation.y = Math.PI / 2 + 0.08;
  buoy.scale.setScalar(1.05);
  ship.add(buoy);

  // Mast, crow's nest, furled sail, yard and rigging.
  const mast = new THREE.Group();
  mast.position.set(-0.04, 1.52, -0.28);
  mast.rotation.set(0.015, 0, -0.025);
  ship.add(mast);
  part(mast, MAST_GEO, WOOD_DARK, 0, 1.19, 0);
  part(mast, CROW_NEST_GEO, WOOD, 0, 1.2, 0);
  part(mast, CROW_RIM_GEO, GOLD_DARK, 0, 1.285, 0, Math.PI / 2);
  part(mast, SAIL_ROLL_GEO, CANVAS, 0, 1.47, 0.02, 0, 0, Math.PI / 2);
  for (const x of [-0.25, 0, 0.25]) {
    part(mast, SAIL_TIE_GEO, ROPE, x, 1.47, 0.02, 0, Math.PI / 2);
  }
  part(mast, YARD_GEO, WOOD_DARK, 0, 1.61, 0, 0, 0, Math.PI / 2);
  part(mast, FINIAL_GEO, GOLD, 0, 2.42, 0);

  addRope(ship, new THREE.Vector3(-0.07, 2.66, -0.28), new THREE.Vector3(-0.93, 1.95, -0.08), 0.015);
  addRope(ship, new THREE.Vector3(-0.01, 2.66, -0.28), new THREE.Vector3(0.89, 1.93, -0.08), 0.015);
  addRope(ship, new THREE.Vector3(-0.66, 3.1, -0.28), new THREE.Vector3(-0.98, 1.98, -0.16), 0.013);
  addRope(ship, new THREE.Vector3(0.58, 3.1, -0.28), new THREE.Vector3(0.92, 1.96, -0.16), 0.013);

  const flagGeometry = new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, 12, 6);
  flagGeometry.translate(FLAG_WIDTH / 2, 0, 0);
  const flagMaterial = new THREE.MeshStandardMaterial({
    map: getJollyRogerTexture(),
    alphaTest: 0.45,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0,
    flatShading: true
  });
  const flag = new THREE.Mesh(flagGeometry, flagMaterial);
  flag.position.set(0.045, FLAG_CENTER_Y, 0.035);
  flag.frustumCulled = false;
  mast.add(flag);
  return { flag, flagGeometry, flagMaterial, glass };
}

function addGoldChest(model: THREE.Object3D): void {
  const chest = new THREE.Group();
  chest.position.set(0.78, DECK_TOP, 1.07);
  chest.rotation.y = -0.27;
  chest.scale.setScalar(1.08);
  model.add(chest);

  part(chest, CHEST_BASE_GEO, GOLD, 0, 0.11, 0);
  for (const x of [-0.105, 0.105]) {
    addBox(chest, WOOD_DARK, x, 0.115, 0.174, 0.14, 0.12, 0.022);
  }
  addBox(chest, GOLD_DARK, 0, 0.035, 0, 0.505, 0.055, 0.365);
  addBox(chest, GOLD_DARK, 0, 0.22, 0, 0.5, 0.04, 0.34);
  part(chest, CHEST_LID_GEO, GOLD, 0, 0.235, 0);
  for (const x of [-0.17, 0, 0.17]) {
    part(chest, CHEST_LID_BAND_GEO, GOLD_DARK, x, 0.235, 0);
  }
  addBox(chest, GOLD_DARK, 0, 0.17, 0.186, 0.095, 0.115, 0.035);
  addBox(chest, TUNNEL_DARK, 0, 0.17, 0.207, 0.026, 0.05, 0.014);
  const coins: [number, number, number, number][] = [
    [-0.34, 0.006, 0.18, 0.2], [-0.24, 0.006, 0.26, -0.4],
    [0.33, 0.006, 0.12, 0.7], [0.29, 0.006, 0.22, -0.18], [0.37, 0.006, 0.22, 0.45]
  ];
  for (const [x, y, z, ry] of coins) {
    part(chest, COIN_GEO, GOLD, x, y, z, 0, ry, 0);
  }
}

let jollyRogerTexture: THREE.CanvasTexture | null = null;

function drawClawArm(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, x2: number, y2: number
): void {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.lineCap = "round";
  ctx.strokeStyle = INK_HEX;
  ctx.lineWidth = 29;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = BONE_HEX;
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Two pointed pincer lobes turn each crossed arm into a crab claw.
  ctx.save();
  ctx.translate(x2, y2);
  ctx.rotate(angle);
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK_HEX;
  ctx.fillStyle = BONE_HEX;
  ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-14, side * 10);
    ctx.quadraticCurveTo(10, side * 30, 48, side * 21);
    ctx.quadraticCurveTo(63, side * 15, 47, side * 9);
    ctx.quadraticCurveTo(22, side * 5, -4, side * 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawSkull(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.fillStyle = BONE_HEX;
  ctx.strokeStyle = INK_HEX;
  ctx.lineWidth = 6;

  ctx.beginPath();
  ctx.ellipse(256, 138, 66, 61, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(219, 172);
  ctx.lineTo(293, 172);
  ctx.lineTo(291, 211);
  ctx.quadraticCurveTo(289, 228, 272, 228);
  ctx.lineTo(240, 228);
  ctx.quadraticCurveTo(223, 228, 221, 211);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Hide the seam where the jaw overlaps the cranium.
  ctx.fillStyle = BONE_HEX;
  ctx.fillRect(223, 174, 66, 24);

  ctx.fillStyle = INK_HEX;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(256 + side * 26, 139);
    ctx.rotate(side * 0.28);
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.moveTo(256, 157);
  ctx.lineTo(245, 178);
  ctx.lineTo(267, 178);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = INK_HEX;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(235, 200);
  ctx.lineTo(235, 222);
  ctx.moveTo(256, 200);
  ctx.lineTo(256, 224);
  ctx.moveTo(277, 200);
  ctx.lineTo(277, 222);
  ctx.stroke();
  ctx.restore();
}

/** Procedural, alpha-tested Jolly Roger with crossed crab claws and a torn fly edge. */
function getJollyRogerTexture(): THREE.CanvasTexture {
  if (jollyRogerTexture !== null) return jollyRogerTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = FLAG_UV_HEIGHT;
  const ctx = canvas.getContext("2d");

  if (ctx !== null) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(505, 4);
    ctx.lineTo(492, 54);
    ctx.lineTo(510, 98);
    ctx.lineTo(486, 150);
    ctx.lineTo(506, 198);
    ctx.lineTo(478, 238);
    ctx.lineTo(502, 276);
    ctx.lineTo(466, 314);
    ctx.lineTo(250, 312);
    ctx.lineTo(80, 304);
    ctx.lineTo(0, 312);
    ctx.closePath();
    ctx.fillStyle = FLAG_RED_HEX;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = FLAG_RED_LIGHT_HEX;
    ctx.fillRect(0, 0, canvas.width, 24);
    ctx.fillStyle = FLAG_RED_DARK_HEX;
    ctx.fillRect(0, 270, canvas.width, 50);
    ctx.restore();

    ctx.strokeStyle = "#5b1712";
    ctx.lineWidth = 7;
    ctx.stroke();

    drawClawArm(ctx, 142, 256, 382, 74);
    drawClawArm(ctx, 370, 256, 130, 74);
    drawSkull(ctx);

    // Torn-out holes near the fly edge.
    ctx.globalCompositeOperation = "destination-out";
    const holes: [number, number][][] = [
      [[430, 54], [463, 42], [447, 92]],
      [[456, 178], [488, 160], [471, 216]],
      [[92, 301], [112, 284], [106, 315]],
      [[300, 310], [318, 294], [312, 319]]
    ];
    for (const hole of holes) {
      ctx.beginPath();
      ctx.moveTo(hole[0][0], hole[0][1]);
      ctx.lineTo(hole[1][0], hole[1][1]);
      ctx.lineTo(hole[2][0], hole[2][1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  jollyRogerTexture = new THREE.CanvasTexture(canvas);
  jollyRogerTexture.colorSpace = THREE.SRGBColorSpace;
  jollyRogerTexture.anisotropy = 4;
  jollyRogerTexture.needsUpdate = true;
  return jollyRogerTexture;
}

/**
 * Draws the Town Hall as the stern of a sunken galleon, driven into its crooked deck
 * at 15 degrees: steering wheel instead of a door, captain's balcony, a gold chest
 * by the entrance and a huge tearing Jolly Roger above the stern.
 */
export class TownHallRenderer {
  private readonly group = new THREE.Group();
  private readonly modelRoot = new THREE.Group();
  private readonly popIn: PopIn;
  private readonly flag: THREE.Mesh;
  private readonly flagGeometry: THREE.PlaneGeometry;
  private readonly flagBasePositions: Float32Array;
  private readonly flagMaterial: THREE.MeshStandardMaterial;

  constructor(scene: THREE.Scene) {
    this.group.add(this.modelRoot);

    addCrookedDeck(this.modelRoot, DECK_BOARDS, WOOD_DARK, WOOD, DECK_WIDTH, DECK_WIDTH);
    const stern = addGalleonStern(this.modelRoot);
    this.flag = stern.flag;
    this.flagGeometry = stern.flagGeometry;
    this.flagMaterial = stern.flagMaterial;
    this.flagBasePositions = new Float32Array(this.flagGeometry.attributes.position.array);
    addGoldChest(this.modelRoot);

    const ropeCoil = makeRopeCoil(0.2);
    ropeCoil.position.set(-0.92, DECK_TOP, 0.94);
    ropeCoil.rotation.y = 0.35;
    this.modelRoot.add(ropeCoil);

    enableShadows(this.modelRoot);
    // The flag is animated and the windows are indicators: keep them out of the shadow map.
    disableShadows(this.flag);
    disableShadows(stern.glass);

    this.popIn = new PopIn(this.modelRoot);
    this.group.visible = false;
    scene.add(this.group);
  }

  /** Returns true when the visible hall appeared/moved, or the pop-in finished. */
  public sync(townHall: TownHall | null, baseY = 0, nowMs = performance.now()): boolean {
    if (townHall === null) {
      const changed = this.group.visible;
      if (changed) {
        this.group.visible = false;
        this.popIn.cancel();
      }
      return changed;
    }

    const size = townHall.def.size;
    const x = townHall.x + (size - 1) * 0.5;
    const y = baseY;
    const z = townHall.z + (size - 1) * 0.5;
    const yaw = buildingYaw(townHall.rotation);
    const placementChanged = !this.group.visible ||
      this.group.position.x !== x ||
      this.group.position.y !== y ||
      this.group.position.z !== z ||
      this.group.rotation.y !== yaw;
    this.group.visible = true;

    let shadowChanged = placementChanged;
    if (placementChanged) {
      this.group.position.set(x, y, z);
      this.group.rotation.y = yaw;
      this.popIn.start(nowMs);
    }
    if (this.popIn.update(nowMs)) shadowChanged = true;

    const alive = townHall.isAlive;
    this.flag.visible = alive;
    if (alive) {
      this.waveFlag(nowMs);
      const hurt = townHall.hp <= townHall.maxHp * HURT_HP_FRACTION;
      this.flagMaterial.color.setHex(hurt ? HURT_TINT : HEALTHY_TINT);
    }
    return shadowChanged;
  }

  private waveFlag(nowMs: number): void {
    const attribute = this.flagGeometry.attributes.position as THREE.BufferAttribute;
    const positions = attribute.array as Float32Array;
    const base = this.flagBasePositions;
    const time = nowMs * 0.001;
    for (let i = 0; i < positions.length; i += 3) {
      const x = base[i];
      const y = base[i + 1];
      const fly = x / FLAG_WIDTH;
      positions[i] = x;
      positions[i + 1] = y + fly * (
        Math.sin(x * 4.6 - time * 5.6 + y * 1.5) * 0.04 - 0.025
      );
      positions[i + 2] = fly * FLAG_WIDTH * (
        Math.sin(x * 6.4 - time * 7.2 + y * 2.6) * 0.115 +
        Math.sin(x * 3.2 - time * 4.1 + y * 1.2) * 0.045
      );
    }
    attribute.needsUpdate = true;
  }
}
