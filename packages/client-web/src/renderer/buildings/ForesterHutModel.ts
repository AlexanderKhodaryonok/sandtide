import { Building } from "@sandtide/core-sim";
import * as THREE from "three";
import { BuildingModel } from "./BuildingModel";
import {
  BARK, COPPER, COPPER_DARK, IRON, PALM_LEAF, PALM_LEAF_DARK, SCARLET, SUGAR_LIGHT,
  TUNNEL_DARK, UNIT_BOX_GEO, WINDOW_LIT, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addCrookedDeck, disableShadows, enableShadows, makeBarrel, part, standardMaterial
} from "./BuildingParts";

const DECK_TOP = 0.1;
const HUT_X = -0.22;
const HUT_Z = -0.3;
const CAN_YAW = -0.12;
const CAN_SCALE = 0.66;

// Pirate rain-maker: rum-barrel cistern, ship's-wheel crank, pump rod and a
// crooked yardarm pipe dripping onto every seedling tub.
const BARREL_X = 0.815;
const BARREL_Z = 0.505;
const BARREL_SCALE = 0.58;
const PUMP_X = 0.775;
const PUMP_Z = 0.545;
const PUMP_BASE_Y = 0.33;
const WHEEL_X = 0.86;
const WHEEL_Y = 0.575;
const WHEEL_Z = 0.555;
const CRANK_RADIUS = 0.05;
const CONNECTING_ROD_LENGTH = 0.2;
const BOOM_START = new THREE.Vector3(0.895, 0.8, 0.43);
const BOOM_END = new THREE.Vector3(-0.82, 0.78, 0.72);
const PIPE_DROP = 0.047;
const DROPS_PER_ROSE = 4;

/** Deck walking height and doorway anchor shared with the forester worker renderer. */
export const FORESTER_HUT_DECK_TOP = DECK_TOP;
export const FORESTER_HUT_DOOR = { x: HUT_X - 0.22, z: 0.18 } as const;
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

// Small tub and watering-can pieces are local geometries; all shared
// colours and finishes come from BuildingParts.
const CAN_BODY_GEO = new THREE.CylinderGeometry(0.105, 0.135, 0.24, 12);
const CAN_OPENING_GEO = new THREE.CylinderGeometry(0.082, 0.082, 0.014, 12);
const CAN_RIM_GEO = new THREE.TorusGeometry(0.103, 0.014, 6, 14);
const CAN_BASE_BAND_GEO = new THREE.TorusGeometry(0.131, 0.011, 6, 14);
const CAN_HANDLE_GEO = new THREE.TorusGeometry(0.112, 0.021, 6, 12, Math.PI);
const CAN_GRIP_GEO = new THREE.CylinderGeometry(0.024, 0.024, 0.075, 7);
const CAN_COLLAR_GEO = new THREE.CylinderGeometry(0.045, 0.05, 0.05, 8);
const CAN_SPOUT_GEO = new THREE.CylinderGeometry(0.028, 0.042, 0.34, 8);
const CAN_ROSE_GEO = new THREE.CylinderGeometry(0.056, 0.034, 0.055, 8);
const CAN_ROSE_CAP_GEO = new THREE.CylinderGeometry(0.061, 0.061, 0.014, 10);

const WATER = standardMaterial(0x38bdf8, 0.25, 0.1);
const PIPE_GEO = new THREE.CylinderGeometry(1, 1, 1, 7);
const DROP_GEO = new THREE.SphereGeometry(0.023, 8, 6);
const ROSE_GEO = new THREE.CylinderGeometry(0.028, 0.052, 0.05, 8);
const ELBOW_GEO = new THREE.SphereGeometry(0.04, 7, 5);
const JOINT_GEO = new THREE.SphereGeometry(0.03, 6, 4);
const WHEEL_RIM_GEO = new THREE.TorusGeometry(0.112, 0.02, 7, 16);
const WHEEL_INNER_RIM_GEO = new THREE.TorusGeometry(0.076, 0.01, 5, 14);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.036, 0.036, 0.06, 8);
const WHEEL_SPOKE_GEO = new THREE.BoxGeometry(0.29, 0.018, 0.022);
const WHEEL_KNOB_GEO = new THREE.SphereGeometry(0.019, 6, 4);
const CRANK_PIN_GEO = new THREE.CylinderGeometry(0.016, 0.016, 0.065, 6);
const PLUNGER_GEO = new THREE.CylinderGeometry(1, 1, 1, 7);
const PLUNGER_CAP_GEO = new THREE.BoxGeometry(0.06, 0.024, 0.038);
const PUMP_BARREL_GEO = new THREE.CylinderGeometry(0.036, 0.046, 0.085, 8);

function createPennantGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.17, 0.032);
  shape.lineTo(0.055, 0.052);
  shape.lineTo(0.14, 0.082);
  shape.lineTo(0, 0.096);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false });
  geometry.translate(0, 0, -0.005);
  return geometry;
}

const PENNANT_GEO = createPennantGeometry();

function addPipe(
  parent: THREE.Object3D, material: THREE.Material,
  from: THREE.Vector3, to: THREE.Vector3, radius: number
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const mesh = new THREE.Mesh(PIPE_GEO, material);
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  mesh.scale.set(radius, length, radius);
  parent.add(mesh);
  return mesh;
}

interface Sapling {
  readonly node: THREE.Group;
  readonly offset: number;
  readonly amplitude: number;
  readonly tiltX: number;
  readonly tiltZ: number;
}

interface FrondOptions {
  readonly yaw: number;
  readonly pitch: number;
  readonly roll?: number;
  readonly length: number;
  readonly leafLength: number;
  readonly leafWidth: number;
  readonly droop: number;
  readonly bend?: number;
  readonly dark?: boolean;
}

interface FrondSpec extends FrondOptions {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface TubSpec {
  readonly x: number;
  readonly z: number;
  readonly bottomR: number;
  readonly topR: number;
  readonly height: number;
  readonly tiltX: number;
  readonly tiltZ: number;
  readonly paleFirst: boolean;
  readonly sproutHeight: number;
  readonly seed: number;
  readonly amplitude: number;
}

const TUBS: readonly TubSpec[] = [
  { x: 0.43, z: 0.46, bottomR: 0.12, topR: 0.155, height: 0.185, tiltX: 0.025, tiltZ: -0.045, paleFirst: true, sproutHeight: 0.25, seed: 1.3, amplitude: 0.075 },
  { x: 0.74, z: 0.17, bottomR: 0.102, topR: 0.136, height: 0.17, tiltX: -0.035, tiltZ: 0.055, paleFirst: false, sproutHeight: 0.22, seed: 2.8, amplitude: 0.06 },
  { x: -0.79, z: 0.74, bottomR: 0.096, topR: 0.13, height: 0.16, tiltX: 0.04, tiltZ: 0.065, paleFirst: true, sproutHeight: 0.2, seed: 4.1, amplitude: 0.055 }
];

function v3(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

function addPlank(
  parent: THREE.Object3D, material: THREE.Material,
  x: number, y: number, z: number, sx: number, sy: number, sz: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, UNIT_BOX_GEO, material, x, y, z, rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

/** A tapered, folded palm leaflet extending along local +Z; both faces are closed. */
function createLeafletGeometry(): THREE.BufferGeometry {
  const stations: readonly (readonly [number, number])[] = [
    [0.04, 0.08], [0.2, 0.64], [0.43, 1], [0.67, 0.86], [0.87, 0.48], [0.99, 0.05]
  ];
  const positions: number[] = [];
  const indices: number[] = [];
  const topL: number[] = [];
  const topM: number[] = [];
  const topR: number[] = [];
  const botL: number[] = [];
  const botM: number[] = [];
  const botR: number[] = [];
  const vertex = (x: number, y: number, z: number): number => {
    const index = positions.length / 3;
    positions.push(x, y, z);
    return index;
  };
  for (const [z, w] of stations) {
    topL.push(vertex(-w, 0, z));
    topM.push(vertex(0, 0.28 * w, z));
    topR.push(vertex(w, 0, z));
    botL.push(vertex(-w, -0.06 * w, z));
    botM.push(vertex(0, -0.06 * w, z));
    botR.push(vertex(w, -0.06 * w, z));
  }
  for (let i = 0; i < stations.length - 1; i++) {
    indices.push(
      topL[i], topM[i + 1], topM[i], topL[i], topL[i + 1], topM[i + 1],
      topM[i], topM[i + 1], topR[i], topM[i + 1], topR[i + 1], topR[i],
      botL[i], botM[i], botM[i + 1], botL[i], botM[i + 1], botL[i + 1],
      botM[i], botR[i], botM[i + 1], botM[i + 1], botR[i], botR[i + 1]
    );
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const LEAFLET_GEO = createLeafletGeometry();

function beamMatrix(from: THREE.Vector3, to: THREE.Vector3, thickness: number): THREE.Matrix4 {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());
  const center = from.clone().add(to).multiplyScalar(0.5);
  return new THREE.Matrix4().compose(center, quaternion, new THREE.Vector3(thickness, length, thickness));
}

function frondPoint(spec: FrondSpec, t: number): THREE.Vector3 {
  return new THREE.Vector3((spec.bend ?? 0) * t * t, -spec.droop * t * t, spec.length * t);
}

/** Adds one gua (palm frond) as instances: a curved rib with paired drooping leaflets. */
function addPalmFrond(
  spec: FrondSpec,
  light: THREE.Matrix4[],
  dark: THREE.Matrix4[],
  ribs: THREE.Matrix4[]
): void {
  const basePosition = new THREE.Vector3(spec.x, spec.y, spec.z);
  const baseRotation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(spec.pitch, spec.yaw, spec.roll ?? 0, "YXZ")
  );
  const frondMatrix = new THREE.Matrix4().compose(basePosition, baseRotation, ONE);

  for (let s = 0; s < 8; s++) {
    const t = 0.14 + (s / 7) * 0.74;
    const point = frondPoint(spec, t);
    const envelope = 0.8 + 0.24 * Math.sin(Math.PI * t);
    for (const side of [-1, 1]) {
      const length = spec.leafLength * envelope * (side > 0 ? 1 : 0.93) * (0.94 + 0.06 * ((s + (side > 0 ? 1 : 0)) % 2));
      const halfWidth = spec.leafWidth * (0.88 + 0.14 * Math.sin(Math.PI * t));
      const sweep = 1.16 - 0.46 * t + (side > 0 ? 0.06 : -0.04);
      const localRotation = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.36 + 0.56 * t, side * sweep, -side * 0.12, "YXZ")
      );
      const localMatrix = new THREE.Matrix4().compose(
        point, localRotation, new THREE.Vector3(halfWidth, halfWidth, length)
      );
      const useDark = (s + (side > 0 ? 1 : 0) + (spec.dark ? 1 : 0)) % 2 === 0;
      (useDark ? dark : light).push(frondMatrix.clone().multiply(localMatrix));
    }
  }

  // A small pair of terminal leaflets closes the tip of the frond.
  const tip = frondPoint(spec, 1);
  for (const side of [-1, 1]) {
    const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.0, side * 0.24, side * 0.08, "YXZ"));
    const matrix = new THREE.Matrix4().compose(
      tip.clone(), quaternion, new THREE.Vector3(spec.leafWidth * 0.9, spec.leafWidth * 0.9, spec.leafLength * 0.76)
    );
    (spec.dark ? dark : light).push(frondMatrix.clone().multiply(matrix));
  }

  const ribThickness = Math.max(0.02, spec.leafWidth * 0.42);
  for (let segment = 0; segment < 4; segment++) {
    const from = frondPoint(spec, segment / 4).applyMatrix4(frondMatrix);
    const to = frondPoint(spec, (segment + 1) / 4).applyMatrix4(frondMatrix);
    ribs.push(beamMatrix(from, to, ribThickness));
  }
}

function addInstanced(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry,
  material: THREE.Material, matrices: readonly THREE.Matrix4[]
): void {
  if (matrices.length === 0) return;
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
}

/** A banded wooden tub with iron hoops and a dark soil top, resting on local y = 0. */
function createTub(spec: TubSpec): THREE.Group {
  const group = new THREE.Group();
  const { bottomR, topR, height } = spec;
  part(group, new THREE.CylinderGeometry(topR * 0.82, bottomR * 0.82, height * 0.94, 10), WOOD_DARK, 0, height * 0.47, 0);

  const staveCount = 10;
  const midR = (bottomR + topR) * 0.5 + 0.004;
  const staveWidth = (2 * Math.PI * midR / staveCount) * 0.94;
  for (let i = 0; i < staveCount; i++) {
    const angle = (i / staveCount) * Math.PI * 2 + 0.1;
    const pale = spec.paleFirst ? i % 2 === 0 : i % 2 === 1;
    addPlank(
      group, pale ? WOOD_PALE : WOOD,
      Math.sin(angle) * midR, height * 0.5, Math.cos(angle) * midR,
      staveWidth, height, 0.024, 0, angle, 0
    );
  }
  for (const fraction of [0.28, 0.72]) {
    const radius = bottomR + (topR - bottomR) * fraction + 0.015;
    part(
      group, new THREE.TorusGeometry(radius, 0.012, 6, 14), IRON,
      0, height * fraction, 0, Math.PI / 2
    );
  }
  part(group, new THREE.CylinderGeometry(topR * 0.84, topR * 0.86, 0.03, 12), BARK, 0, height - 0.02, 0);
  return group;
}

/** A young seedling: thin woody stems and a small tuft of bright, low leaves. */
function createSapling(height: number, seed: number): THREE.Group {
  const group = new THREE.Group();
  const leanX = 0.03 * Math.sin(seed * 2.1);
  const leanZ = 0.02 * Math.cos(seed * 1.7);
  const knee = v3(leanX * 0.5, height * 0.56, leanZ * 0.6);
  const top = v3(leanX, height, leanZ);
  addBeam(group, v3(0, 0, 0), knee, 0.024, BARK);
  addBeam(group, knee, top, 0.018, BARK);
  const twigTip = v3(leanX - 0.055 * Math.cos(seed), height * 0.72, leanZ + 0.05 * Math.sin(seed));
  addBeam(group, v3(leanX * 0.55, height * 0.55, leanZ * 0.6), twigTip, 0.014, BARK);

  const addLeaf = (
    x: number, y: number, z: number, material: THREE.Material,
    yaw: number, lift: number, length: number, halfWidth: number
  ): void => {
    const leaf = new THREE.Mesh(LEAFLET_GEO, material);
    leaf.position.set(x, y, z);
    leaf.rotation.order = "YXZ";
    leaf.rotation.set(-lift, yaw, 0);
    leaf.scale.set(halfWidth, halfWidth, length);
    group.add(leaf);
  };

  addLeaf(top.x, top.y, top.z, SUGAR_LIGHT, -0.55, 0.55, 0.125, 0.042);
  addLeaf(top.x, top.y - 0.006, top.z, PALM_LEAF, 2.05, 0.5, 0.13, 0.04);
  addLeaf(top.x, top.y, top.z, SUGAR_LIGHT, 0.85, 0.95, 0.085, 0.032);
  addLeaf(knee.x, knee.y + 0.025, knee.z, SUGAR_LIGHT, 2.9, 0.22, 0.115, 0.038);
  addLeaf(knee.x, knee.y, knee.z, PALM_LEAF, -2.25, 0.3, 0.11, 0.038);
  addLeaf(twigTip.x, twigTip.y, twigTip.z, SUGAR_LIGHT, 0.4 + seed, 0.45, 0.105, 0.036);
  return group;
}

/**
 * Forester hut: a crooked timber nursery under a layered palm-thatch roof, with
 * banded seedling tubs, a small copper watering can by the porch and a pirate
 * pump-and-yardarm irrigation rig that waters the saplings while the forester
 * is working. The spindly saplings appear and sway only while working.
 */
class ForesterHutModel implements BuildingModel {
  public readonly root = new THREE.Group();
  private readonly can = new THREE.Group();
  private readonly doorLeaf = new THREE.Group();
  private readonly pumpWheel = new THREE.Group();
  private readonly pumpPlunger = new THREE.Mesh(PLUNGER_GEO, IRON);
  private readonly plungerCap = new THREE.Mesh(PLUNGER_CAP_GEO, COPPER_DARK);
  private readonly pumpRod = new THREE.Mesh(UNIT_BOX_GEO, IRON);
  private readonly drops: THREE.Mesh[] = [];
  private readonly dropSources: THREE.Vector3[] = [];
  private readonly dropTargets: THREE.Vector3[] = [];
  private readonly rodFrom = new THREE.Vector3();
  private readonly rodTo = new THREE.Vector3();
  private readonly rodDirection = new THREE.Vector3();
  private readonly saplings: Sapling[] = [];
  private phase = 0;
  private mechanismPhase = 0;
  private doorOpen = 0;
  private doorOpenTarget = 0;
  private lastTime: number | null = null;

  public constructor() {
    addCrookedDeck(this.root, 7, WOOD, WOOD_PALE, 1.9, 1.9);
    this.addHut();
    this.addPalmRoof();
    this.addPorch();
    this.addNursery();
    this.addWateringCan();
    this.addPirateIrrigator();

    enableShadows(this.root);
    for (const sapling of this.saplings) disableShadows(sapling.node);
    disableShadows(this.doorLeaf);
    disableShadows(this.pumpWheel);
    disableShadows(this.pumpPlunger);
    disableShadows(this.plungerCap);
    disableShadows(this.pumpRod);
    for (const drop of this.drops) disableShadows(drop);
    this.updateMechanismPose();
  }

  private addHut(): void {
    // Front wall: horizontal clapboards, skewed door frame, lit window.
    const front = new THREE.Group();
    front.position.set(HUT_X, DECK_TOP, 0.09);
    front.rotation.set(0.045, 0.015, -0.025);
    this.root.add(front);
    addPlank(front, WOOD, 0.01, 0.1, 0, 1.06, 0.19, 0.075, 0, 0, 0.02);
    addPlank(front, WOOD_PALE, -0.015, 0.285, 0.008, 1.02, 0.19, 0.072, 0, 0, -0.03);
    addPlank(front, WOOD, 0.012, 0.47, -0.004, 1.08, 0.19, 0.078, 0, 0, 0.012);
    addPlank(front, WOOD_PALE, -0.01, 0.655, 0.004, 1.04, 0.19, 0.075, 0, 0, -0.022);
    addPlank(front, WOOD, 0.365, 0.18, 0.052, 0.25, 0.1, 0.032, 0, 0, 0.1);

    addPlank(front, TUNNEL_DARK, -0.22, 0.43, 0.05, 0.35, 0.56, 0.045, 0, 0, -0.035);
    addPlank(front, WOOD_PALE, -0.405, 0.43, 0.068, 0.065, 0.6, 0.1, 0, 0, 0.045);
    addPlank(front, WOOD_DARK, -0.035, 0.43, 0.066, 0.065, 0.6, 0.1, 0, 0, -0.035);
    addPlank(front, WOOD_DARK, -0.22, 0.745, 0.07, 0.445, 0.075, 0.1, 0, 0, 0.065);

    // A full-width plank door hinged on the left jamb; the worker renderer swings it open.
    this.doorLeaf.position.set(-0.395, 0.43, 0.09);
    this.doorLeaf.rotation.set(0, 0, 0.018);
    front.add(this.doorLeaf);
    addPlank(this.doorLeaf, WOOD, 0.175, 0, 0, 0.35, 0.54, 0.04);
    addPlank(this.doorLeaf, WOOD_DARK, 0.175, 0.17, 0.025, 0.33, 0.055, 0.018, 0, 0, 0.015);
    addPlank(this.doorLeaf, WOOD_DARK, 0.175, -0.17, 0.025, 0.33, 0.055, 0.018, 0, 0, -0.01);
    addPlank(this.doorLeaf, IRON, 0.025, 0.185, 0.025, 0.035, 0.055, 0.022);
    addPlank(this.doorLeaf, IRON, 0.025, -0.185, 0.025, 0.035, 0.055, 0.022);
    addPlank(this.doorLeaf, IRON, 0.305, 0, 0.025, 0.035, 0.05, 0.022);

    addPlank(front, WINDOW_LIT, 0.255, 0.495, 0.052, 0.22, 0.21, 0.035, 0, 0, 0.04);
    addPlank(front, WOOD_DARK, 0.257, 0.61, 0.074, 0.29, 0.05, 0.065, 0, 0, 0.06);
    addPlank(front, WOOD_DARK, 0.252, 0.382, 0.078, 0.285, 0.05, 0.065, 0, 0, -0.028);
    addPlank(front, WOOD_DARK, 0.142, 0.495, 0.072, 0.05, 0.25, 0.065, 0, 0, 0.07);
    addPlank(front, WOOD_DARK, 0.368, 0.49, 0.07, 0.05, 0.25, 0.065, 0, 0, -0.04);
    addPlank(front, WOOD_DARK, 0.257, 0.495, 0.082, 0.024, 0.21, 0.045, 0, 0, 0.05);
    addPlank(front, WOOD_DARK, 0.257, 0.495, 0.083, 0.22, 0.024, 0.045, 0, 0, 0.05);
    addPlank(front, WOOD_PALE, 0.255, 0.348, 0.088, 0.315, 0.055, 0.11, 0, 0, -0.03);

    const back = new THREE.Group();
    back.position.set(HUT_X, DECK_TOP, -0.65);
    back.rotation.set(-0.055, -0.015, 0.03);
    this.root.add(back);
    addPlank(back, WOOD_PALE, -0.01, 0.1, 0, 1.05, 0.19, 0.075, 0, 0, -0.02);
    addPlank(back, WOOD, 0.012, 0.285, 0.006, 1.08, 0.19, 0.075, 0, 0, 0.025);
    addPlank(back, WOOD_PALE, -0.012, 0.47, -0.004, 1.04, 0.19, 0.075, 0, 0, -0.015);
    addPlank(back, WOOD, 0.008, 0.655, 0.003, 1.07, 0.19, 0.075, 0, 0, 0.028);
    addPlank(back, WOOD_DARK, -0.25, 0.55, 0.05, 0.28, 0.12, 0.035, 0, 0, -0.11);

    const left = new THREE.Group();
    left.position.set(-0.76, DECK_TOP, HUT_Z);
    left.rotation.set(-0.012, 0, 0.065);
    this.root.add(left);
    addPlank(left, WOOD, 0, 0.1, 0.01, 0.075, 0.19, 0.76, 0.02);
    addPlank(left, WOOD_PALE, 0.006, 0.285, -0.012, 0.072, 0.19, 0.73, -0.025);
    addPlank(left, WOOD_DARK, -0.004, 0.47, 0.008, 0.078, 0.19, 0.77, 0.015);
    addPlank(left, WOOD_PALE, 0.004, 0.655, -0.006, 0.075, 0.19, 0.74, -0.02);
    addPlank(left, WOOD_PALE, -0.05, 0.32, 0.16, 0.035, 0.22, 0.18, 0, 0, 0.1);

    const right = new THREE.Group();
    right.position.set(0.31, DECK_TOP, HUT_Z);
    right.rotation.set(0.018, 0, -0.05);
    this.root.add(right);
    addPlank(right, WOOD_PALE, 0, 0.1, 0.012, 0.075, 0.19, 0.75, -0.02);
    addPlank(right, WOOD, -0.006, 0.285, -0.01, 0.075, 0.19, 0.74, 0.025);
    addPlank(right, WOOD_PALE, 0.004, 0.47, 0.008, 0.078, 0.19, 0.77, -0.015);
    addPlank(right, WOOD, -0.004, 0.655, -0.008, 0.075, 0.19, 0.75, 0.02);
    addPlank(right, WOOD_DARK, 0.05, 0.35, -0.15, 0.035, 0.2, 0.16, 0, 0, -0.1);

    // Corner posts lean away from the hut, matching the splayed walls.
    addBeam(this.root, v3(-0.78, 0.11, 0.095), v3(-0.86, 0.865, 0.145), 0.07, WOOD_DARK);
    addBeam(this.root, v3(0.3, 0.11, 0.1), v3(0.37, 0.86, 0.15), 0.07, WOOD_PALE);
    addBeam(this.root, v3(-0.77, 0.11, -0.65), v3(-0.84, 0.875, -0.705), 0.07, WOOD_PALE);
    addBeam(this.root, v3(0.3, 0.11, -0.64), v3(0.38, 0.855, -0.695), 0.07, WOOD_DARK);
  }

  private addPalmRoof(): void {
    const roof = new THREE.Group();
    roof.position.set(HUT_X, 0.87, HUT_Z);
    roof.rotation.set(-0.035, 0.035, 0.055);
    this.root.add(roof);

    const beam = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, thickness = 0.06, material: THREE.Material = WOOD_DARK): void => {
      addBeam(roof, v3(ax, ay, az), v3(bx, by, bz), thickness, material);
    };
    // Crooked rafters and eave laths are glimpsed between the overlapping fronds.
    beam(-0.63, 0.275, -0.01, -0.05, 0.228, 0.01, 0.055);
    beam(-0.05, 0.228, 0.01, 0.62, 0.182, 0.04, 0.055);
    beam(-0.6, 0.262, -0.01, -0.66, -0.03, 0.49, 0.05);
    beam(-0.05, 0.228, 0.01, -0.07, -0.045, 0.47, 0.05);
    beam(0.58, 0.185, 0.04, 0.62, -0.08, 0.44, 0.05);
    beam(-0.6, 0.262, -0.02, -0.64, -0.035, -0.49, 0.05);
    beam(-0.05, 0.228, 0, -0.04, -0.045, -0.5, 0.05);
    beam(0.58, 0.185, 0.03, 0.6, -0.075, -0.45, 0.05);
    beam(-0.66, -0.03, 0.49, 0.62, -0.08, 0.44, 0.038, WOOD);
    beam(-0.64, -0.035, -0.49, 0.6, -0.075, -0.45, 0.038, WOOD);
    beam(-0.615, 0.1, -0.35, -0.615, 0.1, 0.35, 0.04);
    beam(0.615, 0.05, -0.32, 0.615, 0.05, 0.34, 0.04);

    const ridgeY = (x: number): number => 0.26 - 0.09 * x;
    const specs: FrondSpec[] = [];
    const addFrond = (x: number, z: number, lift: number, options: FrondOptions): void => {
      specs.push({ x, y: ridgeY(x) + lift, z, ...options });
    };

    // Front slope: a broad under-layer, a raised overlapping layer, then short drape fronds at the edges.
    // The front eave stays clear of the lit window while the outer corners still hang low.
    addFrond(-0.62, -0.02, 0.02, { yaw: -0.2, pitch: 0.29, roll: 0.06, length: 0.63, leafLength: 0.2, leafWidth: 0.064, droop: 0.13, bend: -0.05 });
    addFrond(-0.38, -0.01, 0.024, { yaw: -0.12, pitch: 0.31, roll: -0.08, length: 0.65, leafLength: 0.21, leafWidth: 0.066, droop: 0.11, bend: 0.06, dark: true });
    addFrond(-0.14, -0.01, 0.022, { yaw: -0.04, pitch: 0.28, roll: 0.05, length: 0.64, leafLength: 0.2, leafWidth: 0.064, droop: 0.14, bend: -0.04 });
    addFrond(0.1, -0.01, 0.024, { yaw: 0.05, pitch: 0.3, roll: -0.05, length: 0.62, leafLength: 0.19, leafWidth: 0.063, droop: 0.12, bend: 0.07, dark: true });
    addFrond(0.32, -0.01, 0.022, { yaw: 0.12, pitch: 0.32, roll: 0.07, length: 0.63, leafLength: 0.2, leafWidth: 0.064, droop: 0.11, bend: -0.06 });
    addFrond(0.54, -0.01, 0.018, { yaw: 0.21, pitch: 0.31, roll: -0.07, length: 0.6, leafLength: 0.19, leafWidth: 0.061, droop: 0.13, bend: 0.05, dark: true });
    addFrond(-0.52, 0, 0.072, { yaw: -0.26, pitch: 0.35, roll: -0.05, length: 0.56, leafLength: 0.19, leafWidth: 0.058, droop: 0.16, bend: 0.08, dark: true });
    addFrond(-0.2, 0.01, 0.078, { yaw: -0.09, pitch: 0.39, roll: 0.06, length: 0.55, leafLength: 0.18, leafWidth: 0.057, droop: 0.17, bend: -0.07 });
    addFrond(0.12, 0, 0.076, { yaw: 0.11, pitch: 0.36, roll: -0.06, length: 0.56, leafLength: 0.18, leafWidth: 0.058, droop: 0.15, bend: 0.1, dark: true });
    addFrond(0.47, 0.01, 0.07, { yaw: 0.27, pitch: 0.39, roll: 0.08, length: 0.53, leafLength: 0.17, leafWidth: 0.055, droop: 0.17, bend: -0.08 });
    addFrond(-0.6, 0.24, -0.07, { yaw: -0.18, pitch: 0.58, roll: 0.06, length: 0.34, leafLength: 0.16, leafWidth: 0.052, droop: 0.2, bend: -0.07 });
    addFrond(-0.3, 0.25, -0.08, { yaw: -0.02, pitch: 0.6, roll: -0.07, length: 0.28, leafLength: 0.14, leafWidth: 0.05, droop: 0.17, bend: 0.07, dark: true });
    addFrond(0.62, 0.24, -0.08, { yaw: 0.14, pitch: 0.62, roll: 0.06, length: 0.34, leafLength: 0.16, leafWidth: 0.052, droop: 0.21, bend: 0.08 });

    // Back slope keeps the roof full from every camera angle.
    addFrond(-0.58, 0.02, 0.025, { yaw: Math.PI + 0.16, pitch: 0.4, roll: -0.05, length: 0.66, leafLength: 0.23, leafWidth: 0.062, droop: 0.2, bend: 0.06, dark: true });
    addFrond(-0.22, 0.02, 0.028, { yaw: Math.PI + 0.06, pitch: 0.38, roll: 0.06, length: 0.68, leafLength: 0.24, leafWidth: 0.064, droop: 0.21, bend: -0.07 });
    addFrond(0.12, 0.02, 0.026, { yaw: Math.PI - 0.03, pitch: 0.41, roll: -0.06, length: 0.67, leafLength: 0.23, leafWidth: 0.062, droop: 0.19, bend: 0.08, dark: true });
    addFrond(0.48, 0.02, 0.024, { yaw: Math.PI - 0.13, pitch: 0.4, roll: 0.05, length: 0.63, leafLength: 0.22, leafWidth: 0.06, droop: 0.21, bend: -0.05 });
    addFrond(-0.45, 0.01, 0.062, { yaw: Math.PI + 0.12, pitch: 0.49, roll: 0.06, length: 0.58, leafLength: 0.21, leafWidth: 0.056, droop: 0.25, bend: -0.08 });
    addFrond(0, 0.01, 0.065, { yaw: Math.PI, pitch: 0.5, roll: -0.06, length: 0.57, leafLength: 0.21, leafWidth: 0.055, droop: 0.26, bend: 0.07, dark: true });
    addFrond(0.4, 0.01, 0.06, { yaw: Math.PI - 0.1, pitch: 0.47, roll: 0.05, length: 0.55, leafLength: 0.2, leafWidth: 0.055, droop: 0.24, bend: -0.06 });
    addFrond(-0.55, -0.25, -0.08, { yaw: Math.PI + 0.1, pitch: 0.66, roll: -0.05, length: 0.38, leafLength: 0.18, leafWidth: 0.052, droop: 0.25, bend: 0.06 });
    addFrond(0.5, -0.24, -0.09, { yaw: Math.PI - 0.1, pitch: 0.7, roll: 0.06, length: 0.4, leafLength: 0.19, leafWidth: 0.054, droop: 0.26, bend: -0.07, dark: true });

    // Short fronds sweep around the gable ends and break up the ridge silhouette.
    addFrond(-0.61, -0.02, 0.02, { yaw: -Math.PI / 2 - 0.05, pitch: 0.42, roll: 0.08, length: 0.24, leafLength: 0.17, leafWidth: 0.052, droop: 0.15, bend: 0.05, dark: true });
    addFrond(-0.6, -0.24, -0.05, { yaw: -Math.PI / 2 + 0.2, pitch: 0.52, roll: -0.04, length: 0.22, leafLength: 0.16, leafWidth: 0.05, droop: 0.17, bend: -0.04 });
    addFrond(0.6, 0.02, 0.025, { yaw: Math.PI / 2 + 0.05, pitch: 0.36, roll: -0.06, length: 0.36, leafLength: 0.2, leafWidth: 0.058, droop: 0.2, bend: -0.07 });
    addFrond(0.61, -0.18, -0.04, { yaw: Math.PI / 2 - 0.25, pitch: 0.5, roll: 0.05, length: 0.32, leafLength: 0.19, leafWidth: 0.056, droop: 0.22, bend: 0.06, dark: true });

    const light: THREE.Matrix4[] = [];
    const dark: THREE.Matrix4[] = [];
    const ribs: THREE.Matrix4[] = [];
    for (const spec of specs) addPalmFrond(spec, light, dark, ribs);
    addInstanced(roof, LEAFLET_GEO, PALM_LEAF, light);
    addInstanced(roof, LEAFLET_GEO, PALM_LEAF_DARK, dark);
    addInstanced(roof, UNIT_BOX_GEO, PALM_LEAF_DARK, ribs);
  }

  private addPorch(): void {
    addPlank(this.root, WOOD_PALE, -0.43, 0.125, 0.315, 0.52, 0.055, 0.2, 0.02, 0.025, 0.03);
    addPlank(this.root, WOOD, -0.455, 0.092, 0.515, 0.42, 0.055, 0.19, -0.025, 0.02, -0.045);
    addBeam(this.root, v3(-0.7, 0.105, 0.3), v3(-0.725, 0.54, 0.34), 0.05, WOOD_DARK);
    addBeam(this.root, v3(-0.705, 0.105, 0.49), v3(-0.72, 0.5, 0.52), 0.05, WOOD_PALE);
    addBeam(this.root, v3(-0.725, 0.54, 0.34), v3(-0.72, 0.5, 0.52), 0.045, WOOD_DARK);
  }

  private addNursery(): void {
    for (const spec of TUBS) {
      const tub = createTub(spec);
      tub.position.set(spec.x, DECK_TOP + 0.003, spec.z);
      tub.rotation.set(spec.tiltX, spec.seed * 0.37, spec.tiltZ);
      this.root.add(tub);

      const sapling = createSapling(spec.sproutHeight, spec.seed);
      sapling.position.set(spec.x, DECK_TOP + spec.height - 0.018, spec.z);
      sapling.rotation.set(spec.tiltX, 0, spec.tiltZ);
      sapling.visible = false;
      this.root.add(sapling);
      this.saplings.push({
        node: sapling,
        offset: spec.seed * 1.7,
        amplitude: spec.amplitude,
        tiltX: spec.tiltX,
        tiltZ: spec.tiltZ
      });
    }
  }

  private addWateringCan(): void {
    this.can.position.set(0.02, DECK_TOP + 0.004, 0.4);
    this.can.rotation.set(0, CAN_YAW, 0);
    this.can.scale.setScalar(CAN_SCALE);
    this.root.add(this.can);

    part(this.can, CAN_BODY_GEO, COPPER, 0, 0.12, 0);
    part(this.can, CAN_OPENING_GEO, COPPER_DARK, 0, 0.244, 0);
    part(this.can, CAN_RIM_GEO, IRON, 0, 0.236, 0, Math.PI / 2);
    part(this.can, CAN_BASE_BAND_GEO, COPPER_DARK, 0, 0.028, 0, Math.PI / 2);
    part(this.can, CAN_HANDLE_GEO, COPPER_DARK, -0.045, 0.135, 0, 0, 0, Math.PI / 2);
    part(this.can, CAN_GRIP_GEO, IRON, -0.157, 0.135, 0);
    part(this.can, CAN_COLLAR_GEO, COPPER_DARK, 0.111, 0.1235, 0, 0, 0, -1.0);
    part(this.can, CAN_SPOUT_GEO, COPPER, 0.233, 0.202, 0, 0, 0, -1.0);
    part(this.can, CAN_ROSE_GEO, IRON, 0.399, 0.309, 0, 0, 0, -1.0);
    part(this.can, CAN_ROSE_CAP_GEO, COPPER_DARK, 0.427, 0.326, 0, 0, 0, -1.0);
  }

  private addPirateIrrigator(): void {
    // Crooked yardarm mast planted at the right edge of the deck.
    addBeam(this.root, v3(0.885, DECK_TOP, 0.47), v3(0.895, 0.8, 0.43), 0.058, WOOD_DARK);
    addBeam(this.root, v3(0.9, DECK_TOP, 0.61), v3(0.893, 0.53, 0.455), 0.048, WOOD_PALE);
    addPlank(this.root, WOOD, 0.885, DECK_TOP + 0.021, 0.5, 0.19, 0.04, 0.22, 0, 0.06, 0.025);
    part(this.root, PENNANT_GEO, SCARLET, 0.895, 0.815, 0.43, 0, 0.35, 0.08);

    // Rum-barrel cistern feeding the copper plumbing.
    const barrel = makeBarrel(false, WOOD);
    barrel.scale.setScalar(BARREL_SCALE);
    barrel.position.set(BARREL_X, DECK_TOP, BARREL_Z);
    barrel.rotation.y = -0.3;
    this.root.add(barrel);
    part(this.root, PUMP_BARREL_GEO, COPPER, PUMP_X, 0.35, PUMP_Z);
    part(this.root, new THREE.TorusGeometry(0.039, 0.009, 5, 10), COPPER_DARK, PUMP_X, 0.39, PUMP_Z, Math.PI / 2);

    // Ship's-wheel crank, axle and the rod/slider rig that drives the pump.
    addPipe(this.root, COPPER_DARK, v3(0.895, WHEEL_Y, 0.445), v3(WHEEL_X, WHEEL_Y, WHEEL_Z - 0.01), 0.024);
    this.pumpWheel.position.set(WHEEL_X, WHEEL_Y, WHEEL_Z);
    this.root.add(this.pumpWheel);
    part(this.pumpWheel, WHEEL_RIM_GEO, WOOD_DARK, 0, 0, 0);
    part(this.pumpWheel, WHEEL_INNER_RIM_GEO, COPPER_DARK, 0, 0, 0);
    part(this.pumpWheel, WHEEL_HUB_GEO, COPPER, 0, 0, 0, Math.PI / 2);
    part(this.pumpWheel, new THREE.SphereGeometry(0.026, 7, 5), COPPER_DARK, 0, 0, 0.035);
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      part(this.pumpWheel, WHEEL_SPOKE_GEO, WOOD_PALE, 0, 0, 0, 0, 0, angle);
      part(
        this.pumpWheel, WHEEL_KNOB_GEO, COPPER_DARK,
        Math.cos(angle) * 0.148, Math.sin(angle) * 0.148, 0
      );
    }
    part(this.pumpWheel, CRANK_PIN_GEO, COPPER_DARK, CRANK_RADIUS, 0, 0.0325, Math.PI / 2);
    this.root.add(this.pumpPlunger, this.plungerCap, this.pumpRod);

    // Copper riser behind the wheel, then the leaking copper main along the yardarm.
    const pipeStart = v3(BOOM_START.x, BOOM_START.y - PIPE_DROP, BOOM_START.z);
    const pipeEnd = v3(BOOM_END.x, BOOM_END.y - PIPE_DROP, BOOM_END.z);
    addBeam(this.root, BOOM_START, BOOM_END, 0.046, WOOD_DARK);
    addPipe(this.root, COPPER, pipeStart, pipeEnd, 0.022);
    part(this.root, ELBOW_GEO, COPPER_DARK, pipeStart.x, pipeStart.y, pipeStart.z);
    const riserElbow = v3(0.865, 0.575, 0.455);
    addPipe(this.root, COPPER, v3(0.805, 0.385, 0.51), riserElbow, 0.024);
    addPipe(this.root, COPPER, riserElbow, pipeStart, 0.024);
    part(this.root, ELBOW_GEO, COPPER_DARK, 0.805, 0.385, 0.51);
    part(this.root, ELBOW_GEO, COPPER_DARK, riserElbow.x, riserElbow.y, riserElbow.z);

    const addDropper = (x: number, pipeY: number, z: number): THREE.Vector3 => {
      addPipe(this.root, COPPER, v3(x, pipeY, z), v3(x, pipeY - 0.06, z), 0.018);
      part(this.root, JOINT_GEO, COPPER_DARK, x, pipeY, z);
      part(this.root, ROSE_GEO, IRON, x, pipeY - 0.085, z);
      return v3(x, pipeY - 0.116, z);
    };

    // Two droppers over the front tubs plus a branch pipe over the back-right tub.
    const along = (t: number): THREE.Vector3 => pipeStart.clone().lerp(pipeEnd, t);
    const dropPointA = along(0.271);
    const sourceA = addDropper(dropPointA.x, dropPointA.y, dropPointA.z);
    const dropPointC = along(0.983);
    const sourceC = addDropper(dropPointC.x, dropPointC.y, dropPointC.z);
    const branchStart = along(0.07);
    part(this.root, ELBOW_GEO, COPPER_DARK, branchStart.x, branchStart.y, branchStart.z);
    const branchEnd = v3(0.742, 0.735, 0.19);
    addPipe(this.root, COPPER, branchStart, branchEnd, 0.02);
    const sourceB = addDropper(branchEnd.x, branchEnd.y, branchEnd.z);

    this.dropSources.push(sourceA, sourceB, sourceC);
    for (const spec of TUBS) {
      this.dropTargets.push(v3(spec.x, DECK_TOP + spec.height - 0.002, spec.z));
    }
    for (let rose = 0; rose < 3; rose++) {
      for (let lane = 0; lane < DROPS_PER_ROSE; lane++) {
        const drop = new THREE.Mesh(DROP_GEO, WATER);
        drop.visible = false;
        this.root.add(drop);
        this.drops.push(drop);
      }
    }
  }

  private updateMechanismPose(): void {
    const angle = this.mechanismPhase;
    this.pumpWheel.rotation.z = -angle;
    const pinX = WHEEL_X + Math.cos(angle) * CRANK_RADIUS;
    const pinY = WHEEL_Y - Math.sin(angle) * CRANK_RADIUS;
    const pinZ = WHEEL_Z + 0.065;
    const dx = PUMP_X - pinX;
    const dz = PUMP_Z - pinZ;
    const vertical = Math.sqrt(Math.max(
      0.0004, CONNECTING_ROD_LENGTH * CONNECTING_ROD_LENGTH - dx * dx - dz * dz
    ));
    const sliderY = pinY - vertical;
    this.rodFrom.set(pinX, pinY, pinZ);
    this.rodTo.set(PUMP_X, sliderY, PUMP_Z);
    this.rodDirection.copy(this.rodTo).sub(this.rodFrom);
    const rodLength = this.rodDirection.length();
    this.pumpRod.position.copy(this.rodFrom).addScaledVector(this.rodDirection, 0.5);
    this.pumpRod.quaternion.setFromUnitVectors(UP, this.rodDirection.multiplyScalar(1 / rodLength));
    this.pumpRod.scale.set(0.017, rodLength, 0.017);
    const plungerLength = Math.max(0.02, sliderY - PUMP_BASE_Y);
    this.pumpPlunger.position.set(PUMP_X, PUMP_BASE_Y + plungerLength * 0.5, PUMP_Z);
    this.pumpPlunger.scale.set(0.015, plungerLength, 0.015);
    this.plungerCap.position.set(PUMP_X, sliderY, PUMP_Z);
  }

  /** Worker renderer hook: swings the hinged door open or closed. */
  public setDoorOpen(open: boolean): void {
    this.doorOpenTarget = open ? 1 : 0;
  }

  private updateDoor(elapsed: number): void {
    const step = elapsed * 0.28;
    if (this.doorOpen < this.doorOpenTarget) {
      this.doorOpen = Math.min(this.doorOpenTarget, this.doorOpen + step);
    } else if (this.doorOpen > this.doorOpenTarget) {
      this.doorOpen = Math.max(this.doorOpenTarget, this.doorOpen - step);
    }
    const eased = this.doorOpen * this.doorOpen * (3 - 2 * this.doorOpen);
    this.doorLeaf.rotation.set(0, -1.42 * eased, 0.018);
  }

  public sync(_building: Building): void {
    // The forester hut has no stock buffer; its nursery is purely decorative.
  }

  public animate(timeTicks: number, working: boolean): void {
    if (this.lastTime === null) this.lastTime = timeTicks;
    const elapsed = Math.max(0, timeTicks - this.lastTime);
    this.lastTime = timeTicks;
    if (working) {
      this.phase += elapsed * 0.12;
      this.mechanismPhase += elapsed * 0.2;
    }
    this.updateDoor(elapsed);
    this.updateMechanismPose();

    for (let i = 0; i < this.drops.length; i++) {
      const drop = this.drops[i];
      drop.visible = working;
      if (!working) continue;
      const rose = Math.floor(i / DROPS_PER_ROSE);
      const lane = i % DROPS_PER_ROSE;
      const source = this.dropSources[rose];
      const target = this.dropTargets[rose];
      const t = (this.mechanismPhase * 0.75 + lane / DROPS_PER_ROSE + rose * 0.23) % 1;
      const spreadX = Math.sin(lane * 2.4 + rose * 1.7) * 0.036;
      const spreadZ = Math.cos(lane * 1.9 + rose * 0.8) * 0.036;
      const startX = source.x - spreadX * 0.3;
      const startZ = source.z - spreadZ * 0.3;
      drop.position.set(
        startX + (target.x + spreadX - startX) * t,
        source.y - (source.y - target.y) * t,
        startZ + (target.z + spreadZ - startZ) * t
      );
      const scale = 0.5 + Math.sin(t * Math.PI) * 0.55;
      drop.scale.set(0.8 * scale, 1.55 * scale, 0.8 * scale);
    }

    for (const sapling of this.saplings) {
      sapling.node.visible = working;
      if (!working) {
        sapling.node.rotation.set(sapling.tiltX, 0, sapling.tiltZ);
        continue;
      }
      sapling.node.rotation.set(
        sapling.tiltX + Math.cos(this.phase * 1.5 + sapling.offset) * sapling.amplitude * 0.55,
        Math.sin(this.phase * 0.8 + sapling.offset) * 0.12,
        sapling.tiltZ + Math.sin(this.phase * 1.9 + sapling.offset) * sapling.amplitude
      );
    }
  }
}

export function createForesterHutModel(): BuildingModel {
  return new ForesterHutModel();
}
