import * as THREE from "three";
import { WOOD, WOOD_DARK, addBeam, standardMaterial } from "./buildings/BuildingParts";

const FIELD_SEGMENTS = 40;
const FIELD_LIFT = 0.045;
const FIELD_BORDER_GAP = 0.02;
const FIELD_BORDER_WIDTH = 0.14;
const FIELD_FURROW_RADII: readonly [number, number][] = [[0.4, 0.5], [0.85, 0.95], [1.3, 1.4]];
const FIELD_SOIL = standardMaterial(0x5a3a22, 0.98, 0.0);
const FIELD_FURROW = standardMaterial(0x2f1d10, 0.98, 0.0);
const FIELD_BORDER = standardMaterial(0xa86a36, 0.88, 0.02);
const FIELD_CLIP_GAP = 0.045;
const FENCE_POST_COUNT = 12;
const FENCE_OFFSET = 0.2;
const FENCE_POST_HEIGHT = 0.27;
const FENCE_POST_THICKNESS = 0.055;
const FENCE_RAIL_THICKNESS = 0.035;
const FENCE_GATE_HALF = 0.44;

export interface FarmFieldLike {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

interface FieldCenter {
  readonly x: number;
  readonly z: number;
}

interface FencePost {
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly topX: number;
  readonly topY: number;
  readonly topZ: number;
}

/** Distance along a ray from one field centre to the Voronoi border with its neighbours. */
function fieldRadiusLimit(
  fieldX: number, fieldZ: number, ux: number, uz: number,
  neighbors: readonly FieldCenter[]
): number {
  let limit = Infinity;
  for (let i = 0; i < neighbors.length; i++) {
    const dx = neighbors[i].x - fieldX;
    const dz = neighbors[i].z - fieldZ;
    const projection = ux * dx + uz * dz;
    if (projection <= 1e-5) continue;
    const candidate = (dx * dx + dz * dz) / (2 * projection);
    if (candidate < limit) limit = candidate;
  }
  return limit;
}

function terrainRing(
  inner: number, outer: number, lift: number, material: THREE.Material,
  fieldX: number, fieldZ: number, baseY: number,
  heightAt: (wx: number, wz: number) => number,
  neighbors: readonly FieldCenter[]
): THREE.Mesh {
  const geometry = inner <= 0
    ? new THREE.CircleGeometry(outer, FIELD_SEGMENTS)
    : new THREE.RingGeometry(inner, outer, FIELD_SEGMENTS, 1);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const localX = position.getX(i);
    const localZ = position.getZ(i);
    const localRadius = Math.hypot(localX, localZ);
    let clippedX = localX;
    let clippedZ = localZ;
    if (localRadius > 1e-5 && neighbors.length > 0) {
      const ux = localX / localRadius;
      const uz = localZ / localRadius;
      const limit = Math.max(0, fieldRadiusLimit(fieldX, fieldZ, ux, uz, neighbors) - FIELD_CLIP_GAP);
      const excess = Math.max(0, outer - limit);
      if (excess > 0) {
        const newRadius = Math.max(0, localRadius - excess);
        clippedX = ux * newRadius;
        clippedZ = uz * newRadius;
        position.setX(i, clippedX);
        position.setZ(i, clippedZ);
      }
    }
    const h = heightAt(fieldX + clippedX, fieldZ + clippedZ);
    const relative = (Number.isFinite(h) ? h : baseY) - baseY;
    position.setY(i, relative + lift);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(fieldX, baseY, fieldZ);
  mesh.receiveShadow = true;
  return mesh;
}

function fencePointAt(post: FencePost, fraction: number): THREE.Vector3 {
  return new THREE.Vector3(
    post.baseX + (post.topX - post.baseX) * fraction,
    post.baseY + (post.topY - post.baseY) * fraction,
    post.baseZ + (post.topZ - post.baseZ) * fraction
  );
}

function addFieldFence(
  parent: THREE.Object3D, field: FarmFieldLike,
  baseY: number, neighbors: readonly FieldCenter[],
  heightAt: (wx: number, wz: number) => number, gateX: number, gateZ: number
): void {
  const gateAngle = Math.atan2(gateZ - field.z, gateX - field.x);
  const desiredRadius = field.radius + FENCE_OFFSET;
  const posts: (FencePost | null)[] = [];
  for (let i = 0; i < FENCE_POST_COUNT; i++) {
    const angle = (i / FENCE_POST_COUNT) * Math.PI * 2;
    let gateDelta = angle - gateAngle;
    while (gateDelta > Math.PI) gateDelta -= Math.PI * 2;
    while (gateDelta < -Math.PI) gateDelta += Math.PI * 2;
    if (Math.abs(gateDelta) < FENCE_GATE_HALF) {
      posts.push(null);
      continue;
    }
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const allowed = fieldRadiusLimit(field.x, field.z, ux, uz, neighbors) - FIELD_CLIP_GAP - 0.02;
    const radius = Math.max(0.5, Math.min(desiredRadius, allowed));
    const wx = field.x + ux * radius;
    const wz = field.z + uz * radius;
    const sampled = heightAt(wx, wz);
    const ground = Number.isFinite(sampled) ? sampled : baseY;
    const baseHeight = FENCE_POST_HEIGHT + Math.sin(i * 2.1 + field.x) * 0.045;
    const baseYPost = ground + FIELD_LIFT;
    const leanX = Math.sin(i * 1.7 + field.z) * 0.035;
    const leanZ = Math.cos(i * 1.3 + field.x) * 0.035;
    const post: FencePost = {
      baseX: wx, baseY: baseYPost, baseZ: wz,
      topX: wx + leanX, topY: baseYPost + baseHeight, topZ: wz + leanZ
    };
    posts.push(post);
    addBeam(
      parent,
      new THREE.Vector3(post.baseX, post.baseY, post.baseZ),
      new THREE.Vector3(post.topX, post.topY, post.topZ),
      FENCE_POST_THICKNESS, i % 3 === 0 ? WOOD_DARK : WOOD
    );
  }
  for (let i = 0; i < posts.length; i++) {
    const a = posts[i];
    const b = posts[(i + 1) % posts.length];
    if (a === null || b === null) continue;
    addBeam(parent, fencePointAt(a, 0.5), fencePointAt(b, 0.5), FENCE_RAIL_THICKNESS + 0.006, WOOD);
    addBeam(parent, fencePointAt(a, 0.8), fencePointAt(b, 0.8), FENCE_RAIL_THICKNESS, WOOD_DARK);
  }
}

/** Adds circular soil beds, furrows and crooked fences for all fields of a farm. */
export function buildFarmFieldVisuals(
  parent: THREE.Object3D,
  fields: readonly FarmFieldLike[],
  centerX: number, centerZ: number,
  heightAt: (wx: number, wz: number) => number
): THREE.BufferGeometry[] {
  const geometries: THREE.BufferGeometry[] = [];
  const fieldCenters: FieldCenter[] = fields.map((field) => ({ x: field.x, z: field.z }));
  for (let f = 0; f < fields.length; f++) {
    const field = fields[f];
    const sampled = heightAt(field.x, field.z);
    const baseY = Number.isFinite(sampled) ? sampled : field.y - 0.5;
    const neighbors: FieldCenter[] = [];
    for (let j = 0; j < fieldCenters.length; j++) {
      if (j !== f) neighbors.push(fieldCenters[j]);
    }
    const group = new THREE.Group();
    const soil = terrainRing(
      0, field.radius, FIELD_LIFT, FIELD_SOIL,
      field.x, field.z, baseY, heightAt, neighbors
    );
    group.add(soil);
    geometries.push(soil.geometry);
    for (let r = 0; r < FIELD_FURROW_RADII.length; r++) {
      const ring = terrainRing(
        FIELD_FURROW_RADII[r][0], FIELD_FURROW_RADII[r][1],
        FIELD_LIFT + 0.008, FIELD_FURROW,
        field.x, field.z, baseY, heightAt, neighbors
      );
      group.add(ring);
      geometries.push(ring.geometry);
    }
    const border = terrainRing(
      field.radius + FIELD_BORDER_GAP, field.radius + FIELD_BORDER_GAP + FIELD_BORDER_WIDTH,
      FIELD_LIFT + 0.016, FIELD_BORDER,
      field.x, field.z, baseY, heightAt, neighbors
    );
    group.add(border);
    geometries.push(border.geometry);
    addFieldFence(group, field, baseY, neighbors, heightAt, centerX, centerZ);
    parent.add(group);
  }
  return geometries;
}

/** Disposes the geometries returned by buildFarmFieldVisuals. */
export function disposeFieldGeometries(geometries: readonly THREE.BufferGeometry[]): void {
  for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
}
