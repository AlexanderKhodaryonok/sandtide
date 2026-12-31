import * as THREE from "three";
import {
  CANVAS, CHARCOAL, SCARLET, STRAW, STRAW_DARK, TUNNEL_DARK, UNIT_BOX_GEO, WHEAT_GOLD,
  WOOD_DARK, WOOD_PALE, makeWheatSheaf, part, standardMaterial
} from "./BuildingParts";

const DOOR_WOOD = standardMaterial(0x6f4426, 0.86, 0.03, false, true);
const BURLAP = standardMaterial(0xd8c49a, 0.93, 0.02, false, true);
const COAT = standardMaterial(0x5a3a2a, 0.92, 0.02, true, true);
const CROW_BLACK = standardMaterial(0x17191f, 0.92, 0.02, false, true);
const CROW_BODY_GEO = new THREE.SphereGeometry(0.06, 7, 5);
const CROW_HEAD_GEO = new THREE.SphereGeometry(0.038, 7, 5);
const CROW_BEAK_GEO = new THREE.ConeGeometry(0.018, 0.055, 4);

/** Pivoting tricorn scarecrow with a crow and fluttering coat tails; base sits on y = 0. */
export interface ScarecrowActor {
  readonly root: THREE.Group;
  update(timeTicks: number): void;
}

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

export function createScarecrow(): ScarecrowActor {
  const root = new THREE.Group();
  const sway = new THREE.Group();
  root.add(sway);
  const coatTails: THREE.Mesh[] = [];

  box(sway, DOOR_WOOD, 0, 0.55, 0, 0.055, 1.1, 0.055, 0.02, 0, 0.045);
  box(sway, WOOD_DARK, 0, 0.86, 0.005, 0.74, 0.055, 0.06, 0.03, 0, 0.12);
  box(sway, WOOD_PALE, 0, 0.025, 0.02, 0.36, 0.06, 0.22);
  part(sway, UNIT_BOX_GEO, TUNNEL_DARK, 0, 0.058, 0.02).scale.set(0.31, 0.02, 0.17);
  for (let i = 0; i < 3; i++) {
    const tuft = makeWheatSheaf(0.26, i + 14);
    tuft.position.set(-0.11 + i * 0.11, 0.06, 0.03 + (i % 2) * 0.04);
    tuft.rotation.y = i * 0.7;
    sway.add(tuft);
  }
  const torso = part(sway, new THREE.CylinderGeometry(0.12, 0.17, 0.36, 7), COAT, 0, 0.75, 0.01);
  torso.rotation.z = 0.06;
  for (const side of [-1, 1]) {
    const sleeve = part(sway, new THREE.CylinderGeometry(0.07, 0.095, 0.31, 6), COAT,
      side * 0.27, 0.855, 0.01, 0, 0, Math.PI / 2 + side * -0.12);
    sleeve.scale.z = 0.9;
    for (let i = 0; i < 3; i++) {
      const straw = part(sway, new THREE.ConeGeometry(0.024, 0.15, 4),
        i % 2 === 0 ? STRAW : STRAW_DARK,
        side * (0.43 + i * 0.008), 0.88 + (i - 1) * 0.035, 0.01 + (i - 1) * 0.025,
        0, 0, side * -Math.PI / 2 + (i - 1) * 0.2);
      straw.scale.set(0.75, 1, 0.75);
    }
  }
  box(sway, SCARLET, 0.01, 0.63, 0.13, 0.245, 0.05, 0.04, 0, 0, 0.06);
  box(sway, CANVAS, -0.075, 0.79, 0.13, 0.085, 0.085, 0.026, 0.02, 0.2, 0.12);
  box(sway, WOOD_PALE, 0.09, 0.72, 0.122, 0.07, 0.085, 0.024, 0.04, -0.2, -0.08);
  for (const side of [-1, 1]) {
    const tail = box(sway, side < 0 ? COAT : DOOR_WOOD, side * 0.09, 0.5, -0.015,
      0.12, 0.25, 0.025, 0.16, 0, side * 0.12);
    coatTails.push(tail);
    const strawTail = part(sway, new THREE.ConeGeometry(0.03, 0.19, 4), STRAW,
      side * 0.15, 0.42, 0.0, Math.PI, 0, side * 0.25);
    coatTails.push(strawTail);
  }
  part(sway, new THREE.SphereGeometry(0.11, 9, 7), BURLAP, 0, 1.0, 0.02)
    .scale.set(1.05, 0.95, 0.95);
  for (const side of [-1, 1]) {
    box(sway, TUNNEL_DARK, side * 0.043, 1.025, 0.116, 0.055, 0.015, 0.012, 0, 0, side * 0.65);
    box(sway, TUNNEL_DARK, side * 0.043, 1.025, 0.116, 0.055, 0.015, 0.012, 0, 0, side * -0.65);
    part(sway, new THREE.ConeGeometry(0.04, 0.1, 4), STRAW,
      side * 0.1, 0.98, 0.01, 0, 0, side * 0.5).scale.set(0.85, 1, 0.85);
  }
  for (let i = 0; i < 3; i++) {
    box(sway, TUNNEL_DARK, -0.045 + i * 0.045, 0.955 + (i % 2) * 0.008, 0.121,
      0.045, 0.014, 0.012, 0, 0, (i - 1) * 0.35);
  }

  const hatY = 1.105;
  part(sway, new THREE.CylinderGeometry(0.26, 0.27, 0.035, 3), WOOD_DARK,
    0, hatY, 0, 0, Math.PI / 6, 0.04);
  part(sway, new THREE.SphereGeometry(0.105, 9, 6), CHARCOAL,
    0, hatY + 0.06, -0.005).scale.set(1.05, 0.8, 1);
  part(sway, new THREE.TorusGeometry(0.108, 0.018, 5, 10), WHEAT_GOLD,
    0, hatY + 0.035, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 6;
    box(sway, CHARCOAL, Math.sin(angle) * 0.17, hatY + 0.055, Math.cos(angle) * 0.17,
      0.17, 0.13, 0.025, Math.cos(angle) * 0.35, angle, -Math.sin(angle) * 0.35);
  }
  box(sway, SCARLET, 0.13, hatY + 0.09, 0.04, 0.05, 0.13, 0.02, 0.35, 0, -0.75);

  const crow = new THREE.Group();
  crow.position.set(0.32, 0.92, 0.04);
  crow.rotation.y = -0.55;
  sway.add(crow);
  part(crow, CROW_BODY_GEO, CROW_BLACK, 0, 0.03, 0, 0.2, 0, 0).scale.set(0.8, 1.15, 1.25);
  part(crow, CROW_HEAD_GEO, CROW_BLACK, 0, 0.1, 0.045);
  part(crow, CROW_BEAK_GEO, WHEAT_GOLD, 0, 0.095, 0.086, Math.PI / 2, 0, 0);
  part(crow, new THREE.ConeGeometry(0.035, 0.13, 4), CROW_BLACK, 0, 0.045, -0.1,
    -1.0, 0, 0).scale.set(0.6, 1, 0.9);

  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
  sway.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });

  return {
    root,
    update(timeTicks: number): void {
      sway.rotation.z = Math.sin(timeTicks * 0.085 + 0.7) * 0.085;
      sway.rotation.x = Math.cos(timeTicks * 0.062 + 0.7) * 0.04;
      crow.rotation.x = Math.sin(timeTicks * 0.16 + 1.9) * 0.1;
      for (let i = 0; i < coatTails.length; i++) {
        coatTails[i].rotation.x = 0.15 + Math.sin(timeTicks * 0.13 + i * 1.7) * 0.11;
      }
    }
  };
}

/**
 * Deterministically places a scarecrow in the widest free gap between two fields,
 * outside every field circle, fence ring and the farm footprint.
 */
export function findScarecrowSpot(
  fields: readonly { readonly x: number; readonly z: number; readonly radius: number }[],
  centerX: number, centerZ: number,
  isFree: (x: number, z: number) => boolean
): { x: number; z: number; yaw: number } | null {
  if (fields.length < 2) return null;
  const pairs: { a: number; b: number; distance: number }[] = [];
  for (let i = 0; i < fields.length; i++) {
    for (let j = i + 1; j < fields.length; j++) {
      pairs.push({
        a: i, b: j,
        distance: Math.hypot(fields[i].x - fields[j].x, fields[i].z - fields[j].z)
      });
    }
  }
  pairs.sort((p, q) => p.distance - q.distance || p.a - q.a || p.b - q.b);
  for (let p = 0; p < pairs.length; p++) {
    const pair = pairs[p];
    const fa = fields[pair.a];
    const fb = fields[pair.b];
    const mx = (fa.x + fb.x) * 0.5;
    const mz = (fa.z + fb.z) * 0.5;
    const dx = fb.x - fa.x;
    const dz = fb.z - fa.z;
    const length = Math.max(0.001, Math.hypot(dx, dz));
    const px = -dz / length;
    const pz = dx / length;
    for (let offset = 0; offset <= 2.6; offset += 0.2) {
      for (const side of offset === 0 ? [1] : [1, -1]) {
        const x = mx + px * offset * side;
        const z = mz + pz * offset * side;
        if (Math.hypot(x - centerX, z - centerZ) < 1.42) continue;
        let clear = true;
        for (let f = 0; f < fields.length; f++) {
          const field = fields[f];
          if (Math.hypot(x - field.x, z - field.z) < field.radius + 0.42) {
            clear = false;
            break;
          }
        }
        if (!clear || !isFree(x, z)) continue;
        return { x, z, yaw: Math.atan2(centerX - x, centerZ - z) };
      }
    }
  }
  return null;
}
