import * as THREE from "three";
import {
  BONE, CANVAS, CANVAS_DARK, IRON, ROPE, SCARLET, WOOD, WOOD_DARK, WOOD_PALE,
  addBeam, addRope, part, standardMaterial
} from "./BuildingParts";

/** Hub-to-tip length of one sail arm, in model units. */
export const WINDMILL_SAIL_RADIUS = 1.38;

const ARM_START = 0.12;
const ARM_END = WINDMILL_SAIL_RADIUS;
const CANVAS_INNER_X = 0.075;
const CANVAS_WIDTH = 0.43;
const CANVAS_Z = 0.055;

const CANVAS_DIRTY = standardMaterial(0xcbb994, 0.92, 0.02, true, true);
const CANVAS_PATCH_RED = standardMaterial(0xa94732, 0.9, 0.02, true, true);
const CANVAS_PATCH_OCHRE = standardMaterial(0xc08a3e, 0.9, 0.02, true, true);

const HUB_GEO = new THREE.CylinderGeometry(0.17, 0.19, 0.28, 10);
const HUB_CAP_GEO = new THREE.CylinderGeometry(0.055, 0.07, 0.12, 8);
const BAND_GEO = new THREE.TorusGeometry(0.178, 0.022, 5, 12);
const WEDGE_GEO = new THREE.BoxGeometry(0.055, 0.055, 0.3);
const ROPE_TIE_GEO = new THREE.TorusGeometry(0.045, 0.013, 5, 8);

type SailShapeKind = 0 | 1 | 2;

/** A slightly billowed cloth panel with a ragged, torn outer edge. */
function makeRaggedPanelGeometry(
  width: number, height: number, kind: SailShapeKind
): THREE.ShapeGeometry {
  const w = width;
  const h = height;
  const shape = new THREE.Shape();
  if (kind === 0) {
    shape.moveTo(0, 0);
    shape.lineTo(w * 0.62, 0);
    shape.lineTo(w * 0.68, h * 0.08);
    shape.lineTo(w * 0.96, 0.018);
    shape.lineTo(w, h * 0.2);
    shape.lineTo(w * 0.94, h * 0.64);
    shape.lineTo(w * 0.74, h * 0.82);
    shape.lineTo(w * 0.82, h);
    shape.lineTo(0, h);
  } else if (kind === 1) {
    shape.moveTo(0, 0);
    shape.lineTo(w * 0.88, 0);
    shape.lineTo(w * 0.97, h * 0.16);
    shape.lineTo(w * 0.66, h * 0.35);
    shape.lineTo(w * 0.96, h * 0.52);
    shape.lineTo(w, h * 0.84);
    shape.lineTo(w * 0.8, h * 0.9);
    shape.lineTo(w * 0.74, h);
    shape.lineTo(0, h);
  } else {
    shape.moveTo(0, 0);
    shape.lineTo(w * 0.82, 0);
    shape.lineTo(w, h * 0.12);
    shape.lineTo(w * 0.62, h * 0.3);
    shape.lineTo(w * 0.93, h * 0.46);
    shape.lineTo(w * 0.7, h * 0.72);
    shape.lineTo(w * 0.88, h * 0.92);
    shape.lineTo(w * 0.52, h);
    shape.lineTo(0, h);
  }
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape, 1);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    // Soft belly in the middle, with an uneven trailing edge that lifts off the lattice.
    const belly = Math.sin((x / w) * Math.PI) * 0.022;
    const drift = Math.sin((y / h) * 2.4 + kind) * 0.008;
    position.setZ(i, belly + drift + (x / w) * 0.012);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function addPanel(
  arm: THREE.Group, material: THREE.Material, kind: SailShapeKind,
  yLow: number, height: number, tilt: number
): THREE.Mesh {
  const panel = part(
    arm, makeRaggedPanelGeometry(CANVAS_WIDTH, height, kind), material,
    CANVAS_INNER_X, yLow, CANVAS_Z, 0.015 * tilt, 0, tilt
  );
  panel.castShadow = true;
  panel.receiveShadow = true;
  return panel;
}

function addPatch(
  arm: THREE.Group, material: THREE.Material,
  x: number, y: number, width: number, height: number, rotation: number
): void {
  const patch = part(arm, new THREE.BoxGeometry(width, height, 0.012), material,
    x, y, CANVAS_Z + 0.026, 0.02, 0, rotation);
  patch.castShadow = true;
  patch.receiveShadow = true;
}

function addSailArm(rotor: THREE.Group, index: number): void {
  const arm = new THREE.Group();
  arm.rotation.z = 0.38 + (index * Math.PI) / 2 + ((index % 2) * 2 - 1) * 0.035;
  rotor.add(arm);

  // Kinked main spar and an iron shoe at the tip.
  const kink = index % 2 === 0 ? 1 : -1;
  addBeam(arm, new THREE.Vector3(0, ARM_START, 0), new THREE.Vector3(0.032 * kink, 0.76, 0.012), 0.065, WOOD_DARK);
  addBeam(arm, new THREE.Vector3(0.032 * kink, 0.76, 0.012), new THREE.Vector3(-0.012 * kink, ARM_END, 0.025), 0.052, WOOD_DARK);
  const tip = part(arm, new THREE.ConeGeometry(0.07, 0.12, 4), IRON, -0.01 * kink, ARM_END + 0.045, 0.025);
  tip.rotation.y = Math.PI / 4;
  part(arm, BAND_GEO, IRON, 0, 0.26, 0, 0, 0, 0).scale.set(0.95, 0.95, 0.72);

  // Crooked lattice: four crossbars and an outer rail, each slightly out of true.
  const crossYs = [0.33, 0.62, 0.9, 1.19];
  for (let i = 0; i < crossYs.length; i++) {
    const y = crossYs[i];
    const outerX = 0.56 + (i % 2 === 0 ? 0.018 : -0.014);
    addBeam(
      arm, new THREE.Vector3(0.015, y, 0.025), new THREE.Vector3(outerX, y + (i % 2 === 0 ? 0.012 : -0.01), 0.04),
      0.036, i % 2 === 0 ? WOOD : WOOD_PALE
    );
  }
  addBeam(arm, new THREE.Vector3(0.56, 0.33, 0.035), new THREE.Vector3(0.6, 0.62, 0.046), 0.032, WOOD);
  addBeam(arm, new THREE.Vector3(0.6, 0.62, 0.046), new THREE.Vector3(0.54, 0.9, 0.04), 0.032, WOOD);
  addBeam(arm, new THREE.Vector3(0.54, 0.9, 0.04), new THREE.Vector3(0.55, 1.2, 0.047), 0.03, WOOD_PALE);
  addRope(arm, new THREE.Vector3(0.56, 0.33, 0.045), new THREE.Vector3(0.59, 0.62, 0.052), 0.012, ROPE);
  addRope(arm, new THREE.Vector3(0.54, 0.9, 0.05), new THREE.Vector3(0.5, 1.19, 0.055), 0.011, ROPE);

  // Three torn canvas panels per arm, re-patched from whatever sailcloth the pirates found.
  const materials: readonly THREE.Material[] = index % 2 === 0
    ? [CANVAS, CANVAS_DIRTY, CANVAS_DARK]
    : [CANVAS_DARK, CANVAS, CANVAS_DIRTY];
  addPanel(arm, materials[0], (index % 3) as SailShapeKind, 0.355, 0.235, kink * 0.014);
  addPanel(arm, materials[1], ((index + 1) % 3) as SailShapeKind, 0.648, 0.225, -kink * 0.012);
  addPanel(arm, materials[2], ((index + 2) % 3) as SailShapeKind, 0.935, 0.22, kink * 0.01);

  if (index === 1) {
    addPatch(arm, CANVAS_PATCH_RED, 0.27, 0.74, 0.12, 0.1, -0.22);
  } else if (index === 2) {
    addPatch(arm, CANVAS_PATCH_OCHRE, 0.31, 0.45, 0.11, 0.09, 0.18);
  } else if (index === 3) {
    addPatch(arm, CANVAS_PATCH_RED, 0.26, 1.03, 0.09, 0.095, 0.3);
  }
  // Rope ties around the spar where the lattice is lashed on.
  for (const y of [0.43, 0.82, 1.08]) {
    part(arm, ROPE_TIE_GEO, ROPE, 0.018 * kink, y, 0.016, Math.PI / 2, 0, 0.08);
  }
  // Two loose canvas tails beyond the last crossbar, streaming in the wind.
  const tailA = part(arm, new THREE.PlaneGeometry(0.075, 0.22), CANVAS_DARK,
    0.36, 1.26, 0.052, 0.1, 0, -0.2 + index * 0.04);
  tailA.castShadow = true;
  const tailB = part(arm, new THREE.PlaneGeometry(0.05, 0.16), CANVAS,
    0.49, 1.24, 0.054, 0.12, 0, 0.25 - index * 0.03);
  tailB.castShadow = true;
}

/**
 * Four-sail rotor plane facing +Z. The returned group pivots at the hub; each sailor
 * arm carries a crooked lattice and three ragged canvas panels.
 */
export function createWindmillSailRotor(): THREE.Group {
  const rotor = new THREE.Group();

  // Axle stub, fat timber hub, iron bands and eight wedges around the shaft.
  const axle = part(rotor, new THREE.CylinderGeometry(0.068, 0.075, 0.52, 10), IRON, 0, 0, -0.18, Math.PI / 2);
  axle.castShadow = true;
  const hub = part(rotor, HUB_GEO, WOOD_DARK, 0, 0, 0.01, Math.PI / 2, 0.15, 0);
  hub.castShadow = true;
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + 0.2;
    const wedge = part(rotor, WEDGE_GEO, i % 2 === 0 ? WOOD : WOOD_PALE,
      Math.cos(angle) * 0.17, Math.sin(angle) * 0.17, 0.01, 0, 0, angle);
    wedge.castShadow = true;
  }
  part(rotor, BAND_GEO, IRON, 0, 0, -0.09, 0, 0.12, 0);
  part(rotor, BAND_GEO, IRON, 0, 0, 0.12, 0, 0.12, 0);
  const cap = part(rotor, HUB_CAP_GEO, IRON, 0, 0, 0.2, Math.PI / 2);
  cap.castShadow = true;
  part(rotor, new THREE.SphereGeometry(0.065, 8, 6), IRON, 0, 0, 0.27);

  for (let i = 0; i < 4; i++) addSailArm(rotor, i);
  return rotor;
}

const VANE_ROD_GEO = new THREE.CylinderGeometry(0.018, 0.025, 0.34, 6);
const VANE_ARROW_GEO = new THREE.CylinderGeometry(0.022, 0.026, 0.62, 6);
const VANE_HEAD_GEO = new THREE.ConeGeometry(0.07, 0.17, 4);
const VANE_TAIL_GEO = new THREE.BoxGeometry(0.11, 0.12, 0.025);
const SKULL_GEO = new THREE.SphereGeometry(0.095, 10, 7);
const JAW_GEO = new THREE.BoxGeometry(0.105, 0.065, 0.085);
const SOCKET_GEO = new THREE.SphereGeometry(0.031, 7, 5);
const NOSE_GEO = new THREE.ConeGeometry(0.021, 0.05, 4);
const TOOTH_GEO = new THREE.BoxGeometry(0.021, 0.034, 0.016);
const BONE_GEO = new THREE.CylinderGeometry(0.018, 0.022, 0.38, 5);
const BONE_KNUCKLE_GEO = new THREE.SphereGeometry(0.034, 6, 5);
const VANE_BANDANA_GEO = new THREE.BoxGeometry(0.2, 0.045, 0.04);
const VANE_TAIL_GEO_FLAG = new THREE.BoxGeometry(0.15, 0.04, 0.018);

/** Rotating skull weathervane with an arrow shaft, crossed bones and a red bandana. */
export function createSkullWeathervane(): THREE.Group {
  const vane = new THREE.Group();
  const arrow = part(vane, VANE_ARROW_GEO, IRON, 0, 0.02, 0, 0, 0, Math.PI / 2);
  arrow.castShadow = true;
  const head = part(vane, VANE_HEAD_GEO, IRON, 0.39, 0.02, 0, 0, 0, -Math.PI / 2);
  head.rotation.z = -0.1;
  part(vane, VANE_TAIL_GEO, IRON, -0.35, 0.035, 0, 0, 0, 0.1);
  for (let i = 0; i < 2; i++) {
    const bone = part(vane, BONE_GEO, BONE, 0, 0.02, -0.055, 0.2, 0, Math.PI / 2 + (i === 0 ? 0.68 : -0.68));
    bone.rotation.x = 0.18 * (i === 0 ? 1 : -1);
    part(vane, BONE_KNUCKLE_GEO, BONE,
      (i === 0 ? 0.15 : -0.15), 0.02 + (i === 0 ? 0.06 : -0.06), -0.06);
  }
  // The oversized skull sits above the arrow, facing +Z.
  const skull = new THREE.Group();
  skull.position.set(0, 0.125, 0.015);
  vane.add(skull);
  const cranium = part(skull, SKULL_GEO, BONE, 0, 0.01, 0);
  cranium.scale.set(1, 0.92, 0.88);
  const jaw = part(skull, JAW_GEO, BONE, 0, -0.085, 0.016);
  jaw.scale.set(0.9, 1, 1);
  for (const side of [-1, 1]) {
    const socket = part(skull, SOCKET_GEO, IRON, side * 0.037, 0.018, 0.076);
    socket.scale.set(1.05, 1.05, 0.45);
    part(skull, TOOTH_GEO, BONE, side * 0.018, -0.077, 0.064).rotation.z = side * 0.1;
    part(skull, TOOTH_GEO, BONE, side * 0.041, -0.079, 0.06).rotation.z = side * 0.14;
  }
  part(skull, NOSE_GEO, IRON, 0, -0.02, 0.092, Math.PI / 2, 0, 0).scale.set(1, 1, 0.5);
  // Bandana wrapped around the brow, with a knot and two tail strips.
  part(skull, VANE_BANDANA_GEO, SCARLET, 0, 0.058, 0.012, 0, 0, 0.06);
  part(skull, new THREE.SphereGeometry(0.034, 6, 5), SCARLET, -0.105, 0.065, 0.005);
  part(skull, VANE_TAIL_GEO_FLAG, SCARLET, -0.16, 0.052, -0.03, 0.2, 0.4, -0.35);
  part(skull, new THREE.BoxGeometry(0.11, 0.03, 0.018), SCARLET, -0.15, 0.02, -0.025, 0.3, 0.35, 0.25);
  return vane;
}

export { VANE_ROD_GEO };
