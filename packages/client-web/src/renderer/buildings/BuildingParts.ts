import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Creates a low-poly standard material for the island's buildings. */
export function standardMaterial(
  color: number, roughness = 0.8, metalness = 0.05, doubleSided = false, flatShading = false
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    flatShading,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
}

/** Faceted matte material for planks, stone, rope and painted cloth. */
function flatMaterial(
  color: number, roughness = 0.84, metalness = 0.02, doubleSided = false
): THREE.MeshStandardMaterial {
  return standardMaterial(color, roughness, metalness, doubleSided, true);
}

/** Bright metal with the shared sun-catching finish from the style guide. */
function metalMaterial(color: number, emissiveIntensity = 0.2): THREE.MeshStandardMaterial {
  const material = standardMaterial(color, 0.35, 0.6, false, true);
  // The scene has no environment map, so a touch of self-colour keeps gold and copper
  // from collapsing to dark olive under metalness alone.
  material.emissive.setHex(color);
  material.emissiveIntensity = emissiveIntensity;
  return material;
}

// Shared palette. Wood and stone are flat-shaded low-poly surfaces; gold and copper
// use the shiny metal finish. Stateful materials (HP tints, pulsing glows) stay per model.
export const WOOD = flatMaterial(0x8b5a2b, 0.82);
export const WOOD_DARK = flatMaterial(0x5c3618, 0.85);
export const WOOD_PALE = flatMaterial(0xd9a86c, 0.8);
export const PLANK = flatMaterial(0xf1ca7a, 0.8);
export const PLANK_LIGHT = flatMaterial(0xf7dc9a, 0.8);
export const BARK = flatMaterial(0x6b4423, 0.9);
export const LOG_END = flatMaterial(0xd9a86c, 0.82);
export const STONE = flatMaterial(0x9c8c6e, 0.9);
export const STONE_DARK = flatMaterial(0x6f6452, 0.92);
export const SLATE = flatMaterial(0x64748b, 0.92);
export const SLATE_DARK = flatMaterial(0x475569, 0.94);
export const SLATE_LIGHT = flatMaterial(0x94a3b8, 0.9);
export const IRON = standardMaterial(0x1e293b, 0.45, 0.5);
export const IRON_LIGHT = standardMaterial(0x64748b, 0.4, 0.6);
export const STEEL = standardMaterial(0xdbe4ee, 0.35, 0.45);
export const STEEL_BLADE = metalMaterial(0x9aa3ab, 0.18);
export const COPPER = metalMaterial(0xb45309, 0.16);
export const COPPER_DARK = metalMaterial(0x7c2d12, 0.14);
export const GOLD = metalMaterial(0xe8b923, 0.34);
export const GOLD_DARK = metalMaterial(0xb8860b, 0.28);
export const SCARLET = flatMaterial(0xc93b2b, 0.82);
export const TURQUOISE = flatMaterial(0x2b9eb3, 0.78);
export const OCHRE = flatMaterial(0xd49b4b, 0.8);
export const ROPE = flatMaterial(0xc8a56a, 0.9);
// Sails are rendered as thin cloth sheets, so canvas needs both faces.
export const CANVAS = flatMaterial(0xe9dcc0, 0.86, 0.02, true);
export const CANVAS_DARK = flatMaterial(0xbfa77f, 0.9, 0.02, true);
export const PALM_LEAF = flatMaterial(0x3f7d3a, 0.82);
export const PALM_LEAF_DARK = flatMaterial(0x2c5e2e, 0.86);
export const BONE = flatMaterial(0xf4ead2, 0.82);
export const RUST = flatMaterial(0xa64b2a, 0.86, 0.18);
export const WINDOW_LIT = new THREE.MeshStandardMaterial({
  color: 0xffd27a,
  emissive: 0xc76b12,
  emissiveIntensity: 0.55,
  roughness: 0.45,
  flatShading: true
});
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
// Shared farm, distillery and fishing accents. Treat these materials as immutable:
// clone them in a model before animating colour, opacity or emissive state.
export const STRAW = standardMaterial(0xd9b45c, 0.9);
export const STRAW_DARK = standardMaterial(0xb98b2e, 0.92);
export const WHEAT_GOLD = flatMaterial(0xe7bf55, 0.86);
export const WHEAT_LIGHT = flatMaterial(0xf3d77a, 0.84);
export const WHEAT_DARK = flatMaterial(0xc39034, 0.88);
export const RIBBON = SCARLET;
export const BAMBOO = standardMaterial(0xb7a65a, 0.78);
export const GLASS_GREEN = standardMaterial(0x2e7d5b, 0.2, 0.05, true);
GLASS_GREEN.transparent = true;
GLASS_GREEN.opacity = 0.55;
GLASS_GREEN.depthWrite = false;
export const STEAM = new THREE.MeshBasicMaterial({
  color: 0xf6c6a8,
  transparent: true,
  opacity: 0.4,
  depthWrite: false
});
export const FISH_BLUE = standardMaterial(0x38bdf8, 0.55, 0.1);
export const FISH_SILVER = standardMaterial(0xcbd5e1, 0.5, 0.25);
export const FISH_BELLY = standardMaterial(0xe2e8f0, 0.55, 0.1);
export const FISH_EYE = standardMaterial(0x0f172a, 0.4, 0.1);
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

/** Shared unit box for beams, trims and other scaled kitbash blocks. */
export const UNIT_BOX_GEO = new THREE.BoxGeometry(1, 1, 1);

// Shared low-poly board: the deck and other plank parts only scale this geometry.
const DECK_BOARD_GEO = new RoundedBoxGeometry(1, 0.09, 1, 2, 0.025);

/** Deterministic 0..1 wobble so deck boards can be irregular without random state. */
function deckWobble(index: number, salt: number): number {
  return Math.sin(index * 12.9898 + salt * 78.233) * 0.5 + 0.5;
}

/**
 * A crooked plank foundation under a building: uneven boards with gaps and slight tilts.
 * When `octagonal` is true the boards are clipped to a lopsided eight-sided platform
 * with a dark core underlay and overhanging bevel planks.
 */
export function addCrookedDeck(
  parent: THREE.Object3D,
  boards: number,
  material: THREE.Material = WOOD,
  accent: THREE.Material = WOOD_PALE,
  width = 1.88,
  depth = 1.88,
  octagonal = false
): void {
  if (!octagonal) {
    // Hidden cross beams bridge gaps and keep the deck from looking like a floating mat.
    for (const z of [-depth * 0.32, 0, depth * 0.32]) {
      const beam = part(parent, UNIT_BOX_GEO, material, 0.015, 0.02, z, 0, 0.015, 0.01);
      beam.scale.set(width * 0.88, 0.05, 0.075);
    }
    for (let i = 0; i < boards; i++) {
      const boardDepth = (depth / boards) * 0.86;
      const board = part(
        parent, DECK_BOARD_GEO, i % 2 === 0 ? material : accent,
        ((i % 3) - 1) * 0.035, 0.045 + (i % 2) * 0.012,
        -depth * 0.5 + (i + 0.5) * (depth / boards),
        0.025 * ((i % 3) - 1), 0.03 * ((i % 2) * 2 - 1), 0.045 * ((i % 2) * 2 - 1)
      );
      board.scale.set(width * (0.94 + (i % 3) * 0.025), 1, boardDepth);
    }
    return;
  }

  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const cut = Math.min(width, depth) * 0.165;
  const rawCorners: readonly (readonly [number, number])[] = [
    [-halfW + cut, -halfD], [halfW - cut, -halfD],
    [halfW, -halfD + cut], [halfW, halfD - cut],
    [halfW - cut, halfD], [-halfW + cut, halfD],
    [-halfW, halfD - cut], [-halfW, -halfD + cut]
  ];
  const cornerJitter: readonly (readonly [number, number])[] = [
    [0.012, 0.01], [-0.01, 0.015], [0.01, -0.012], [-0.008, 0.01],
    [0.012, -0.01], [-0.01, -0.012], [0.008, 0.012], [-0.012, -0.008]
  ];
  const polygon = rawCorners.map(([x, z], i) =>
    [x + cornerJitter[i][0], z + cornerJitter[i][1]] as [number, number]
  );

  // Dark octagonal underlay fills the gaps between the top boards.
  const shape = new THREE.Shape();
  polygon.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  const coreGeometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045, bevelEnabled: true, bevelSize: 0.012,
    bevelThickness: 0.008, bevelSegments: 1, steps: 1
  });
  coreGeometry.rotateX(-Math.PI / 2);
  part(parent, coreGeometry, WOOD_DARK, 0, 0.006, 0);

  const spanAtZ = (z: number): [number, number] => {
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      if ((a[1] <= z && b[1] >= z) || (b[1] <= z && a[1] >= z)) {
        const dz = b[1] - a[1];
        if (Math.abs(dz) < 1e-5) continue;
        const x = a[0] + ((b[0] - a[0]) * (z - a[1])) / dz;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
      }
    }
    return [minX, maxX];
  };

  const rowDepth = depth / boards;
  const addDeckBoard = (
    x: number, y: number, z: number, length: number, boardDepth: number,
    boardMaterial: THREE.Material, rx: number, ry: number, rz: number
  ): void => {
    const board = part(parent, DECK_BOARD_GEO, boardMaterial, x, y, z, rx, ry, rz);
    board.scale.set(length, 1, boardDepth);
  };

  for (let i = 0; i < boards; i++) {
    const z = -halfD + (i + 0.5) * rowDepth + ((i % 3) - 1) * rowDepth * 0.035;
    const gap = rowDepth * (0.13 + ((i * 3) % 3) * 0.025);
    const boardDepth = rowDepth - gap;
    const [minX, maxX] = spanAtZ(z);
    const left = minX + (i % 3) * 0.025;
    const protrusion = i % 4 === 0 ? 0.07 : i % 4 === 2 ? -0.045 : 0.015;
    const right = maxX - ((i + 1) % 3) * 0.03 + protrusion;
    const y = 0.043 + (i % 2) * 0.011 + (deckWobble(i, 1) - 0.5) * 0.012;
    const roll = ((i % 3) - 1) * 0.03 + (deckWobble(i, 3) - 0.5) * 0.04;
    const pitch = ((i % 2) * 2 - 1) * 0.02 + (deckWobble(i, 4) - 0.5) * 0.025;
    const yaw = ((i % 5) - 2) * 0.012 + (deckWobble(i, 2) - 0.5) * 0.03;
    const boardMaterial = i % 2 === 0 ? material : accent;
    if (i % 4 === 1 && right - left > 0.55) {
      const splitX = left + (right - left) * (0.42 + deckWobble(i, 5) * 0.16);
      const splitGap = 0.05 + deckWobble(i, 6) * 0.03;
      const leftLen = splitX - splitGap * 0.5 - left;
      const rightLen = right - (splitX + splitGap * 0.5);
      addDeckBoard(
        left + leftLen * 0.5, y, z + (deckWobble(i, 7) - 0.5) * 0.02,
        leftLen, boardDepth, boardMaterial, pitch, yaw, roll
      );
      addDeckBoard(
        splitX + splitGap * 0.5 + rightLen * 0.5, y + (i % 2 === 0 ? 0.007 : -0.004),
        z + (deckWobble(i, 8) - 0.5) * 0.03,
        rightLen, boardDepth * 0.94, i % 2 === 0 ? accent : material,
        -pitch * 0.8, -yaw * 0.6, -roll * 0.8
      );
      continue;
    }
    addDeckBoard((left + right) * 0.5, y, z, right - left, boardDepth, boardMaterial, pitch, yaw, roll);
  }

  // Four lopsided bevel planks straddle the octagon diagonals, overlapping the row
  // boards inside and jutting slightly past the cut corners.
  const bevels: readonly (readonly [number, number])[] = [[1, 2], [3, 4], [5, 6], [7, 0]];
  for (let k = 0; k < bevels.length; k++) {
    const a = polygon[bevels[k][0]];
    const b = polygon[bevels[k][1]];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    let nx = dz / length;
    let nz = -dx / length;
    if (nx * mx + nz * mz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const boardDepth = rowDepth * (1.0 + (k % 2) * 0.08);
    const offset = (k % 2) * 0.018;
    addDeckBoard(
      mx + nx * offset, 0.05 + (k % 2) * 0.014,
      mz + nz * offset, length * (1.04 + deckWobble(k + 11, 1) * 0.18),
      boardDepth, k % 2 === 0 ? accent : material,
      0.03 * ((k % 2) * 2 - 1), -Math.atan2(dz, dx) + ((k % 2) * 2 - 1) * 0.03,
      0.035 * ((k % 3) - 1)
    );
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

export const POP_IN_MS = 150;
const POP_IN_START_SCALE = 0.35;

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const p = t - 1;
  return 1 + c3 * p * p * p + c1 * p * p;
}

/**
 * Springy placement pop-in for a finished building model. The model is kept out of
 * the cached shadow map while it grows; restoring the original flags at the end tells
 * the caller to invalidate the shadow map exactly once.
 */
export class PopIn {
  private readonly root: THREE.Object3D;
  private readonly baseScale = new THREE.Vector3(1, 1, 1);
  private readonly meshes: THREE.Mesh[] = [];
  private readonly castShadow: boolean[] = [];
  private startMs = 0;
  private active = false;

  public constructor(root: THREE.Object3D) {
    this.root = root;
  }

  public start(nowMs: number): void {
    if (this.active) this.restore();
    this.baseScale.copy(this.root.scale);
    this.meshes.length = 0;
    this.castShadow.length = 0;
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        this.meshes.push(object);
        this.castShadow.push(object.castShadow);
        object.castShadow = false;
      }
    });
    this.active = true;
    this.startMs = nowMs;
    this.applyScale(POP_IN_START_SCALE);
  }

  /** Advances the animation; returns true on the frame it completes. */
  public update(nowMs: number): boolean {
    if (!this.active) return false;
    const t = Math.min(Math.max((nowMs - this.startMs) / POP_IN_MS, 0), 1);
    if (t >= 1) {
      this.restore();
      this.active = false;
      return true;
    }
    this.applyScale(POP_IN_START_SCALE + (1 - POP_IN_START_SCALE) * easeOutBack(t));
    return false;
  }

  /** Cancels without a completion event, restoring scale and shadow flags. */
  public cancel(): void {
    if (!this.active) return;
    this.restore();
    this.active = false;
  }

  private applyScale(scale: number): void {
    this.root.scale.copy(this.baseScale).multiplyScalar(scale);
  }

  private restore(): void {
    this.root.scale.copy(this.baseScale);
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].castShadow = this.castShadow[i];
    }
    this.meshes.length = 0;
    this.castShadow.length = 0;
  }
}

// Shared unit pieces for ropes and lifebuoys, scaled by their builders.
const ROPE_SEGMENT_GEO = new THREE.CylinderGeometry(1, 1, 1, 6, 1);
const ROPE_COIL_GEO = new THREE.TorusGeometry(1, 0.18, 5, 10);
const LIFEBUOY_RING_GEO = new THREE.TorusGeometry(0.19, 0.065, 6, 12);
const LIFEBUOY_BAND_GEO = new THREE.TorusGeometry(0.19, 0.071, 6, 3, Math.PI * 0.2);
const CHAIN_LINK_GEO = new THREE.TorusGeometry(1, 0.28, 5, 8);
const UP = new THREE.Vector3(0, 1, 0);

/** Raises a crooked timber beam between two local points. */
export function addBeam(
  parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  thickness: number, material: THREE.Material
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const beam = new THREE.Mesh(UNIT_BOX_GEO, material);
  beam.position.copy(from).addScaledVector(direction, 0.5);
  beam.quaternion.setFromUnitVectors(UP, direction.normalize());
  beam.scale.set(thickness, length, thickness);
  parent.add(beam);
  return beam;
}

/** Stretches a shared low-poly rope segment between two local points. */
export function addRope(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius = 0.02,
  material: THREE.Material = ROPE
): THREE.Mesh {
  const direction = to.clone().sub(from);
  const length = direction.length();
  const mesh = new THREE.Mesh(ROPE_SEGMENT_GEO, material);
  mesh.position.copy(from).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  mesh.scale.set(radius, Math.max(length, 0.001), radius);
  parent.add(mesh);
  return mesh;
}

/**
 * Hangs a sagging chain of alternating torus links between two local points.
 * The curve is a quadratic Bezier whose midpoint drops by `sag`; links use IRON
 * unless a different material is supplied. Returns the chain group.
 */
export function addChain(
  parent: THREE.Object3D,
  from: THREE.Vector3,
  to: THREE.Vector3,
  linkSize = 0.03,
  sag = 0,
  material: THREE.Material = IRON
): THREE.Group {
  const group = new THREE.Group();
  const control = from.clone().add(to).multiplyScalar(0.5);
  control.y -= sag * 2;
  const curve = new THREE.QuadraticBezierCurve3(from.clone(), control, to.clone());
  const length = curve.getLength();
  const linkLength = Math.max(linkSize * 1.12, 0.001);
  const count = Math.max(2, Math.round(length / (linkLength * 1.45)));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const link = new THREE.Mesh(CHAIN_LINK_GEO, material);
    link.position.copy(curve.getPoint(t));
    link.quaternion.setFromUnitVectors(UP, curve.getTangent(t).normalize());
    if (i % 2 === 1) link.rotateY(Math.PI / 2);
    link.scale.set(linkSize, linkLength, linkSize * 0.72);
    group.add(link);
  }
  parent.add(group);
  return group;
}

/** Adds a curved tube through the local points and returns the mesh. */
export function addCurvedTube(
  parent: THREE.Object3D,
  points: readonly THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  tubularSegments = 20,
  radialSegments = 6
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  return part(parent, geometry, material, 0, 0, 0);
}

/** A low-poly coil of rope resting on y = 0. */
export function makeRopeCoil(radius = 0.22): THREE.Group {
  const group = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const coil = part(
      group, ROPE_COIL_GEO, i === 0 ? ROPE : WOOD_PALE,
      0, 0.04 + i * 0.045, 0, Math.PI / 2, 0, 0.15 * i
    );
    coil.scale.setScalar(radius * (1 - i * 0.1));
  }
  return group;
}

/** A low-poly red-and-bone lifebuoy facing +Z, centred on its origin. */
export function makeLifebuoy(): THREE.Group {
  const group = new THREE.Group();
  part(group, LIFEBUOY_RING_GEO, BONE, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    part(
      group, LIFEBUOY_BAND_GEO, SCARLET,
      0, 0, 0, 0, 0, (i * Math.PI) / 2 - LIFEBUOY_BAND_GEO.parameters.arc * 0.5
    );
  }
  return group;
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
const BARREL_WOOD = flatMaterial(0x9a5b2a, 0.82);

/**
 * A wooden barrel standing on y = 0; seal adds the rum-orange bung on its lid.
 * Hoops default to IRON; pass GOLD or another material for decorated kegs.
 */
export function makeBarrel(
  seal: boolean,
  body: THREE.Material = BARREL_WOOD,
  hoop: THREE.Material = IRON
): THREE.Group {
  const group = new THREE.Group();
  part(group, BARREL_BODY_GEO, body, 0, 0, 0);
  part(group, BARREL_HOOP_GEO, hoop, 0, 0.095, 0, Math.PI / 2);
  part(group, BARREL_HOOP_MID_GEO, hoop, 0, 0.18, 0, Math.PI / 2);
  part(group, BARREL_HOOP_GEO, hoop, 0, 0.265, 0, Math.PI / 2);
  if (seal) part(group, BARREL_SEAL_GEO, RUM, 0.03, 0.366, 0.025);
  return group;
}

// Crates: a pale box with a dark belt and crossed slats on the lid.
const CRATE_SIZE = 0.34;
const CRATE_BOX_GEO = new RoundedBoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_SIZE, 2, 0.03);
const CRATE_BAND_GEO = new THREE.BoxGeometry(CRATE_SIZE + 0.012, 0.055, CRATE_SIZE + 0.012);
const CRATE_SLAT_GEO = new THREE.BoxGeometry(0.42, 0.016, 0.055);

/** A wooden crate resting on y = 0; body and trim default to the pale crate look. */
export function makeCrate(
  body: THREE.Material = WOOD_PALE, trim: THREE.Material = WOOD_DARK
): THREE.Group {
  const group = new THREE.Group();
  part(group, CRATE_BOX_GEO, body, 0, CRATE_SIZE * 0.5, 0);
  part(group, CRATE_BAND_GEO, trim, 0, CRATE_SIZE * 0.5, 0);
  part(group, CRATE_SLAT_GEO, trim, 0, CRATE_SIZE + 0.004, 0, 0, Math.PI / 4);
  part(group, CRATE_SLAT_GEO, trim, 0, CRATE_SIZE + 0.004, 0, 0, -Math.PI / 4);
  return group;
}

const OPEN_CRATE_HEIGHT = 0.3;
const OPEN_CRATE_WALL = 0.032;
const OPEN_CRATE_FLOOR = 0.035;
const OPEN_CRATE_LID_HEIGHT = 0.34;
const OPEN_CRATE_LID_THICKNESS = 0.03;
const OPEN_CRATE_LID_TILT = 0.32;

/** Adds a unit box scaled to the requested dimensions. */
function addBoxPart(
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

/**
 * An open-topped wooden crate of the same footprint as makeCrate, resting on y = 0.
 * Its lid leans against the side so the opening stays clear for filling indicators.
 */
export function makeOpenCrate(
  body: THREE.Material = WOOD_PALE, trim: THREE.Material = WOOD_DARK
): THREE.Group {
  const group = new THREE.Group();
  const half = CRATE_SIZE * 0.5;
  const wall = OPEN_CRATE_WALL;
  const inner = CRATE_SIZE - wall * 2;

  // Dark inner floor, with the walls rising from the ground around it.
  addBoxPart(group, trim, 0, OPEN_CRATE_FLOOR * 0.5, 0, inner, OPEN_CRATE_FLOOR, inner);
  const wallY = OPEN_CRATE_HEIGHT * 0.5;
  addBoxPart(group, body, 0, wallY, half - wall * 0.5, CRATE_SIZE, OPEN_CRATE_HEIGHT, wall);
  addBoxPart(group, body, 0, wallY, -half + wall * 0.5, CRATE_SIZE, OPEN_CRATE_HEIGHT, wall);
  addBoxPart(group, body, half - wall * 0.5, wallY, 0, wall, OPEN_CRATE_HEIGHT, inner);
  addBoxPart(group, body, -half + wall * 0.5, wallY, 0, wall, OPEN_CRATE_HEIGHT, inner);

  // Corner strips and a couple of rim slats reinforce the open box.
  const corner = wall * 1.12;
  const cornerOffset = half - corner * 0.35;
  for (const x of [-cornerOffset, cornerOffset]) {
    for (const z of [-cornerOffset, cornerOffset]) {
      addBoxPart(group, trim, x, wallY, z, corner, OPEN_CRATE_HEIGHT, corner);
    }
  }
  addBoxPart(group, trim, 0, OPEN_CRATE_HEIGHT - wall * 0.5, half + 0.004, inner, wall * 0.8, wall * 0.6);
  addBoxPart(group, trim, 0, OPEN_CRATE_HEIGHT - wall * 0.5, -half - 0.004, inner, wall * 0.8, wall * 0.6);

  // Removable lid leaning on the +X side, clear of the opening.
  const lid = new THREE.Group();
  const lidX = half + Math.sin(OPEN_CRATE_LID_TILT) * OPEN_CRATE_LID_HEIGHT
    + Math.cos(OPEN_CRATE_LID_TILT) * OPEN_CRATE_LID_THICKNESS * 0.5;
  lid.position.set(lidX, Math.sin(OPEN_CRATE_LID_TILT) * OPEN_CRATE_LID_THICKNESS * 0.5, 0.01);
  lid.rotation.z = OPEN_CRATE_LID_TILT;
  addBoxPart(lid, body, 0, OPEN_CRATE_LID_HEIGHT * 0.5, 0,
    OPEN_CRATE_LID_THICKNESS, OPEN_CRATE_LID_HEIGHT, CRATE_SIZE);
  for (const y of [0.075, OPEN_CRATE_LID_HEIGHT - 0.075]) {
    addBoxPart(lid, trim, OPEN_CRATE_LID_THICKNESS * 0.5 + 0.009, y, 0,
      0.018, 0.04, CRATE_SIZE + 0.02);
  }
  group.add(lid);
  return group;
}

// Sugar-cane sheaf pieces: a unit-height stalk, a faceted leaf and a binding ring.
const CANE_STALK_GEO = new THREE.CylinderGeometry(0.018, 0.024, 1, 6);
const CANE_LEAF_GEO = new THREE.ConeGeometry(0.035, 0.2, 4);
const CANE_TIE_GEO = new THREE.TorusGeometry(0.055, 0.012, 5, 10);

/** A tied sugar-cane sheaf standing on y = 0, centred on its origin. */
export function makeCaneSheaf(height: number, variant = 0): THREE.Group {
  const group = new THREE.Group();
  const safeHeight = Math.max(height, 0.001);
  const variantParity = Math.abs(variant) % 2;
  const stalkCount = 3 + variantParity;
  const phase = variant * 0.7;

  for (let s = 0; s < stalkCount; s++) {
    const angle = (s / stalkCount) * Math.PI * 2 + phase;
    const stalkHeight = safeHeight * (0.88 + (s % 2) * 0.12);
    const tiltX = Math.sin(angle) * 0.11;
    const tiltZ = Math.cos(angle) * 0.11;
    const axis = UP.clone().applyEuler(new THREE.Euler(tiltX, 0, tiltZ));
    const length = stalkHeight / Math.max(axis.y, 0.001);
    const baseX = Math.cos(angle) * 0.035;
    const baseZ = Math.sin(angle) * 0.035;
    const material = (s + variantParity) % 2 === 0 ? SUGAR_GREEN : SUGAR_LIGHT;
    const stalk = part(
      group, CANE_STALK_GEO, material,
      baseX + axis.x * length * 0.5, stalkHeight * 0.5, baseZ + axis.z * length * 0.5,
      tiltX, 0, tiltZ
    );
    stalk.scale.y = length;
  }

  const tieHeight = safeHeight * (0.4 + (Math.abs(variant) % 3) * 0.02);
  part(group, CANE_TIE_GEO, STRAW_DARK, 0, tieHeight, 0, Math.PI / 2);
  const leafCount = 2 + variantParity;
  for (let l = 0; l < leafCount; l++) {
    const angle = phase + (l / leafCount) * Math.PI * 2 + 0.6;
    const leaf = part(
      group, CANE_LEAF_GEO, l % 2 === 0 ? SUGAR_LIGHT : SUGAR_GREEN,
      Math.cos(angle) * 0.06, safeHeight * (0.84 + l * 0.04), Math.sin(angle) * 0.06,
      Math.sin(angle) * 0.7, angle, -Math.cos(angle) * 0.7
    );
    leaf.scale.set(1, 1.1, 0.6);
  }
  return group;
}

// Wheat sheaf pieces: golden stalks, faceted grain ears and a rope binding.
const WHEAT_STALK_GEO = new THREE.CylinderGeometry(0.012, 0.016, 1, 5);
const WHEAT_HEAD_GEO = new THREE.SphereGeometry(0.03, 6, 4);
const WHEAT_AWN_GEO = new THREE.ConeGeometry(0.014, 0.13, 4);
const WHEAT_TIE_GEO = new THREE.TorusGeometry(0.052, 0.012, 5, 10);

/** A tied golden wheat sheaf standing on y = 0, centred on its origin. */
export function makeWheatSheaf(height: number, variant = 0): THREE.Group {
  const group = new THREE.Group();
  const safeHeight = Math.max(height, 0.001);
  const parity = Math.abs(variant) % 2;
  const stalkCount = 4 + parity;
  const phase = variant * 0.83;

  for (let s = 0; s < stalkCount; s++) {
    const angle = (s / stalkCount) * Math.PI * 2 + phase;
    const stalkHeight = safeHeight * (0.86 + (s % 3) * 0.07);
    const tiltX = Math.sin(angle) * 0.13;
    const tiltZ = Math.cos(angle) * 0.13;
    const axis = UP.clone().applyEuler(new THREE.Euler(tiltX, 0, tiltZ));
    const length = stalkHeight / Math.max(axis.y, 0.001);
    const baseX = Math.cos(angle) * 0.03;
    const baseZ = Math.sin(angle) * 0.03;
    const stalk = part(
      group, WHEAT_STALK_GEO, s % 2 === 0 ? WHEAT_GOLD : WHEAT_LIGHT,
      baseX + axis.x * length * 0.5, stalkHeight * 0.5, baseZ + axis.z * length * 0.5,
      tiltX, 0, tiltZ
    );
    stalk.scale.y = length;
    const headX = baseX + axis.x * length;
    const headZ = baseZ + axis.z * length;
    const head = part(
      group, WHEAT_HEAD_GEO, s % 3 === 0 ? WHEAT_DARK : WHEAT_GOLD,
      headX, stalkHeight + 0.01, headZ, 0, angle, Math.sin(angle) * 0.25
    );
    head.scale.set(0.72, 2.2, 0.72);
    part(
      group, WHEAT_AWN_GEO, WHEAT_LIGHT,
      headX + Math.sin(angle) * 0.015, stalkHeight + 0.12, headZ + Math.cos(angle) * 0.015,
      Math.sin(angle) * 0.35, angle, -Math.cos(angle) * 0.35
    );
  }
  const tieHeight = safeHeight * (0.38 + (Math.abs(variant) % 3) * 0.025);
  part(group, WHEAT_TIE_GEO, STRAW_DARK, 0, tieHeight, 0, Math.PI / 2);
  part(group, WHEAT_TIE_GEO, ROPE, 0, tieHeight + 0.012, 0, Math.PI / 2);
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
