import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  IRON, ROPE, UNIT_BOX_GEO, WHEAT_DARK, WHEAT_GOLD, WOOD, WOOD_DARK, WOOD_PALE,
  part, standardMaterial
} from "./BuildingParts";

const DOOR_WOOD = standardMaterial(0x6f4426, 0.86, 0.03, false, true);
const DOOR_LIGHT = standardMaterial(0x8a5a30, 0.86, 0.03, false, true);
const SACK = standardMaterial(0xcbb387, 0.92, 0.02, false, true);
const BURLAP = standardMaterial(0xd8c49a, 0.93, 0.02, false, true);
const SACK_GEO = new RoundedBoxGeometry(0.17, 0.125, 0.21, 2, 0.045);
const WHEEL_RADIUS = 0.115;
const WHEEL_TIRE_GEO = new THREE.TorusGeometry(WHEEL_RADIUS, 0.026, 6, 12).rotateY(Math.PI / 2);
const WHEEL_SPOKE_GEO = new THREE.BoxGeometry(0.024, WHEEL_RADIUS * 1.72, 0.028);
const WHEEL_HUB_GEO = new THREE.CylinderGeometry(0.034, 0.034, 0.075, 8).rotateZ(Math.PI / 2);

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

/** Static handcart parked by the barn gate, with two grain sacks and its pulling shafts. */
export function makeParkedWheatCart(): THREE.Group {
  const root = new THREE.Group();
  box(root, DOOR_WOOD, 0, 0.2, 0, 0.29, 0.055, 0.42);
  box(root, WOOD_DARK, 0, 0.18, 0, 0.25, 0.075, 0.37);
  for (const side of [-1, 1]) {
    box(root, DOOR_LIGHT, side * 0.15, 0.265, 0, 0.035, 0.125, 0.42, 0, 0, side * 0.04);
    box(root, WOOD_PALE, side * 0.15, 0.315, 0, 0.028, 0.035, 0.43, 0, 0, side * 0.05);
    box(root, DOOR_WOOD, side * 0.125, 0.225, 0.47, 0.032, 0.035, 0.44, 0.06, side * -0.04, 0);
    box(root, WOOD_DARK, side * 0.15, 0.235, -0.22, 0.035, 0.14, 0.035);
    box(root, WOOD_DARK, side * 0.15, 0.235, 0.22, 0.035, 0.14, 0.035);
  }
  box(root, WOOD_DARK, 0, 0.265, -0.218, 0.31, 0.13, 0.032, 0.02, 0, 0);
  box(root, WOOD_DARK, 0, 0.265, 0.218, 0.31, 0.13, 0.032, -0.02, 0, 0);
  box(root, WOOD, 0, 0.225, 0.68, 0.3, 0.035, 0.04, 0.02, 0, 0);
  for (const x of [-0.12, 0.12]) {
    box(root, ROPE, x, 0.23, 0.43, 0.022, 0.022, 0.1, 0.06, 0, 0);
  }
  for (const side of [-1, 1]) {
    const wheel = new THREE.Group();
    wheel.position.set(side * 0.19, WHEEL_RADIUS + 0.012, 0);
    root.add(wheel);
    part(wheel, WHEEL_TIRE_GEO, WOOD_DARK, 0, 0, 0);
    part(wheel, new THREE.TorusGeometry(0.086, 0.012, 5, 12).rotateY(Math.PI / 2), IRON, 0, 0, 0);
    for (let i = 0; i < 2; i++) {
      part(wheel, WHEEL_SPOKE_GEO, WOOD_PALE, 0, 0, 0, i * Math.PI / 2, 0, 0);
    }
    part(wheel, WHEEL_HUB_GEO, IRON, 0, 0, 0);
  }
  box(root, IRON, 0, WHEEL_RADIUS + 0.012, 0, 0.39, 0.028, 0.028);

  for (let i = 0; i < 2; i++) {
    const sack = new THREE.Group();
    sack.position.set(i === 0 ? -0.068 : 0.068, 0.3, i === 0 ? -0.02 : 0.035);
    sack.rotation.y = i === 0 ? 0.14 : -0.12;
    part(sack, SACK_GEO, i === 0 ? SACK : BURLAP, 0, 0, 0, 0.04, 0, 0.05);
    box(sack, WHEAT_DARK, 0, 0.022, 0.03, 0.09, 0.035, 0.05, 0, 0, 0.08);
    box(sack, WHEAT_GOLD, 0, 0.066, 0.014, 0.055, 0.028, 0.04, 0, 0, -0.05);
    root.add(sack);
  }
  return root;
}
