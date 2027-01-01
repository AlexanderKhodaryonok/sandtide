import * as THREE from "three";
import {
  IRON, WOOD, WOOD_DARK, WOOD_PALE, addBeam, part, standardMaterial
} from "./BuildingParts";

/** Fixed dimensions of the exposed mill drive on the tower's right flank. */
export const WINDMILL_MECHANISM = {
  gearX: 0.62,
  gearY: 1.43,
  gearZ: -0.35,
  gearRadius: 0.4,
  pinionX: 0.72,
  pinionY: 1.43,
  pinionZ: 0.2,
  pinionRadius: 0.15,
  shaftX: 0.64,
  shaftZ: 0.2,
  shaftBottom: 0.96,
  shaftTop: 1.355
} as const;

const GEAR_TEETH = 16;
const PINION_TEETH = 6;
const GEAR_RATIO = WINDMILL_MECHANISM.gearRadius / WINDMILL_MECHANISM.pinionRadius;
const PINION_PHASE = Math.PI / PINION_TEETH;

const TAU = Math.PI * 2;
const HUB_GEO = new THREE.CylinderGeometry(0.105, 0.105, 0.17, 10);
const RIM_GEO = new THREE.CylinderGeometry(0.345, 0.345, 0.095, 18, 1, true);
const HUB_CAP_GEO = new THREE.CylinderGeometry(0.07, 0.075, 0.035, 8);
const TEETH_GEO = new THREE.BoxGeometry(1, 1, 1);
const SPOKE_GEO = new THREE.BoxGeometry(1, 1, 1);
const BOLT_GEO = new THREE.SphereGeometry(0.022, 6, 4);
const PINION_HUB_GEO = new THREE.CylinderGeometry(0.062, 0.062, 0.1, 8);

const OCHRE_PAINT = standardMaterial(0xd9a441, 0.85, 0.03, false, true);
const RED_PAINT = standardMaterial(0xb94530, 0.87, 0.03, false, true);
const CREAM_PAINT = standardMaterial(0xeadbb8, 0.86, 0.02, false, true);
const IRON_DARK = standardMaterial(0x2b323d, 0.5, 0.5, false, true);
const IRON_LIGHT = standardMaterial(0x677386, 0.42, 0.55, false, true);
const BRASS = standardMaterial(0xd5a43c, 0.36, 0.58, false, true);
BRASS.emissive.setHex(0x8a5a12);
BRASS.emissiveIntensity = 0.25;
const RIM_WOOD = standardMaterial(0x8a5a2b, 0.85, 0.03, true, true);

const TOOTH_MATERIALS: readonly THREE.Material[] = [OCHRE_PAINT, CREAM_PAINT, RED_PAINT, CREAM_PAINT];

function box(
  parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material,
  x: number, y: number, z: number, width: number, height: number, depth: number,
  rx = 0, ry = 0, rz = 0
): THREE.Mesh {
  const mesh = part(parent, geometry, material, x, y, z, rx, ry, rz);
  mesh.scale.set(width, height, depth);
  return mesh;
}

/** Adds a cog tooth at a radius in the local YZ plane (axis X). */
function addRadialTooth(
  parent: THREE.Object3D, material: THREE.Material,
  angle: number, radius: number, width: number, radialLength: number, depth: number
): THREE.Mesh {
  return box(
    parent, TEETH_GEO, material,
    0, Math.cos(angle) * radius, Math.sin(angle) * radius,
    depth, radialLength, width, angle, 0, 0
  );
}

function buildGreatGear(): THREE.Group {
  const gear = new THREE.Group();

  // Broad painted timber rim, seen from both faces.
  part(gear, RIM_GEO, RIM_WOOD, 0.015, 0, 0, 0, 0, Math.PI / 2);
  for (const x of [-0.04, 0.07]) {
    part(gear, new THREE.TorusGeometry(0.35, 0.018, 5, 18), IRON_DARK, x, 0, 0, 0, Math.PI / 2, 0);
  }
  // Six chunky spokes with a bright painted spoke marking the rotation.
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * TAU + 0.26;
    const spoke = box(
      gear, SPOKE_GEO, i === 0 ? RED_PAINT : i % 2 === 0 ? WOOD : WOOD_PALE,
      0.02, Math.cos(angle) * 0.215, Math.sin(angle) * 0.215,
      0.075, 0.25, 0.062, angle, 0, 0
    );
    spoke.castShadow = true;
  }
  // Deep iron hub with a brass cap and bolts.
  part(gear, HUB_GEO, IRON_DARK, 0.03, 0, 0, 0, 0, Math.PI / 2);
  part(gear, HUB_CAP_GEO, BRASS, 0.125, 0, 0, 0, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    part(gear, BOLT_GEO, BRASS, 0.118, Math.cos(a) * 0.062, Math.sin(a) * 0.062);
  }
  // Chunky painted cogs: ochre and cream with a red one every fourth tooth.
  for (let i = 0; i < GEAR_TEETH; i++) {
    const angle = (i / GEAR_TEETH) * TAU;
    const tooth = addRadialTooth(
      gear, TOOTH_MATERIALS[i % TOOTH_MATERIALS.length],
      angle, WINDMILL_MECHANISM.gearRadius - 0.018, 0.072, 0.095, 0.092
    );
    tooth.castShadow = true;
  }
  // Iron counterweight pin on the outer face makes the spin readable at a glance.
  box(gear, TEETH_GEO, IRON_DARK, 0.088, 0.25, 0, 0.045, 0.062, 0.09);
  box(gear, TEETH_GEO, BRASS, 0.116, 0.25, 0, 0.03, 0.085, 0.115);
  return gear;
}

function buildPinion(): THREE.Group {
  const pinion = new THREE.Group();
  part(pinion, PINION_HUB_GEO, IRON_DARK, 0, 0, 0, 0, 0, Math.PI / 2);
  part(pinion, HUB_CAP_GEO, BRASS, 0.064, 0, 0, 0, 0, Math.PI / 2).scale.setScalar(0.72);
  part(pinion, BOLT_GEO, RED_PAINT, 0.053, 0.04, 0);
  for (let i = 0; i < PINION_TEETH; i++) {
    const angle = (i / PINION_TEETH) * TAU + PINION_PHASE;
    const tooth = addRadialTooth(
      pinion, i % 2 === 0 ? CREAM_PAINT : OCHRE_PAINT,
      angle, WINDMILL_MECHANISM.pinionRadius - 0.032, 0.075, 0.082, 0.088
    );
    tooth.castShadow = true;
  }
  return pinion;
}

function buildVerticalShaft(): THREE.Group {
  const shaft = new THREE.Group();
  const length = WINDMILL_MECHANISM.shaftTop - WINDMILL_MECHANISM.shaftBottom;
  const body = part(
    shaft, new THREE.CylinderGeometry(0.048, 0.054, length, 8, 1), WOOD_DARK, 0, length * 0.5, 0
  );
  body.castShadow = true;
  // Iron bands and two through-pegs make the rotation easy to read.
  for (const y of [0.055, 0.2, 0.345]) {
    part(shaft, new THREE.TorusGeometry(0.058, 0.014, 5, 10), IRON_LIGHT, 0, y, 0, Math.PI / 2, 0, 0);
  }
  const pegA = box(shaft, TEETH_GEO, WOOD_PALE, 0, 0.13, 0, 0.165, 0.036, 0.045);
  pegA.castShadow = true;
  box(shaft, TEETH_GEO, WOOD_PALE, 0, 0.28, 0, 0.045, 0.036, 0.165);
  box(shaft, TEETH_GEO, RED_PAINT, 0.047, 0.235, 0, 0.018, 0.11, 0.055);
  return shaft;
}

/**
 * The exposed mill drive on the tower's right flank: a large painted timber cog
 * wheel on the main axle meshes with a small pinion; a bevel block transfers the
 * spin to a vertical driveshaft that runs down into the hopper bevel bearing.
 * Every support bracket is static, so the rotating parts stay clear of the tower,
 * roof, sails, chute and hopper.
 */
export class WindmillMechanism {
  public readonly root = new THREE.Group();
  public readonly gear: THREE.Group;
  public readonly pinion: THREE.Group;
  public readonly shaft: THREE.Group;

  public constructor(hopperX: number, hopperZ: number, hopperTopY: number) {
    this.addStaticFrame(hopperX, hopperZ, hopperTopY);
    this.gear = buildGreatGear();
    this.gear.position.set(
      WINDMILL_MECHANISM.gearX, WINDMILL_MECHANISM.gearY, WINDMILL_MECHANISM.gearZ
    );
    this.root.add(this.gear);
    this.pinion = buildPinion();
    this.pinion.position.set(
      WINDMILL_MECHANISM.pinionX, WINDMILL_MECHANISM.pinionY, WINDMILL_MECHANISM.pinionZ
    );
    this.pinion.rotation.x = PINION_PHASE;
    this.root.add(this.pinion);
    this.shaft = buildVerticalShaft();
    this.shaft.position.set(
      WINDMILL_MECHANISM.shaftX, WINDMILL_MECHANISM.shaftBottom, WINDMILL_MECHANISM.shaftZ
    );
    this.root.add(this.shaft);
  }

  private addStaticFrame(hopperX: number, hopperZ: number, hopperTopY: number): void {
    const M = WINDMILL_MECHANISM;
    // Great gear axle, bolted to the tower stone through a timber corbel.
    addBeam(
      this.root, new THREE.Vector3(0.32, M.gearY, M.gearZ),
      new THREE.Vector3(0.52, M.gearY, M.gearZ), 0.105, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.34, 1.12, M.gearZ),
      new THREE.Vector3(0.5, 1.39, M.gearZ), 0.07, WOOD
    );
    addBeam(
      this.root, new THREE.Vector3(0.34, 1.74, M.gearZ),
      new THREE.Vector3(0.5, 1.47, M.gearZ), 0.065, WOOD_PALE
    );
    const axle = part(
      this.root, new THREE.CylinderGeometry(0.048, 0.048, 0.62, 8), IRON_DARK,
      0.62, M.gearY, M.gearZ, 0, 0, Math.PI / 2
    );
    axle.castShadow = true;
    part(this.root, new THREE.TorusGeometry(0.075, 0.022, 5, 10), IRON,
      0.515, M.gearY, M.gearZ, 0, Math.PI / 2, 0);
    part(this.root, new THREE.CylinderGeometry(0.065, 0.065, 0.03, 8), IRON_LIGHT,
      0.91, M.gearY, M.gearZ, 0, 0, Math.PI / 2);

    // Pinion bracket, axle and bearing.
    addBeam(
      this.root, new THREE.Vector3(0.28, M.pinionY, M.pinionZ),
      new THREE.Vector3(0.66, M.pinionY, M.pinionZ), 0.085, WOOD_DARK
    );
    addBeam(
      this.root, new THREE.Vector3(0.3, 1.13, M.pinionZ + 0.01),
      new THREE.Vector3(0.59, 1.39, M.pinionZ), 0.065, WOOD
    );
    const pinionAxle = part(
      this.root, new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8), IRON_DARK,
      0.75, M.pinionY, M.pinionZ, 0, 0, Math.PI / 2
    );
    pinionAxle.castShadow = true;

    // Right-angle bevel block sits just behind the pinion, so its painted teeth stay visible.
    box(
      this.root, TEETH_GEO, WOOD_DARK, M.shaftX, M.pinionY, M.pinionZ,
      0.07, 0.155, 0.15, 0, 0, 0.02
    );
    box(
      this.root, TEETH_GEO, IRON, M.shaftX, M.pinionY + 0.043, M.pinionZ,
      0.082, 0.03, 0.162, 0, 0, 0.02
    );
    box(
      this.root, TEETH_GEO, IRON, M.shaftX, M.pinionY - 0.055, M.pinionZ,
      0.082, 0.03, 0.162, 0, 0, 0.02
    );

    // Bridge bearing bar resting on the hopper rim; the spinning shaft enters it.
    const barTop = hopperTopY + 0.052;
    box(
      this.root, TEETH_GEO, WOOD_DARK, hopperX, barTop - 0.028, hopperZ - 0.02,
      0.61, 0.056, 0.078, 0, 0.04, 0
    );
    box(
      this.root, TEETH_GEO, WOOD_PALE, hopperX, barTop - 0.006, hopperZ - 0.02,
      0.57, 0.018, 0.092, 0, 0.04, 0
    );
    // Iron end shoes sit on the funnel rim and keep the bar from floating.
    for (const side of [-1, 1]) {
      box(
        this.root, TEETH_GEO, IRON, hopperX + side * 0.28, hopperTopY + 0.022, hopperZ - 0.02,
        0.055, 0.06, 0.1, 0, 0.04, 0
      );
    }
    part(this.root, new THREE.TorusGeometry(0.065, 0.018, 5, 10), IRON,
      M.shaftX, barTop + 0.015, M.shaftZ, Math.PI / 2, 0, 0);
  }

  /** Advances the exposed drive from the current sail angle (radians). */
  public animate(gearAngle: number): void {
    this.gear.rotation.x = gearAngle;
    this.pinion.rotation.x = PINION_PHASE - gearAngle * GEAR_RATIO;
    this.shaft.rotation.y = gearAngle * GEAR_RATIO;
  }
}

export function createWindmillMechanism(
  hopperX: number, hopperZ: number, hopperTopY: number
): WindmillMechanism {
  return new WindmillMechanism(hopperX, hopperZ, hopperTopY);
}
