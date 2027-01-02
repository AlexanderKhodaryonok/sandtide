import { HeightmapGrid, SurfaceType } from "./HeightmapGrid";
import { HEIGHTMAP } from "./TerrainConfig";

/**
 * Max minus min elevation over a rectangular footprint, or -1 when the footprint
 * is invalid or leaves the grid.
 */
export function footprintMaxDelta(
  width: number,
  depth: number,
  elevation: Uint8Array,
  x: number,
  z: number,
  footprintWidth: number,
  footprintDepth: number
): number {
  if (
    footprintWidth <= 0 || footprintDepth <= 0 ||
    x < 0 || z < 0 ||
    x + footprintWidth > width || z + footprintDepth > depth
  ) {
    return -1;
  }
  let min = 255;
  let max = 0;
  for (let dz = 0; dz < footprintDepth; dz++) {
    for (let dx = 0; dx < footprintWidth; dx++) {
      const value = elevation[x + dx + (z + dz) * width];
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }
  return max - min;
}

/** Read-only queries over an immutable heightmap. */
export class TerrainQuery {
  private readonly grid: HeightmapGrid;

  constructor(grid: HeightmapGrid) {
    this.grid = grid;
  }

  public inBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < this.grid.width && z < this.grid.depth;
  }

  public elevationAt(x: number, z: number): number {
    if (!this.inBounds(x, z)) throw new Error(`Out of bounds heightmap cell ${x},${z}`);
    return this.grid.elevation[this.grid.getFlatIndex(x, z)];
  }

  public surfaceAt(x: number, z: number): SurfaceType {
    if (!this.inBounds(x, z)) throw new Error(`Out of bounds heightmap cell ${x},${z}`);
    return this.grid.surface[this.grid.getFlatIndex(x, z)] as SurfaceType;
  }

  public isSea(x: number, z: number): boolean {
    return this.inBounds(x, z) && this.grid.seaMask[this.grid.getFlatIndex(x, z)] === 1;
  }

  public isLand(x: number, z: number): boolean {
    return this.inBounds(x, z) && this.grid.seaMask[this.grid.getFlatIndex(x, z)] === 0;
  }

  public maxFootprintDelta(
    x: number, z: number, footprintWidth: number, footprintDepth: number
  ): number {
    return footprintMaxDelta(
      this.grid.width, this.grid.depth, this.grid.elevation,
      x, z, footprintWidth, footprintDepth
    );
  }

  public isFootprintFlat(
    x: number, z: number, footprintWidth: number, footprintDepth: number,
    maxDelta: number = HEIGHTMAP.maxFlatDelta
  ): boolean {
    const delta = this.maxFootprintDelta(x, z, footprintWidth, footprintDepth);
    return delta >= 0 && delta <= maxDelta;
  }

  public isFootprintLand(
    x: number, z: number, footprintWidth: number, footprintDepth: number
  ): boolean {
    if (
      footprintWidth <= 0 || footprintDepth <= 0 ||
      x < 0 || z < 0 ||
      x + footprintWidth > this.grid.width || z + footprintDepth > this.grid.depth
    ) {
      return false;
    }
    for (let dz = 0; dz < footprintDepth; dz++) {
      for (let dx = 0; dx < footprintWidth; dx++) {
        if (this.grid.seaMask[this.grid.getFlatIndex(x + dx, z + dz)] !== 0) return false;
      }
    }
    return true;
  }
}
