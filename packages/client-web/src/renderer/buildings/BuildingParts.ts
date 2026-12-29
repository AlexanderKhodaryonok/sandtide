import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Creates a low-poly standard material for the island's buildings. */
export function standardMaterial(
  color: number, roughness = 0.8, metalness = 0.05, doubleSided = false
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
}

// Shared palette, matching the Town Hall and Falconet renderers.
export const WOOD = standardMaterial(0x8b5a2b, 0.82);
export const WOOD_DARK = standardMaterial(0x5c3618, 0.85);
export const WOOD_PALE = standardMaterial(0xd9a86c, 0.8);
export const PLANK = standardMaterial(0xf1ca7a, 0.8);
export const PLANK_LIGHT = standardMaterial(0xf7dc9a, 0.8);
export const BARK = standardMaterial(0x6b4423, 0.9);
export const LOG_END = standardMaterial(0xd9a86c, 0.82);
export const STONE = standardMaterial(0x9c8c6e, 0.9);
export const STONE_DARK = standardMaterial(0x6f6452, 0.92);
export const SLATE = standardMaterial(0x64748b, 0.92);
export const SLATE_DARK = standardMaterial(0x475569, 0.94);
export const SLATE_LIGHT = standardMaterial(0x94a3b8, 0.9);
export const IRON = standardMaterial(0x1e293b, 0.45, 0.5);
export const IRON_LIGHT = standardMaterial(0x64748b, 0.4, 0.6);
export const STEEL = standardMaterial(0xdbe4ee, 0.35, 0.45);
export const COPPER = standardMaterial(0xb45309, 0.38, 0.65);
export const COPPER_DARK = standardMaterial(0x7c2d12, 0.45, 0.6);
export const BALL = standardMaterial(0x020617, 0.3, 0.35);
export const RUM = standardMaterial(0xfb923c, 0.5, 0.1);
export const TUNNEL_DARK = standardMaterial(0x0b1220, 0.95);
export const EMBER = new THREE.MeshStandardMaterial({
  color: 0xf97316,
  emissive: 0xea580c,
  emissiveIntensity: 0.9,
  roughness: 0.6
});
export const SMOKE = new THREE.MeshBasicMaterial({
  color: 0xe2e8f0,
  transparent: true,
  opacity: 0.45,
  depthWrite: false
});
export const CHARCOAL = standardMaterial(0x232528, 0.94, 0.04);
export const CHARCOAL_LIGHT = standardMaterial(0x3f3f46, 0.88, 0.05);
export const LEATHER = standardMaterial(0x7c4a2d, 0.9, 0.02);
export const SUGAR_GREEN = standardMaterial(0x4d7c0f, 0.82);
export const SUGAR_LIGHT = standardMaterial(0x84cc16, 0.76);
export const SMOKE_DARK = new THREE.MeshBasicMaterial({
  color: 0x1f2937,
  transparent: true,
  opacity: 0.55,
  depthWrite: false
});
export const FUSE_RED = new THREE.MeshStandardMaterial({
  color: 0xef4444,
  emissive: 0xdc2626,
  emissiveIntensity: 0.85,
  roughness: 0.55
});

/** A crooked plank foundation under a building: uneven boards with gaps and slight tilts. */
export function addCrookedDeck(
  parent: THREE.Object3D,
  boards: number,
  material: THREE.Material = WOOD,
  accent: THREE.Material = WOOD_PALE,
  width = 1.88,
  depth = 1.88
): void {
  const boardGeo = new THREE.BoxGeometry(1, 0.09, 1);
  for (let i = 0; i < boards; i++) {
    const boardDepth = (depth / boards) * 0.86;
    const board = part(
      parent, boardGeo, i % 2 === 0 ? material : accent,
      ((i % 3) - 1) * 0.035, 0.045 + (i % 2) * 0.012,
      -depth * 0.5 + (i + 0.5) * (depth / boards),
      0.025 * ((i % 3) - 1), 0.03 * ((i % 2) * 2 - 1), 0.045 * ((i % 2) * 2 - 1)
    );
    board.scale.set(width * (0.94 + (i % 3) * 0.025), 1, boardDepth);
  }
}

/** Adds a mesh at a local position and rotation, like the other building renderers do. */
export function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

/** Turns on shadow casting and receiving for every mesh already under root. */
export function enableShadows(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });
}

/** Turns off shadows for animated/indicator parts so the cached shadow map stays valid. */
export function disableShadows(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = false;
      object.receiveShadow = false;
    }
  });
}

// Barrels: a lathe body with three iron hoops and, for rum, an orange bung on the lid.
const BARREL_BODY_GEO = new THREE.LatheGeometry(
  [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.095, 0),
    new THREE.Vector2(0.125, 0.05),
    new THREE.Vector2(0.148, 0.18),
    new THREE.Vector2(0.125, 0.31),
    new THREE.Vector2(0.095, 0.36),
    new THREE.Vector2(0.001, 0.36)
  ],
  14
);
const BARREL_HOOP_GEO = new THREE.TorusGeometry(0.132, 0.014, 6, 14);
const BARREL_HOOP_MID_GEO = new THREE.TorusGeometry(0.148, 0.014, 6, 14);
const BARREL_SEAL_GEO = new THREE.CylinderGeometry(0.046, 0.046, 0.016, 12);
const BARREL_WOOD = standardMaterial(0x9a5b2a, 0.82);

/** A wooden barrel standing on y = 0; seal adds the rum-orange bung on its lid. */
export function makeBarrel(seal: boolean): THREE.Group {
  const group = new THREE.Group();
  part(group, BARREL_BODY_GEO, BARREL_WOOD, 0, 0, 0);
  part(group, BARREL_HOOP_GEO, IRON, 0, 0.095, 0, Math.PI / 2);
  part(group, BARREL_HOOP_MID_GEO, IRON, 0, 0.18, 0, Math.PI / 2);
  part(group, BARREL_HOOP_GEO, IRON, 0, 0.265, 0, Math.PI / 2);
  if (seal) part(group, BARREL_SEAL_GEO, RUM, 0.03, 0.366, 0.025);
  return group;
}

// Crates: a pale box with a dark belt and crossed slats on the lid.
const CRATE_SIZE = 0.34;
const CRATE_BOX_GEO = new RoundedBoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE, 2, 0.03);
const CRATE_BAND_GEO = new THREE.BoxGeometry(CRATE_SIZE + 0.012, 0.055, CRATE_SIZE + 0.012);
const CRATE_SLAT_GEO = new THREE.BoxGeometry(0.42, 0.016, 0.055);

/** A wooden crate resting on y = 0. */
export function makeCrate(): THREE.Group {
  const group = new THREE.Group();
  part(group, CRATE_BOX_GEO, WOOD_PALE, 0, CRATE_SIZE * 0.5, 0);
  part(group, CRATE_BAND_GEO, WOOD_DARK, 0, CRATE_SIZE * 0.5, 0);
  part(group, CRATE_SLAT_GEO, WOOD_DARK, 0, CRATE_SIZE + 0.004, 0, 0, Math.PI / 4);
  part(group, CRATE_SLAT_GEO, WOOD_DARK, 0, CRATE_SIZE + 0.004, 0, 0, -Math.PI / 4);
  return group;
}

// Lumber pile: two planks side by side per layer, revealed bottom-up.
const PLANK_GEO = new RoundedBoxGeometry(0.28, 0.08, 0.62, 2, 0.02);

/** A pile of planks, up to maxCount, standing on y = 0; pieces appear as the count grows. */
export class PlankStack {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount: number) {
    for (let i = 0; i < maxCount; i++) {
      const layer = Math.floor(i / 2);
      const column = i % 2;
      const material = (layer + column) % 2 === 0 ? PLANK : PLANK_LIGHT;
      const mesh = new THREE.Mesh(PLANK_GEO, material);
      mesh.position.set(column === 0 ? -0.15 : 0.15, 0.042 + layer * 0.082, 0);
      mesh.visible = false;
      this.root.add(mesh);
      this.pieces.push(mesh);
    }
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

// Cannonball pile: two little 2×2 + 1 pyramids on a wooden tray, ten balls in total.
const BALL_RADIUS = 0.085;
const BALL_GEO = new THREE.SphereGeometry(BALL_RADIUS, 14, 10);
const TRAY_GEO = new RoundedBoxGeometry(0.80, 0.05, 0.46, 2, 0.02);
const PILE_SPACING = 0.172;
const PILE_TOP_RISE = Math.sqrt(
  (2 * BALL_RADIUS) ** 2 - (PILE_SPACING / Math.SQRT2) ** 2
);

/** A framed pile of cannonballs standing on y = 0; setCount reveals the bottom layer first. */
export class BallPile {
  public readonly root = new THREE.Group();
  private readonly pieces: THREE.Mesh[] = [];

  public constructor(maxCount = 10) {
    const tray = new THREE.Mesh(TRAY_GEO, WOOD_DARK);
    tray.position.y = 0.025;
    this.root.add(tray);
    const d = PILE_SPACING * 0.5;
    const baseY = 0.05 + BALL_RADIUS;
    const corners: [number, number][] = [[-d, -d], [d, -d], [-d, d], [d, d]];
    const addBall = (x: number, y: number, z: number): void => {
      if (this.pieces.length >= maxCount) return;
      const ball = new THREE.Mesh(BALL_GEO, BALL);
      ball.position.set(x, y, z);
      ball.visible = false;
      this.root.add(ball);
      this.pieces.push(ball);
    };
    for (const stackX of [-0.19, 0.19]) {
      for (const [dx, dz] of corners) addBall(stackX + dx, baseY, dz);
    }
    for (const stackX of [-0.19, 0.19]) addBall(stackX, baseY + PILE_TOP_RISE, 0);
  }

  public setCount(count: number): void {
    const n = Math.min(Math.max(Math.round(count), 0), this.pieces.length);
    for (let i = 0; i < this.pieces.length; i++) this.pieces[i].visible = i < n;
  }
}

/**
 * A gable roof with its ridge along x. Its origin sits midway between the eaves:
 * the slopes climb from y = 0 at z = ±width/2 to y = rise at z = 0. The gable end
 * material should be double-sided; the trim material paints the ridge cap.
 */
export function makeGableRoof(
  length: number,
  width: number,
  rise: number,
  thickness: number,
  roof: THREE.Material,
  gableEnd: THREE.Material,
  trim: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const halfWidth = width * 0.5;
  const angle = Math.atan2(rise, halfWidth);
  const slopeLength = Math.hypot(halfWidth, rise);
  const slabGeo = new THREE.BoxGeometry(length, thickness, slopeLength);
  for (const side of [-1, 1]) {
    const slab = part(
      group, slabGeo, roof, 0, rise * 0.5, side * halfWidth * 0.5, side * angle
    );
    slab.castShadow = true;
    slab.receiveShadow = true;
  }
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth, 0);
  shape.lineTo(halfWidth, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const gableGeo = new THREE.ShapeGeometry(shape);
  for (const x of [-length * 0.5, length * 0.5]) {
    const end = part(group, gableGeo, gableEnd, x, 0, 0, 0, Math.PI / 2);
    end.castShadow = true;
    end.receiveShadow = true;
  }
  const ridgeTop = rise + (thickness * 0.5) / Math.cos(angle);
  const ridge = part(
    group, new THREE.BoxGeometry(length + 0.04, 0.07, 0.12), trim, 0, ridgeTop, 0
  );
  ridge.castShadow = true;
  ridge.receiveShadow = true;
  return group;
}
