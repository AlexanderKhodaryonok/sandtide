import * as THREE from "three";

export interface PathNode {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dist: number;
}

export interface BuiltPath {
  readonly nodes: PathNode[];
  readonly total: number;
}

export interface PathSample {
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function localToWorldX(centerX: number, yaw: number, lx: number, lz: number): number {
  return centerX + Math.cos(yaw) * lx + Math.sin(yaw) * lz;
}

export function localToWorldZ(centerZ: number, yaw: number, lx: number, lz: number): number {
  return centerZ - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
}

export function worldToLocalX(dx: number, dz: number, yaw: number): number {
  return Math.cos(yaw) * dx - Math.sin(yaw) * dz;
}

export function worldToLocalZ(dx: number, dz: number, yaw: number): number {
  return Math.sin(yaw) * dx + Math.cos(yaw) * dz;
}

export function groundAt(
  heightAt: (wx: number, wz: number) => number,
  fallbackY: number,
  wx: number, wz: number
): number {
  const sampled = heightAt(wx, wz);
  return Number.isFinite(sampled) ? sampled : fallbackY;
}

export function samplePath(
  path: BuiltPath, distance: number, out: PathSample, reverse: boolean
): void {
  const target = Math.min(path.total, Math.max(0, distance));
  let index = 0;
  while (index < path.nodes.length - 2 && path.nodes[index + 1].dist < target) index++;
  const a = path.nodes[index];
  const b = path.nodes[Math.min(index + 1, path.nodes.length - 1)];
  const length = b.dist - a.dist || 1;
  const t = clamp01((target - a.dist) / length);
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  const direction = reverse ? -1 : 1;
  out.dirX = ((b.x - a.x) / length) * direction;
  out.dirZ = ((b.z - a.z) / length) * direction;
}

/** Creates a unit mesh that stays out of the cached building shadow map. */
export function makeWorkerMesh(
  geometry: THREE.BufferGeometry, material: THREE.Material
): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = false;
  result.receiveShadow = false;
  return result;
}
