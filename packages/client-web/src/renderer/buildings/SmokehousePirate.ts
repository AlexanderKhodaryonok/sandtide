import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { IRON, STEEL_BLADE, WOOD, WOOD_DARK, part, standardMaterial } from "./BuildingParts";
import { PIG_PINK, createPigFigure } from "./PigFigure";
import { makeSaltPork } from "./ResourceProps";

/** Local proportions of the smokehouse pirate before the model scale. */
export const SMOKEHOUSE_PIRATE_LAYOUT = {
  hipY: 0.17,
  legX: 0.085,
  headY: 0.285,
  shoulderX: 0.188,
  shoulderY: 0.252,
  upperArmLen: 0.108,
  handY: 0.115
} as const;

const SKIN = standardMaterial(0xd99a72, 0.86, 0.02, false, true);
const SKIN_SHADE = standardMaterial(0xbc7d5d, 0.9, 0.02, false, true);
const SHIRT = standardMaterial(0x6f5c47, 0.92, 0.01, false, true);
const SHIRT_DARK = standardMaterial(0x514334, 0.94, 0.01, false, true);
const APRON = standardMaterial(0x3d2a21, 0.86, 0.03, false, true);
const APRON_LIGHT = standardMaterial(0x5b3e2d, 0.88, 0.03, false, true);
const APRON_PATCH = standardMaterial(0x76563f, 0.9, 0.02, false, true);
const BELT = standardMaterial(0x241b16, 0.88, 0.03, false, true);
const TROUSERS = standardMaterial(0x363638, 0.93, 0.01, false, true);
const BOOT = standardMaterial(0x251b16, 0.88, 0.04, false, true);
const GLOVE = standardMaterial(0xb88a55, 0.88, 0.02, false, true);
const HAT = standardMaterial(0x2c2520, 0.9, 0.02, false, true);
const HAT_PATCH = standardMaterial(0x5a4333, 0.92, 0.01, false, true);
const SOOT = standardMaterial(0x2d2724, 0.96, 0.01, false, true);
const MOUSTACHE = standardMaterial(0xb9ad9b, 0.92, 0.01, false, true);
const EYE_WHITE = standardMaterial(0xfff8e8, 0.7, 0.0, false, true);
const PUPIL = standardMaterial(0x171717, 0.6, 0.0, false, true);
const BRASS = standardMaterial(0xc79a2e, 0.38, 0.55, false, true);
const EYEPATCH = standardMaterial(0x1d1917, 0.92, 0.01, false, true);
const GLOVE_DARK = standardMaterial(0x8d673d, 0.9, 0.02, false, true);

const UPPER_ARM_GEO = new THREE.CylinderGeometry(0.061, 0.052, 0.118, 8);
const FOREARM_GEO = new THREE.CylinderGeometry(0.055, 0.044, 0.112, 8);
const LEG_GEO = new THREE.CylinderGeometry(0.069, 0.058, 0.17, 8);
const BOOT_GEO = new RoundedBoxGeometry(0.105, 0.075, 0.17, 2, 0.03);
const GAFF_SHAFT_GEO = new THREE.CylinderGeometry(0.012, 0.016, 0.3, 6);
const GAFF_HOOK_GEO = new THREE.TorusGeometry(0.052, 0.013, 6, 10, Math.PI * 1.28);

export interface SmokehousePirateRig {
  readonly root: THREE.Group;
  readonly torso: THREE.Group;
  readonly head: THREE.Group;
  readonly armLeftUpper: THREE.Group;
  readonly armLeftFore: THREE.Group;
  readonly armRightUpper: THREE.Group;
  readonly armRightFore: THREE.Group;
  readonly legLeft: THREE.Group;
  readonly legRight: THREE.Group;
  readonly tool: THREE.Group;
  readonly carriedPig: THREE.Group;
  readonly carriedHam: THREE.Group;
}

function addArm(side: number, torso: THREE.Group): {
  upper: THREE.Group; fore: THREE.Group;
} {
  const L = SMOKEHOUSE_PIRATE_LAYOUT;
  const upper = new THREE.Group();
  upper.position.set(side * L.shoulderX, L.shoulderY, 0);
  torso.add(upper);
  const sleeve = part(upper, UPPER_ARM_GEO, SHIRT, 0, -0.052, 0);
  sleeve.rotation.z = side * 0.08;
  part(upper, new THREE.TorusGeometry(0.06, 0.016, 5, 8), SHIRT_DARK,
    0, -0.108, 0, Math.PI / 2);
  const fore = new THREE.Group();
  fore.position.y = -L.upperArmLen;
  upper.add(fore);
  part(fore, FOREARM_GEO, SKIN, 0, -0.048, 0);
  part(fore, new THREE.TorusGeometry(0.058, 0.017, 5, 8), GLOVE,
    0, -0.095, 0, Math.PI / 2);
  const hand = part(fore, new THREE.SphereGeometry(0.059, 8, 6), GLOVE, 0, -0.122, 0.012);
  hand.scale.set(1.05, 0.94, 1.08);
  return { upper, fore };
}

function buildTorso(): THREE.BufferGeometry {
  const group = new THREE.Group();
  const body = part(group, new RoundedBoxGeometry(0.34, 0.26, 0.245, 3, 0.075), SHIRT, 0, 0.135, 0);
  body.rotation.x = 0.05;
  const belly = part(group, new THREE.SphereGeometry(0.15, 10, 7), APRON, 0, 0.085, 0.095);
  belly.scale.set(1.08, 0.92, 0.56);
  // Heavy tarred apron: bib, skirt, crossed neck straps and a soot-stained patch.
  part(group, new RoundedBoxGeometry(0.245, 0.22, 0.034, 2, 0.018), APRON,
    0, 0.092, 0.173, -0.02);
  const skirt = part(group, new RoundedBoxGeometry(0.29, 0.21, 0.04, 2, 0.016), APRON,
    0, -0.035, 0.158, -0.075);
  skirt.rotation.z = 0.035;
  for (const side of [-1, 1]) {
    part(group, new THREE.BoxGeometry(0.034, 0.17, 0.026), APRON_LIGHT,
      side * 0.074, 0.255, 0.118, -0.3, 0, side * 0.16);
  }
  part(group, new THREE.BoxGeometry(0.085, 0.075, 0.021), APRON_PATCH,
    -0.062, 0.028, 0.187, 0, 0, 0.18);
  const sootMark = part(group, new THREE.SphereGeometry(0.048, 7, 5), SOOT,
    0.055, 0.11, 0.187);
  sootMark.scale.set(1.2, 0.62, 0.16);
  part(group, new THREE.BoxGeometry(0.11, 0.08, 0.024), APRON_LIGHT, 0.022, 0.09, 0.196);
  addApronBuckle(group);
  // Wide belt, hip cleaver and a soot rag.
  part(group, new THREE.CylinderGeometry(0.178, 0.172, 0.045, 12, 1), BELT,
    0, -0.018, 0, 0, 0, 0);
  part(group, new THREE.BoxGeometry(0.065, 0.055, 0.03), BRASS, 0, -0.016, 0.173);
  const cleaver = new THREE.Group();
  cleaver.position.set(0.165, -0.055, 0.055);
  cleaver.rotation.z = -0.24;
  group.add(cleaver);
  part(cleaver, new THREE.BoxGeometry(0.032, 0.125, 0.032), WOOD_DARK, 0, 0, 0);
  const blade = part(cleaver, new THREE.BoxGeometry(0.018, 0.115, 0.115), STEEL_BLADE, 0, -0.105, 0.03);
  blade.rotation.y = 0.25;
  part(group, new THREE.BoxGeometry(0.065, 0.12, 0.03), APRON_LIGHT,
    -0.162, -0.04, 0.015, 0, 0, 0.13);
  const merged = new THREE.Group();
  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.parent !== group && obj.parent !== cleaver) return;
      merged.add(obj.clone());
    }
  });
  return mergeClonedMeshes(merged);
}

function addApronBuckle(group: THREE.Group): void {
  part(group, new THREE.TorusGeometry(0.034, 0.012, 5, 8), APRON_LIGHT, 0.082, 0.19, 0.189);
  part(group, new THREE.TorusGeometry(0.031, 0.011, 5, 8), APRON_LIGHT, -0.086, 0.18, 0.188);
}

/** Bakes simple local meshes into one vertex-coloured geometry to keep draw calls low. */
function mergeClonedMeshes(group: THREE.Group): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uv: number[] = [];
  const color = new THREE.Color();
  group.updateMatrixWorld(true);
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mesh = obj as THREE.Mesh;
    const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    const pos = geometry.getAttribute("position");
    const norm = geometry.getAttribute("normal");
    const material = mesh.material as THREE.MeshStandardMaterial;
    color.copy(material.color);
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      colors.push(color.r, color.g, color.b);
      uv.push(0, 0);
    }
    geometry.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return merged;
}

function buildHead(): THREE.BufferGeometry {
  const group = new THREE.Group();
  part(group, new THREE.SphereGeometry(0.132, 12, 9), SKIN, 0, 0.115, 0.012)
    .scale.set(1.06, 0.98, 1.0);
  for (const side of [-1, 1]) {
    part(group, new THREE.SphereGeometry(0.034, 7, 5), SKIN_SHADE,
      side * 0.137, 0.113, 0.006).scale.set(0.55, 1, 0.8);
    part(group, new THREE.SphereGeometry(0.03, 8, 6), EYE_WHITE,
      side * 0.052, 0.145, 0.119).scale.set(1, 1.05, 0.4);
    part(group, new THREE.SphereGeometry(0.013, 6, 5), PUPIL,
      side * 0.052, 0.145, 0.133).scale.set(1, 1, 0.45);
    part(group, new THREE.BoxGeometry(0.068, 0.02, 0.02), MOUSTACHE,
      side * 0.05, 0.174, 0.12, 0, 0, side * 0.2);
  }
  part(group, new THREE.SphereGeometry(0.045, 8, 6), SKIN_SHADE, 0, 0.11, 0.143)
    .scale.set(1, 0.9, 1.1);
  // Big grey walrus moustache and soot smudges.
  for (const side of [-1, 1]) {
    const half = part(group, new THREE.ConeGeometry(0.046, 0.105, 6), MOUSTACHE,
      side * 0.07, 0.078, 0.125, 0, 0, Math.PI + side * 0.44);
    half.scale.set(1.15, 0.86, 0.64);
  }
  const smear = part(group, new THREE.SphereGeometry(0.042, 7, 5), SOOT, 0.07, 0.135, 0.108);
  smear.scale.set(1.1, 0.55, 0.2);
  part(group, new THREE.BoxGeometry(0.06, 0.017, 0.02), MOUSTACHE,
    -0.052, 0.178, 0.119, 0, 0, 0.16);
  part(group, new THREE.BoxGeometry(0.06, 0.017, 0.02), MOUSTACHE,
    0.052, 0.178, 0.119, 0, 0, -0.16);
  // Blackened leather eye patch with a thin strap.
  const patch = part(group, new THREE.CylinderGeometry(0.042, 0.042, 0.014, 10), EYEPATCH,
    0.053, 0.147, 0.132, Math.PI / 2);
  patch.scale.set(1, 1, 0.88);
  part(group, new THREE.BoxGeometry(0.31, 0.016, 0.014), BELT,
    0, 0.166, 0.09, 0, 0, 0.18);
  // Slouchy, tarred leather hat with a patched crown and bent brim.
  const hat = new THREE.Group();
  hat.position.set(0, 0.205, 0);
  hat.rotation.z = -0.055;
  group.add(hat);
  const brim = part(hat, new THREE.CylinderGeometry(0.235, 0.25, 0.028, 12), HAT, 0, 0, 0);
  brim.scale.set(1.06, 1, 0.9);
  brim.rotation.x = 0.07;
  part(hat, new THREE.CylinderGeometry(0.125, 0.152, 0.115, 10), HAT, 0, 0.068, -0.012);
  const crownTop = part(hat, new THREE.SphereGeometry(0.126, 10, 6), HAT, 0, 0.12, -0.018);
  crownTop.scale.set(1, 0.38, 0.92);
  part(hat, new THREE.BoxGeometry(0.085, 0.085, 0.022), HAT_PATCH,
    0.058, 0.062, 0.136, 0.1, 0, -0.24);
  part(hat, new THREE.TorusGeometry(0.137, 0.013, 5, 10), APRON_LIGHT,
    0, 0.03, -0.006, Math.PI / 2);
  part(hat, new THREE.SphereGeometry(0.02, 6, 4), APRON_LIGHT, -0.125, 0.04, 0.05);
  return mergeClonedMeshes(group);
}

const TORSO_GEO = buildTorso();
const HEAD_GEO = buildHead();
const PIRATE_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff, vertexColors: true, roughness: 0.86, metalness: 0.03
});

function addTool(armRightFore: THREE.Group): THREE.Group {
  const L = SMOKEHOUSE_PIRATE_LAYOUT;
  const tool = new THREE.Group();
  tool.position.set(0, -L.handY, 0.015);
  tool.rotation.set(1.15, 0, 0.18);
  armRightFore.add(tool);
  part(tool, GAFF_SHAFT_GEO, WOOD, 0, 0.075, 0);
  const hook = part(tool, GAFF_HOOK_GEO, IRON, 0.056, 0.23, 0);
  hook.rotation.set(0, Math.PI / 2, -0.35);
  part(tool, new THREE.CylinderGeometry(0.021, 0.021, 0.045, 6), BRASS,
    0, 0.215, 0);
  return tool;
}

/** Builds the stocky soot-stained smoker with his gaff, carried pig and finished ham. */
export function createSmokehousePirateRig(): SmokehousePirateRig {
  const L = SMOKEHOUSE_PIRATE_LAYOUT;
  const root = new THREE.Group();
  root.rotation.order = "YXZ";

  const torso = new THREE.Group();
  torso.position.y = L.hipY;
  root.add(torso);
  torso.add(new THREE.Mesh(TORSO_GEO, PIRATE_MATERIAL));

  const head = new THREE.Group();
  head.position.set(0, L.headY, 0.008);
  torso.add(head);
  head.add(new THREE.Mesh(HEAD_GEO, PIRATE_MATERIAL));

  const leftArm = addArm(1, torso);
  const rightArm = addArm(-1, torso);
  const tool = addTool(rightArm.fore);

  const legLeft = new THREE.Group();
  legLeft.position.set(L.legX, L.hipY, 0);
  root.add(legLeft);
  part(legLeft, LEG_GEO, TROUSERS, 0, -0.085, 0);
  part(legLeft, BOOT_GEO, BOOT, 0, -0.172, 0.035);

  const legRight = new THREE.Group();
  legRight.position.set(-L.legX, L.hipY, 0);
  root.add(legRight);
  part(legRight, LEG_GEO, TROUSERS, 0, -0.085, 0);
  part(legRight, BOOT_GEO, BOOT, 0, -0.172, 0.035);

  const carriedPig = createPigFigure(PIG_PINK, false, 0.29);
  carriedPig.position.set(0.02, 0.355, 0.26);
  carriedPig.rotation.set(-0.2, Math.PI / 2, Math.PI / 2);
  carriedPig.visible = false;
  root.add(carriedPig);

  const carriedHam = makeSaltPork(0);
  carriedHam.scale.setScalar(0.62);
  carriedHam.position.set(0.1, 0.15, 0.29);
  carriedHam.rotation.set(0.35, 0.35, 0.12);
  carriedHam.visible = false;
  root.add(carriedHam);

  return {
    root, torso, head,
    armLeftUpper: leftArm.upper, armLeftFore: leftArm.fore,
    armRightUpper: rightArm.upper, armRightFore: rightArm.fore,
    legLeft, legRight, tool, carriedPig, carriedHam
  };
}
