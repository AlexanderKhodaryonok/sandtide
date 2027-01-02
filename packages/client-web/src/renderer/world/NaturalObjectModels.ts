import { integerHash2, NaturalObjectType } from "@sandtide/core-sim";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const FULL_TURN = Math.PI * 2;
const LEAF_COUNT = 8;

export interface NaturalObjectModelPart {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshStandardMaterial;
}

export interface NaturalObjectModel {
  readonly parts: readonly NaturalObjectModelPart[];
}

interface ChunkSpec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  readonly rx: number;
  readonly ry: number;
  readonly rz: number;
}

function mergeParts(
  parts: THREE.BufferGeometry[], errorMessage: string
): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i++) parts[i].dispose();
  if (merged === null) throw new Error(errorMessage);
  return merged;
}

function createPalmTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, 0.42, 0.03),
    new THREE.Vector3(0.22, 0.86, 0.05),
    new THREE.Vector3(0.34, 1.24, 0.02)
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.072, 6, false);
}

function createLeafGeometry(length: number, width: number, droop: number): THREE.BufferGeometry {
  const stations = 5;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const x = t * length;
    const y = -droop * t * t;
    const halfWidth = width * Math.sin(Math.PI * (0.15 + 0.85 * t));
    positions.push(x, y, -halfWidth, x, y, halfWidth);
    if (i < stations) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createPalmCrownGeometry(): THREE.BufferGeometry {
  const leaf = createLeafGeometry(0.95, 0.16, 0.3);
  const crown = new THREE.Vector3(0.34, 1.24, 0.02);
  const leaves: THREE.BufferGeometry[] = [];
  for (let i = 0; i < LEAF_COUNT; i++) {
    const frond = leaf.clone();
    frond.rotateZ(i % 2 === 0 ? -0.18 : -0.34);
    frond.rotateY((i * FULL_TURN) / LEAF_COUNT + (i % 2) * 0.18);
    frond.translate(crown.x, crown.y, crown.z);
    leaves.push(frond);
  }
  leaf.dispose();
  return mergeParts(leaves, "Could not build palm crown geometry");
}

function createForestTrunkGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.04, 0.5, 0.02),
    new THREE.Vector3(0.09, 1.05, 0.0)
  ]);
  return new THREE.TubeGeometry(curve, 6, 0.09, 6, false);
}

function createForestCanopyGeometry(): THREE.BufferGeometry {
  const blob = new THREE.IcosahedronGeometry(0.42, 1);
  const specs = [
    { x: 0, y: 1.5, z: 0, sx: 1.45, sy: 1.0, sz: 1.35 },
    { x: 0.38, y: 1.32, z: 0.08, sx: 0.95, sy: 0.8, sz: 0.9 },
    { x: -0.36, y: 1.36, z: 0.14, sx: 1.0, sy: 0.85, sz: 0.95 },
    { x: 0.04, y: 1.34, z: -0.38, sx: 0.95, sy: 0.8, sz: 0.9 },
    { x: -0.06, y: 1.66, z: 0.06, sx: 0.95, sy: 0.85, sz: 0.95 }
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const part = blob.clone();
    part.scale(s.sx, s.sy, s.sz);
    part.translate(s.x, s.y, s.z);
    parts.push(part);
  }
  blob.dispose();
  return mergeParts(parts, "Could not build forest canopy geometry");
}

function chiselGeometry(geometry: THREE.BufferGeometry, seed: number): void {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.round(pos.getX(i) * 50);
    const y = Math.round(pos.getY(i) * 50);
    const z = Math.round(pos.getZ(i) * 50);
    const chisel = 0.82 + integerHash2(x ^ y, y ^ z, seed) * 0.36;
    pos.setXYZ(i, pos.getX(i) * chisel, pos.getY(i) * chisel, pos.getZ(i) * chisel);
  }
}

function createBoulderGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(0.55, 0);
  chiselGeometry(geometry, 53);
  geometry.scale(1.05, 0.78, 0.95);
  geometry.translate(0, 0.36, 0);
  geometry.computeVertexNormals();
  return geometry;
}

function createGraniteDepositGeometry(): THREE.BufferGeometry {
  const blob = new THREE.IcosahedronGeometry(0.34, 0);
  const specs = [
    { x: 0, y: 0.18, z: 0, sx: 1.2, sy: 0.62, sz: 1.0, ry: 0.25 },
    { x: 0.27, y: 0.12, z: 0.15, sx: 0.72, sy: 0.45, sz: 0.68, ry: 1.1 },
    { x: -0.2, y: 0.11, z: -0.18, sx: 0.6, sy: 0.4, sz: 0.72, ry: 2.2 }
  ];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const part = blob.clone();
    part.scale(s.sx, s.sy, s.sz);
    part.rotateY(s.ry);
    part.translate(s.x, s.y, s.z);
    parts.push(part);
  }
  blob.dispose();
  const merged = mergeParts(parts, "Could not build granite deposit geometry");
  merged.computeVertexNormals();
  return merged;
}

function createChunkedGeometry(
  radius: number, seedBase: number, specs: readonly ChunkSpec[]
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const part = new THREE.IcosahedronGeometry(radius, 0);
    chiselGeometry(part, seedBase + i * 37);
    part.scale(s.sx, s.sy, s.sz);
    part.rotateX(s.rx);
    part.rotateY(s.ry);
    part.rotateZ(s.rz);
    part.translate(s.x, s.y, s.z);
    part.computeVertexNormals();
    parts.push(part);
  }
  return mergeParts(parts, "Could not build ore vein geometry");
}

function createOreHostGeometry(): THREE.BufferGeometry {
  return createChunkedGeometry(0.34, 211, [
    { x: 0, y: 0.18, z: 0, sx: 1.22, sy: 0.66, sz: 1.0, rx: 0, ry: 0.25, rz: 0 },
    { x: 0.27, y: 0.13, z: 0.14, sx: 0.76, sy: 0.48, sz: 0.72, rx: 0, ry: 1.1, rz: 0 },
    { x: -0.23, y: 0.12, z: -0.13, sx: 0.7, sy: 0.44, sz: 0.76, rx: 0, ry: 2.3, rz: 0 },
    { x: 0.03, y: 0.11, z: 0.25, sx: 0.64, sy: 0.4, sz: 0.54, rx: 0, ry: 0.7, rz: 0 }
  ]);
}

function createOreRustGeometry(): THREE.BufferGeometry {
  return createChunkedGeometry(0.24, 307, [
    { x: 0.04, y: 0.36, z: 0.04, sx: 0.72, sy: 1.0, sz: 0.64, rx: 0.25, ry: 0.4, rz: 0.35 },
    { x: 0.2, y: 0.28, z: 0.13, sx: 0.5, sy: 0.65, sz: 0.48, rx: -0.35, ry: 1.3, rz: 0.2 },
    { x: -0.2, y: 0.27, z: -0.09, sx: 0.55, sy: 0.72, sz: 0.5, rx: 0.2, ry: 2.2, rz: -0.4 }
  ]);
}

function createOreDarkGeometry(): THREE.BufferGeometry {
  return createChunkedGeometry(0.24, 401, [
    { x: -0.06, y: 0.31, z: 0.18, sx: 0.48, sy: 0.6, sz: 0.45, rx: 0.45, ry: 0.8, rz: 0.15 },
    { x: 0.13, y: 0.24, z: -0.19, sx: 0.54, sy: 0.64, sz: 0.46, rx: -0.2, ry: 2.6, rz: 0.4 }
  ]);
}

function standardMaterial(
  color: number, roughness: number, metalness: number,
  flatShading = false, doubleSided = false
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color, roughness, metalness, flatShading,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
}

export function createNaturalObjectModels(): Map<NaturalObjectType, NaturalObjectModel> {
  const models = new Map<NaturalObjectType, NaturalObjectModel>();

  models.set(NaturalObjectType.PalmTree, {
    parts: [
      {
        geometry: createPalmTrunkGeometry(),
        material: standardMaterial(0x8a5a2b, 0.9, 0)
      },
      {
        geometry: createPalmCrownGeometry(),
        material: standardMaterial(0x2f7d32, 0.82, 0, false, true)
      }
    ]
  });

  models.set(NaturalObjectType.ForestTree, {
    parts: [
      {
        geometry: createForestTrunkGeometry(),
        material: standardMaterial(0x6d4c33, 0.9, 0)
      },
      {
        geometry: createForestCanopyGeometry(),
        material: standardMaterial(0x3f8f3a, 0.86, 0, true)
      }
    ]
  });

  models.set(NaturalObjectType.Boulder, {
    parts: [
      {
        geometry: createBoulderGeometry(),
        material: standardMaterial(0x6b7280, 0.95, 0.02, true)
      }
    ]
  });

  models.set(NaturalObjectType.OreVein, {
    parts: [
      {
        geometry: createOreHostGeometry(),
        material: standardMaterial(0x585046, 0.95, 0.02, true)
      },
      {
        geometry: createOreRustGeometry(),
        material: standardMaterial(0xb45309, 0.9, 0.12, true)
      },
      {
        geometry: createOreDarkGeometry(),
        material: standardMaterial(0x7c2d12, 0.94, 0.08, true)
      }
    ]
  });

  models.set(NaturalObjectType.GraniteDeposit, {
    parts: [
      {
        geometry: createGraniteDepositGeometry(),
        material: standardMaterial(0xaba69c, 0.96, 0.02, true)
      }
    ]
  });

  return models;
}

export function disposeNaturalObjectModels(
  models: Map<NaturalObjectType, NaturalObjectModel>
): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  for (const model of models.values()) {
    for (let i = 0; i < model.parts.length; i++) {
      geometries.add(model.parts[i].geometry);
      materials.add(model.parts[i].material);
    }
  }
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  models.clear();
}
