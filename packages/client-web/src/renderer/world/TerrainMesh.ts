import { HeightmapGrid, integerHash2, SurfaceType } from "@sandtide/core-sim";
import * as THREE from "three";
import { chunkColumns, chunkRows, CHUNK_SIZE } from "../ChunkGrid";
import { WorldSampler } from "./WorldSampler";

const COLORS: Record<number, THREE.Color> = {
  [SurfaceType.Seabed]: new THREE.Color(0x5f665b),
  [SurfaceType.WetSand]: new THREE.Color(0xb8a170),
  [SurfaceType.DrySand]: new THREE.Color(0xd8c18a),
  [SurfaceType.Grass]: new THREE.Color(0x6f9848)
};

/**
 * Builds the static chunked base heightmap surface (sand, seabed, grass).
 * Rock cells are excluded and rendered by RockTerrain; terrain never changes.
 */
export class TerrainMesh {
  public readonly group = new THREE.Group();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly color = new THREE.Color();
  private readonly tmp = new THREE.Color();

  public constructor(
    private readonly sampler: WorldSampler,
    private readonly grid: HeightmapGrid
  ) {
    this.group.name = "heightmap-terrain";
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0
    });
    const cols = chunkColumns(grid.width);
    const rows = chunkRows(grid.depth);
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
    const W = this.grid.width;
    const cols = x1 - x0 + 2;
    const rows = z1 - z0 + 2;
    const positions = new Float32Array(cols * rows * 3);
    const normals = new Float32Array(cols * rows * 3);
    const colors = new Float32Array(cols * rows * 3);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const cx = x0 + i;
        const cz = z0 + j;
        const at = (i + j * cols) * 3;
        positions[at] = cx - 0.5;
        positions[at + 1] = this.sampler.baseCornerHeight(cx, cz);
        positions[at + 2] = cz - 0.5;
        const hl = this.sampler.baseCornerHeight(cx - 1, cz);
        const hr = this.sampler.baseCornerHeight(cx + 1, cz);
        const hd = this.sampler.baseCornerHeight(cx, cz - 1);
        const hu = this.sampler.baseCornerHeight(cx, cz + 1);
        const nx = hl - hr;
        const nz = hd - hu;
        const ny = 2;
        const len = Math.hypot(nx, ny, nz) || 1;
        normals[at] = nx / len;
        normals[at + 1] = ny / len;
        normals[at + 2] = nz / len;
        this.vertexColor(cx, cz, this.color);
        colors[at] = this.color.r;
        colors[at + 1] = this.color.g;
        colors[at + 2] = this.color.b;
      }
    }
    const indices: number[] = [];
    for (let j = 0; j + 1 < rows; j++) {
      for (let i = 0; i + 1 < cols; i++) {
        const cellX = x0 + i;
        const cellZ = z0 + j;
        if (this.grid.surface[cellX + cellZ * W] === SurfaceType.Rock) continue;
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

  private vertexColor(cx: number, cz: number, out: THREE.Color): void {
    const W = this.grid.width;
    const D = this.grid.depth;
    out.setRGB(0, 0, 0);
    let count = 0;
    for (let dz = -1; dz <= 0; dz++) {
      const z = cz + dz;
      if (z < 0 || z >= D) continue;
      for (let dx = -1; dx <= 0; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= W) continue;
        const surface = this.grid.surface[x + z * W] as SurfaceType;
        if (surface === SurfaceType.Rock) continue;
        const base = COLORS[surface];
        if (base === undefined) continue;
        const variation = 0.92 + 0.16 * integerHash2(x, z, 7);
        this.tmp.copy(base).multiplyScalar(variation);
        out.r += this.tmp.r;
        out.g += this.tmp.g;
        out.b += this.tmp.b;
        count++;
      }
    }
    if (count > 0) out.multiplyScalar(1 / count);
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
