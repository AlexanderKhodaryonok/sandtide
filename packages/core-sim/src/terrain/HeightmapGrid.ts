/** Surface material of a heightmap cell. Cliffs are height differences, not a surface. */
export enum SurfaceType {
  Seabed = 0,
  WetSand = 1,
  DrySand = 2,
  Grass = 3,
  Rock = 4
}

/**
 * Immutable 2.5D terrain snapshot: one integer elevation tier and one surface
 * enum per cell, plus the static sea mask and fixed sea level.
 */
export class HeightmapGrid {
  public readonly width: number;
  public readonly depth: number;
  public readonly totalCells: number;
  public readonly seaLevel: number;
  public readonly elevation: Uint8Array;
  public readonly surface: Uint8Array;
  public readonly seaMask: Uint8Array;

  constructor(
    width: number,
    depth: number,
    seaLevel: number,
    elevation: Uint8Array,
    surface: Uint8Array,
    seaMask: Uint8Array
  ) {
    const totalCells = width * depth;
    if (
      width <= 0 || depth <= 0 ||
      elevation.length !== totalCells ||
      surface.length !== totalCells ||
      seaMask.length !== totalCells
    ) {
      throw new Error("HeightmapGrid arrays must match width * depth");
    }
    this.width = width;
    this.depth = depth;
    this.totalCells = totalCells;
    this.seaLevel = seaLevel;
    this.elevation = elevation;
    this.surface = surface;
    this.seaMask = seaMask;
  }

  public getFlatIndex(x: number, z: number): number {
    return x + z * this.width;
  }
}
