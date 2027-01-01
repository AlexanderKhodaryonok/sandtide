import * as THREE from "three";
import { UnitPartBuilder } from "../units/UnitGeometry";

/** Vertex-coloured material shared by every low-poly pig on the island. */
export const PIG_MATERIAL = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  vertexColors: true,
  roughness: 0.82,
  metalness: 0.02
});

export interface PigPalette {
  readonly id: string;
  readonly body: number;
  readonly shade: number;
  readonly snout: number;
  readonly ear: number;
  readonly hoof: number;
  readonly spot: number;
  readonly bandana: number;
  readonly bandanaDark: number;
}

export const PIG_PINK: PigPalette = {
  id: "pink",
  body: 0xf2a6aa,
  shade: 0xd98b92,
  snout: 0xe7828f,
  ear: 0xe9939d,
  hoof: 0x4a2d1b,
  spot: 0xc97c84,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20
};

export const PIG_SPOTTED: PigPalette = {
  id: "spotted",
  body: 0xf0c9b2,
  shade: 0xd8a589,
  snout: 0xe595a0,
  ear: 0xe9a89e,
  hoof: 0x4a2d1b,
  spot: 0x75503d,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20
};

export const PIG_DARK: PigPalette = {
  id: "dark",
  body: 0xa57b68,
  shade: 0x815e4f,
  snout: 0xd2939a,
  ear: 0x94705f,
  hoof: 0x35251d,
  spot: 0x5f4337,
  bandana: 0xc93b2b,
  bandanaDark: 0x962b20
};

/** Base transform used when a pig is baked into a carrier cargo bundle. */
export interface PigBaseTransform {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly yaw: number;
}

const NO_TRANSFORM: PigBaseTransform = { x: 0, y: 0, z: 0, scale: 1, yaw: 0 };

function addPart(
  b: UnitPartBuilder,
  base: PigBaseTransform,
  geometry: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): void {
  const s = base.scale;
  const cos = Math.cos(base.yaw);
  const sin = Math.sin(base.yaw);
  b.add(geometry, color, {
    x: base.x + (x * cos + z * sin) * s,
    y: base.y + y * s,
    z: base.z + (-x * sin + z * cos) * s,
    rx,
    ry: ry + base.yaw,
    rz,
    sx: sx * s,
    sy: sy * s,
    sz: sz * s
  });
}

function childBase(
  parent: PigBaseTransform, x: number, y: number, z: number
): PigBaseTransform {
  const s = parent.scale;
  const cos = Math.cos(parent.yaw);
  const sin = Math.sin(parent.yaw);
  return {
    x: parent.x + (x * cos + z * sin) * s,
    y: parent.y + y * s,
    z: parent.z + (-x * sin + z * cos) * s,
    scale: s,
    yaw: parent.yaw
  };
}

function addBody(
  b: UnitPartBuilder, palette: PigPalette, bandana: boolean, base: PigBaseTransform
): void {
  // Plump barrel body with a lower belly and a couple of mud/dirt patches.
  addPart(b, base, new THREE.SphereGeometry(0.17, 10, 8), palette.body,
    0, 0, 0, 0, 0, 0, 0.84, 0.86, 1.28);
  addPart(b, base, new THREE.SphereGeometry(0.135, 9, 6), palette.shade,
    0, -0.062, 0.015, 0, 0, 0, 0.86, 0.64, 1.22);
  addPart(b, base, new THREE.SphereGeometry(0.085, 8, 6), palette.spot,
    0.092, 0.062, -0.04, 0.1, 0, 0.1, 0.28, 0.82, 1.15);
  addPart(b, base, new THREE.SphereGeometry(0.07, 8, 6), palette.spot,
    -0.095, 0.01, 0.065, 0.15, 0, -0.08, 0.26, 0.92, 0.95);
  addPart(b, base, new THREE.SphereGeometry(0.055, 7, 5), palette.spot,
    0.03, 0.125, -0.105, 0, 0, 0.2, 1.1, 0.36, 1.25);

  if (bandana) {
    // Crimson pirate neckerchief: a tight ring with a knot and two swinging tails.
    const ring = new THREE.TorusGeometry(0.128, 0.03, 6, 14);
    addPart(b, base, ring, palette.bandana, 0, 0.005, 0.15, 0, 0, 0, 0.8, 0.86, 1);
    addPart(b, base, new THREE.SphereGeometry(0.042, 7, 5), palette.bandanaDark,
      -0.108, 0.02, 0.135);
    const tailA = new THREE.ConeGeometry(0.035, 0.12, 4);
    tailA.rotateY(Math.PI / 4);
    addPart(b, base, tailA, palette.bandana, -0.128, -0.025, 0.12,
      Math.PI + 0.35, 0.2, -0.3, 0.85, 1, 0.75);
    const tailB = new THREE.ConeGeometry(0.03, 0.1, 4);
    tailB.rotateY(Math.PI / 4);
    addPart(b, base, tailB, palette.bandanaDark, -0.14, -0.005, 0.09,
      Math.PI + 0.55, -0.25, -0.45, 0.8, 1, 0.7);
  }
}

function addHead(
  b: UnitPartBuilder, palette: PigPalette, base: PigBaseTransform
): void {
  // Round jowly head facing +Z, with a flat rooting disc, ears and tiny eyes.
  addPart(b, base, new THREE.SphereGeometry(0.128, 10, 8), palette.body,
    0, 0.02, 0.09, 0, 0, 0, 1.02, 0.94, 0.96);
  addPart(b, base, new THREE.SphereGeometry(0.09, 8, 6), palette.shade,
    0, -0.03, 0.11, 0, 0, 0, 1.04, 0.7, 0.8);
  addPart(b, base, new THREE.CylinderGeometry(0.062, 0.066, 0.08, 10), palette.snout,
    0, -0.008, 0.21, Math.PI / 2, 0, 0);
  addPart(b, base, new THREE.CylinderGeometry(0.051, 0.055, 0.012, 10), palette.ear,
    0, -0.008, 0.252, Math.PI / 2, 0, 0);
  for (const side of [-1, 1]) {
    addPart(b, base, new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6), palette.hoof,
      side * 0.023, -0.006, 0.258, Math.PI / 2, 0, 0);
    const ear = new THREE.ConeGeometry(0.058, 0.13, 4);
    ear.rotateY(Math.PI / 4);
    addPart(b, base, ear, palette.ear, side * 0.082, 0.125, 0.035,
      -0.18, 0, -side * 0.42, 0.9, 1, 0.45);
    addPart(b, base, new THREE.SphereGeometry(0.016, 6, 5), 0x14181f,
      side * 0.056, 0.058, 0.184, 0, 0, 0, 1, 1, 0.55);
    addPart(b, base, new THREE.SphereGeometry(0.008, 5, 4), 0xfffbef,
      side * 0.052, 0.065, 0.197, 0, 0, 0, 1, 1, 0.4);
  }
}

function addLeg(
  b: UnitPartBuilder, palette: PigPalette, base: PigBaseTransform,
  x: number, y: number, z: number, rear: boolean
): void {
  addPart(b, base, new THREE.CylinderGeometry(0.036, 0.042, 0.105, 7), palette.body,
    x, y - 0.052, z, 0, 0, 0, 1, 1, 1);
  addPart(b, base, new THREE.CylinderGeometry(0.039, 0.044, 0.045, 7), palette.shade,
    x, y - 0.108, z + (rear ? 0.008 : 0), 0, 0, 0, 1, 1, 1);
  addPart(b, base, new THREE.CylinderGeometry(0.041, 0.043, 0.03, 7), palette.hoof,
    x, y - 0.132, z + (rear ? 0.012 : 0.006), 0, 0, 0, 1, 1, 1);
}

function addTail(
  b: UnitPartBuilder, palette: PigPalette, base: PigBaseTransform
): void {
  const curl = new THREE.TorusGeometry(0.046, 0.013, 5, 9, Math.PI * 1.65);
  curl.rotateY(Math.PI / 2);
  addPart(b, base, curl, palette.shade, 0, 0.015, -0.035, 0, 0, 0.4, 1, 1, 1);
}

const BODY_GEO = new Map<string, THREE.BufferGeometry>();
const HEAD_GEO = new Map<string, THREE.BufferGeometry>();
const LEG_GEO = new Map<string, THREE.BufferGeometry>();
const TAIL_GEO = new Map<string, THREE.BufferGeometry>();
const STATIC_GEO = new Map<string, THREE.BufferGeometry>();

function keyOf(palette: PigPalette, bandana: boolean): string {
  return `${palette.id}:${bandana ? 1 : 0}`;
}

function buildMerged(
  cache: Map<string, THREE.BufferGeometry>, key: string,
  add: (b: UnitPartBuilder) => void
): THREE.BufferGeometry {
  const existing = cache.get(key);
  if (existing !== undefined) return existing;
  const builder = new UnitPartBuilder();
  add(builder);
  const geometry = builder.build();
  cache.set(key, geometry);
  return geometry;
}

function bodyGeometry(palette: PigPalette, bandana: boolean): THREE.BufferGeometry {
  return buildMerged(BODY_GEO, keyOf(palette, bandana),
    (b) => addBody(b, palette, bandana, NO_TRANSFORM));
}

function headGeometry(palette: PigPalette): THREE.BufferGeometry {
  return buildMerged(HEAD_GEO, palette.id,
    (b) => addHead(b, palette, NO_TRANSFORM));
}

function legGeometry(palette: PigPalette): THREE.BufferGeometry {
  return buildMerged(LEG_GEO, palette.id, (b) => addLeg(b, palette, NO_TRANSFORM, 0, 0, 0, false));
}

function tailGeometry(palette: PigPalette): THREE.BufferGeometry {
  return buildMerged(TAIL_GEO, palette.id,
    (b) => addTail(b, palette, NO_TRANSFORM));
}

export interface PigRig {
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly head: THREE.Group;
  readonly tail: THREE.Group;
  readonly legs: readonly THREE.Group[];
}

/**
 * Builds a small posing rig for a bandana pig: body at y=0.245, separate
 * head and curly tail pivots, and four stubby legs for trotting and rooting.
 * The root origin sits on the ground and the pig faces local +Z.
 */
export function createPigRig(palette: PigPalette, bandana = true): PigRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.245;
  root.add(body);
  body.add(new THREE.Mesh(bodyGeometry(palette, bandana), PIG_MATERIAL));

  const head = new THREE.Group();
  head.position.set(0, 0.02, 0.2);
  body.add(head);
  head.add(new THREE.Mesh(headGeometry(palette), PIG_MATERIAL));

  const tail = new THREE.Group();
  tail.position.set(0, 0.05, -0.208);
  body.add(tail);
  tail.add(new THREE.Mesh(tailGeometry(palette), PIG_MATERIAL));

  const legGeo = legGeometry(palette);
  const legs: THREE.Group[] = [];
  const legsSpec: readonly (readonly [number, number, number])[] = [
    [0.085, 0.155, 0.13], [-0.085, 0.155, 0.13],
    [0.085, 0.155, -0.125], [-0.085, 0.155, -0.125]
  ];
  for (const [x, y, z] of legsSpec) {
    const leg = new THREE.Group();
    leg.position.set(x, y, z);
    leg.add(new THREE.Mesh(legGeo, PIG_MATERIAL));
    root.add(leg);
    legs.push(leg);
  }
  return { root, body, head, tail, legs };
}

/** One static standing pig facing +Z with its origin on the ground. */
export function createPigFigure(
  palette: PigPalette, bandana = true, scale = 1
): THREE.Group {
  const rig = createPigRig(palette, bandana);
  rig.root.scale.setScalar(scale);
  return rig.root;
}

/** Bakes a small standing bandana pig into a carrier cargo geometry builder. */
export function addPigToBuilder(
  b: UnitPartBuilder, palette: PigPalette,
  x: number, y: number, z: number, scale: number, yaw: number
): void {
  const base: PigBaseTransform = { x, y, z, scale, yaw };
  const body = childBase(base, 0, 0.245, 0);
  addBody(b, palette, true, body);
  addHead(b, palette, childBase(body, 0, 0.02, 0.2));
  addTail(b, palette, childBase(body, 0, 0.05, -0.208));
  addLeg(b, palette, base, 0.085, 0.155, 0.13, false);
  addLeg(b, palette, base, -0.085, 0.155, 0.13, false);
  addLeg(b, palette, base, 0.085, 0.155, -0.125, true);
  addLeg(b, palette, base, -0.085, 0.155, -0.125, true);
}

/** A low-poly pig-shaped figure used for warehouse stock (single merged silhouette). */
export function pigStaticGeometry(palette: PigPalette): THREE.BufferGeometry {
  return buildMerged(STATIC_GEO, palette.id, (b) => addPigToBuilder(b, palette, 0, 0, 0, 1, 0));
}
