import { integerHash2, SurfaceType } from "@sandtide/core-sim";
import * as THREE from "three";
import { WorldSampler } from "./WorldSampler";

const CHUNK_SIZE = 32;
const SNOW_LINE = 9.5;

const COLORS: Record<number, THREE.Color> = {
  [SurfaceType.Seabed]: new THREE.Color(0x5f665b),
  [SurfaceType.WetSand]: new THREE.Color(0xb8a170),
  [SurfaceType.DrySand]: new THREE.Color(0xd8c18a),
  [SurfaceType.Grass]: new THREE.Color(0x6f9848),
  [SurfaceType.Rock]: new THREE.Color(0x8a8379)
};
const CLIFF_COLOR = new THREE.Color(0x716d68);
const SNOW_COLOR = new THREE.Color(0xf0f5f7);
const DARK_ROCK = new THREE.Color(0x59544f);

/** Builds the static chunked heightmap surface. Terrain never changes after generation. */
export class TerrainMesh {
  public readonly group = new THREE.Group();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly color = new THREE.Color();
  private readonly tmp = new THREE.Color();

  public constructor(private readonly sampler: WorldSampler, private readonly grid: { width: number; depth: number; surface: Uint8Array; elevation: Uint8Array }) {
    this.group.name = "heightmap-terrain";
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0
    });
    const cols = Math.ceil(grid.width / CHUNK_SIZE);
    const rows = Math.ceil(grid.depth / CHUNK_SIZE);
    for (let cz = 0; cz < rows; cz++) {
      for (let cx = 0; cx < cols; cx++) {
        const x0 = cx * CHUNK_SIZE;
        const z0 = cz * CHUNK_SIZE;
        const x1 = Math.min(grid.width - 1, x0 + CHUNK_SIZE - 1);
        const z1 = Math.min(grid.depth - 1, z0 + CHUNK_SIZE - 1);
        this.meshes.push(this.buildChunk(x0, z0, x1, z1));
      }
    }
  }

  private buildChunk(x0: number, z0: number, x1: number, z1: number): THREE.Mesh {
    const cols = x1 - x0 + 2;
    const rows = z1 - z0 + 2;
    const positions = new Float32Array(cols * rows * 3);
    const normals = new Float32Array(cols * rows * 3);
    const colors = new Float32Array(cols * rows * 3);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const cx = x0 + i;
        const cz = z0 + j;
        const x = cx - 0.5;
        const z = cz - 0.5;
        const h = this.sampler.cornerHeight(cx, cz);
        const at = (i + j * cols) * 3;
        positions[at] = x;
        positions[at + 1] = h;
        positions[at + 2] = z;
        const hl = this.sampler.cornerHeight(cx - 1, cz);
        const hr = this.sampler.cornerHeight(cx + 1, cz);
        const hd = this.sampler.cornerHeight(cx, cz - 1);
        const hu = this.sampler.cornerHeight(cx, cz + 1);
        const nx = hl - hr;
        const nz = hd - hu;
        const ny = 2;
        const len = Math.hypot(nx, ny, nz) || 1;
        normals[at] = nx / len;
        normals[at + 1] = ny / len;
        normals[at + 2] = nz / len;
        const slope = Math.max(Math.abs(hr - hl), Math.abs(hu - hd)) * 0.5;
        this.vertexColor(cx, cz, h, slope, this.color);
        colors[at] = this.color.r;
        colors[at + 1] = this.color.g;
        colors[at + 2] = this.color.b;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        const a = i + j * cols;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.group.add(mesh);
    return mesh;
  }

  private vertexColor(cx: number, cz: number, h: number, slope: number, out: THREE.Color): void {
    const x = Math.max(0, Math.min(this.grid.width - 1, cx));
    const z = Math.max(0, Math.min(this.grid.depth - 1, cz));
    const flat = x + z * this.grid.width;
    const surface = this.grid.surface[flat] as SurfaceType;
    const base = COLORS[surface] ?? COLORS[SurfaceType.Rock];
    out.copy(base);
    const variation = 0.92 + 0.16 * integerHash2(cx, cz, 7);
    out.multiplyScalar(variation);
    if (slope > 1.15) {
      const cliff = Math.min(1, (slope - 1.15) / 1.6);
      this.tmp.copy(CLIFF_COLOR).multiplyScalar(0.85 + 0.24 * integerHash2(cx, cz, 19));
      out.lerp(this.tmp, cliff * 0.9);
      if (h > SNOW_LINE * 0.72) {
        out.lerp(DARK_ROCK, cliff * 0.18);
      }
    }
    if (h > SNOW_LINE) {
      const snow = Math.min(1, (h - SNOW_LINE) / 2.5);
      this.tmp.copy(SNOW_COLOR).multiplyScalar(0.94 + 0.08 * integerHash2(cx, cz, 31));
      out.lerp(this.tmp, snow * 0.88);
    } else if (h > SNOW_LINE - 2.5 && surface === SurfaceType.Rock) {
      out.lerp(SNOW_COLOR, 0.14);
    }
  }

  public get pickTargets(): THREE.Object3D[] {
    return this.meshes;
  }

  public dispose(): void {
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i];
      mesh.geometry.dispose();
    }
    this.material.dispose();
    this.group.removeFromParent();
  }
}
