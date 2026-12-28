import { BlockType, RoadGraph, RoadPlan } from "@sandtide/core-sim";
import * as THREE from "three";

const SAMPLES_PER_CELL = 5; // 0.2 cells between curve samples
const LIFT = 0.025;
const WIDTH_CELLS = 0.48;
const CROSS_COLUMNS = 5;
const DISC_SEGMENTS = 16;
const DISC_RADIUS = 0.36;
const GRASS_COLOR = new THREE.Color(0x8c7456);
const SAND_COLOR = new THREE.Color(0xb89c72);
const VALID_PREVIEW = new THREE.Color(0x4ade80);
const INVALID_PREVIEW = new THREE.Color(0xef4444);

export type RoadHeightSampler = (wx: number, wz: number) => number;

export interface RoadGridSource {
  width: number;
  depth: number;
  height: number;
  blockType: Uint8Array;
  getIndex(x: number, y: number, z: number): number;
}

interface Buffers {
  positions: number[];
  colors: number[];
  alphas: number[];
  indices: number[];
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function noise(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function surfaceColor(grid: RoadGridSource, wx: number, wz: number): THREE.Color {
  const cx = Math.round(wx);
  const cz = Math.round(wz);
  if (cx < 0 || cz < 0 || cx >= grid.width || cz >= grid.depth) return GRASS_COLOR;
  let top = 0;
  for (let y = grid.height - 1; y > 0; y--) {
    const b = grid.blockType[grid.getIndex(cx, y, cz)] as BlockType;
    if (b !== BlockType.Air && b !== BlockType.SluiceOpen && b !== BlockType.SluiceClosed) {
      top = b;
      break;
    }
  }
  return top === BlockType.DrySand || top === BlockType.WetSand ? SAND_COLOR : GRASS_COLOR;
}

function height(heightAt: RoadHeightSampler, wx: number, wz: number): number {
  const h = heightAt(wx, wz);
  return Number.isFinite(h) ? h : 0;
}

function appendRibbon(
  buffers: Buffers, points: readonly { x: number; z: number }[], width: number,
  grid: RoadGridSource, heightAt: RoadHeightSampler, fixedColor: THREE.Color | null
): void {
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, "catmullrom", 0.5
  );
  const count = Math.max(2, Math.ceil(curve.getLength() * SAMPLES_PER_CELL) + 1);
  const samples = curve.getSpacedPoints(count - 1);
  const base = buffers.positions.length / 3;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const baseColor = fixedColor ?? surfaceColor(grid, p.x, p.z);
    const variation = 0.88 + 0.18 * noise(Math.floor(p.x * 4), Math.floor(p.z * 4));
    for (let c = 0; c < CROSS_COLUMNS; c++) {
      const u = c / (CROSS_COLUMNS - 1);
      const lateral = (u - 0.5) * width;
      const wx = p.x + nx * lateral;
      const wz = p.z + nz * lateral;
      buffers.positions.push(wx, height(heightAt, wx, wz) + LIFT, wz);
      const edgeFade = smoothstep(0, 0.32, u) * (1 - smoothstep(0.68, 1, u));
      const waviness = 0.84 + 0.16 * noise(Math.floor(wx * 3), Math.floor(wz * 3));
      buffers.colors.push(baseColor.r * variation, baseColor.g * variation, baseColor.b * variation);
      buffers.alphas.push(edgeFade * waviness);
    }
  }
  for (let i = 0; i + 1 < samples.length; i++) {
    for (let c = 0; c + 1 < CROSS_COLUMNS; c++) {
      const a = base + i * CROSS_COLUMNS + c;
      const b = a + 1;
      const d = a + CROSS_COLUMNS;
      const e = d + 1;
      buffers.indices.push(a, b, d, b, e, d);
    }
  }
}

function appendDisc(
  buffers: Buffers, wx: number, wz: number, grid: RoadGridSource,
  heightAt: RoadHeightSampler, fixedColor: THREE.Color | null
): void {
  const base = buffers.positions.length / 3;
  const color = fixedColor ?? surfaceColor(grid, wx, wz);
  const push = (x: number, z: number, alpha: number): void => {
    buffers.positions.push(x, height(heightAt, x, z) + LIFT, z);
    buffers.colors.push(color.r, color.g, color.b);
    buffers.alphas.push(alpha);
  };
  push(wx, wz, 1);
  for (let r = 0; r < 2; r++) {
    const radius = DISC_RADIUS * (r === 0 ? 0.55 : 1);
    for (let s = 0; s < DISC_SEGMENTS; s++) {
      const angle = (s / DISC_SEGMENTS) * Math.PI * 2;
      const x = wx + Math.cos(angle) * radius;
      const z = wz + Math.sin(angle) * radius;
      const variation = 0.9 + 0.1 * noise(Math.floor(x * 4), Math.floor(z * 4));
      push(x, z, r === 0 ? variation : 0);
    }
  }
  for (let s = 0; s < DISC_SEGMENTS; s++) {
    const s1 = (s + 1) % DISC_SEGMENTS;
    const inner = base + 1 + s;
    const innerNext = base + 1 + s1;
    const outer = base + 1 + DISC_SEGMENTS + s;
    const outerNext = base + 1 + DISC_SEGMENTS + s1;
    buffers.indices.push(base, innerNext, inner);
    buffers.indices.push(inner, innerNext, outer, innerNext, outerNext, outer);
  }
}

function toGeometry(buffers: Buffers): THREE.BufferGeometry | null {
  if (buffers.positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(buffers.positions, 3));
  const normals: number[] = [];
  for (let i = 0; i < buffers.positions.length / 3; i++) normals.push(0, 1, 0);
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(buffers.colors, 3));
  geometry.setAttribute("aAlpha", new THREE.Float32BufferAttribute(buffers.alphas, 1));
  geometry.setIndex(buffers.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Smooth packed-earth ribbons over RoadGraph edges, junction pads and road preview. */
export class RoadRibbonMesher {
  private readonly group = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly previewMaterial: THREE.MeshBasicMaterial;
  private roadMesh: THREE.Mesh | null = null;
  private previewMesh: THREE.Mesh | null = null;
  private lastVersion = -1;

  constructor(private readonly scene: THREE.Scene) {
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, roughness: 0.94, metalness: 0,
      transparent: true, depthWrite: false, polygonOffset: true,
      polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide
    });
    this.material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float aAlpha;\nvarying float vRoadAlpha;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoadAlpha = aAlpha;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vRoadAlpha;")
        .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= vRoadAlpha;");
    };
    this.material.customProgramCacheKey = () => "road-ribbon-v1";
    this.previewMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.55,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      side: THREE.DoubleSide
    });
    this.scene.add(this.group);
  }

  public rebuild(roads: RoadGraph, grid: RoadGridSource, heightAt: RoadHeightSampler): void {
    this.disposeRoadMesh();
    this.lastVersion = roads.version;
    const buffers: Buffers = { positions: [], colors: [], alphas: [], indices: [] };
    const edges = roads.getEdges();
    for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      if (edge.broken || !edge.isValid) continue;
      appendRibbon(
        buffers, edge.waypoints.map((p) => ({ x: p.x / 10, z: p.z / 10 })),
        WIDTH_CELLS, grid, heightAt, null
      );
    }
    const nodes = roads.getNodes();
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const active = edges.some((e) => !e.broken && e.isValid && (e.fromId === node.id || e.toId === node.id));
      if (active) appendDisc(buffers, node.x / 10, node.z / 10, grid, heightAt, null);
    }
    const geometry = toGeometry(buffers);
    if (geometry === null) return;
    this.roadMesh = new THREE.Mesh(geometry, this.material);
    this.roadMesh.renderOrder = 1;
    this.roadMesh.frustumCulled = false;
    this.group.add(this.roadMesh);
  }

  public setPreview(plan: RoadPlan | null, grid: RoadGridSource, heightAt: RoadHeightSampler): void {
    this.clearPreview();
    if (plan === null) return;
    const buffers: Buffers = { positions: [], colors: [], alphas: [], indices: [] };
    appendRibbon(
      buffers, plan.waypoints.map((p) => ({ x: p.x / 10, z: p.z / 10 })),
      WIDTH_CELLS, grid, heightAt, plan.isValid ? VALID_PREVIEW : INVALID_PREVIEW
    );
    const geometry = toGeometry(buffers);
    if (geometry === null) return;
    this.previewMesh = new THREE.Mesh(geometry, this.previewMaterial);
    this.previewMesh.renderOrder = 3;
    this.previewMesh.frustumCulled = false;
    this.group.add(this.previewMesh);
  }

  public get version(): number { return this.lastVersion; }

  private clearPreview(): void {
    if (this.previewMesh === null) return;
    this.group.remove(this.previewMesh);
    this.previewMesh.geometry.dispose();
    this.previewMesh = null;
  }

  private disposeRoadMesh(): void {
    if (this.roadMesh === null) return;
    this.group.remove(this.roadMesh);
    this.roadMesh.geometry.dispose();
    this.roadMesh = null;
  }

  public dispose(): void {
    this.clearPreview();
    this.disposeRoadMesh();
    this.scene.remove(this.group);
    this.material.dispose();
    this.previewMaterial.dispose();
  }
}
