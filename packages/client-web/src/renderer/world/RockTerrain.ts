import { HeightmapGrid } from "@sandtide/core-sim";
import * as THREE from "three";
import { chunkColumns, chunkRows } from "../ChunkGrid";
import { buildRockChunk } from "./RockChunkBuilder";
import { RockField } from "./RockField";
import { RockMaterial } from "./RockMaterial";
import type { WorldSampler } from "./WorldSampler";

/**
 * Static chunked rock layer built from the immutable heightmap. Flat rock
 * terraces stay at their exact logical height; high cliff cores get the
 * sculpted, layered silhouette rendered with the procedural rock material.
 */
export class RockTerrain {
  public readonly group = new THREE.Group();
  private readonly rockMaterial = new RockMaterial();
  private readonly meshes: THREE.Mesh[] = [];

  public constructor(grid: HeightmapGrid, sampler: WorldSampler) {
    this.group.name = "rock-terrain";
    const field = new RockField(grid, sampler);
    const cols = chunkColumns(grid.width);
    const rows = chunkRows(grid.depth);
    for (let cz = 0; cz < rows; cz++) {
      for (let cx = 0; cx < cols; cx++) {
        const geo = buildRockChunk(field, cx, cz);
        if (geo === null) continue;
        const mesh = new THREE.Mesh(geo, this.rockMaterial.material);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.group.add(mesh);
        this.meshes.push(mesh);
      }
    }
  }

  public get pickTargets(): THREE.Object3D[] {
    return this.meshes;
  }

  public dispose(): void {
    for (let i = 0; i < this.meshes.length; i++) {
      const mesh = this.meshes[i];
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes.length = 0;
    this.rockMaterial.dispose();
    this.group.removeFromParent();
  }
}
