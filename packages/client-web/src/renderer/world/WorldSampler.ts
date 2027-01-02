import { HeightmapGrid } from "@sandtide/core-sim";

/**
 * Client-side vertical mapping of the heightmap. Cell centres sit on integer x/z
 * coordinates. Terrain heights are sampled from corner vertices shared by four
 * cells, so a one-tier difference becomes a slope while a large jump is a cliff.
 */
export class WorldSampler {
  private readonly stride: number;
  private readonly corners: Float32Array;
  private readonly sea: number;
  public readonly width: number;
  public readonly depth: number;

  public constructor(private readonly grid: HeightmapGrid) {
    this.width = grid.width;
    this.depth = grid.depth;
    this.stride = grid.width + 1;
    this.sea = grid.seaLevel;
    this.corners = new Float32Array(this.stride * (grid.depth + 1));
    for (let cz = 0; cz <= grid.depth; cz++) {
      for (let cx = 0; cx <= grid.width; cx++) {
        let sum = 0;
        let count = 0;
        for (let dz = -1; dz <= 0; dz++) {
          for (let dx = -1; dx <= 0; dx++) {
            const x = cx + dx;
            const z = cz + dz;
            if (x < 0 || z < 0 || x >= grid.width || z >= grid.depth) continue;
            sum += grid.elevation[x + z * grid.width];
            count++;
          }
        }
        this.corners[cx + cz * this.stride] = count > 0 ? sum / count : 0;
      }
    }
  }

  public get seaLevel(): number { return this.sea; }
  public get cornerStride(): number { return this.stride; }

  public cornerHeight(cx: number, cz: number): number {
    const x = Math.max(0, Math.min(this.grid.width, cx));
    const z = Math.max(0, Math.min(this.grid.depth, cz));
    return this.corners[x + z * this.stride];
  }

  public groundAt(wx: number, wz: number): number {
    const fx = wx + 0.5;
    const fz = wz + 0.5;
    const x0 = Math.max(0, Math.min(this.grid.width - 1, Math.floor(fx)));
    const z0 = Math.max(0, Math.min(this.grid.depth - 1, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const tz = Math.max(0, Math.min(1, fz - z0));
    const h00 = this.cornerHeight(x0, z0);
    const h10 = this.cornerHeight(x0 + 1, z0);
    const h01 = this.cornerHeight(x0, z0 + 1);
    const h11 = this.cornerHeight(x0 + 1, z0 + 1);
    const a = h00 + (h10 - h00) * tx;
    const b = h01 + (h11 - h01) * tx;
    return a + (b - a) * tz;
  }

  /** Highest visual ground under a footprint (cells x..x+w-1, z..z+d-1). */
  public maxGroundInCells(x: number, z: number, width: number, depth: number): number {
    let max = -Infinity;
    const x0 = Math.max(0, x);
    const z0 = Math.max(0, z);
    const x1 = Math.min(this.grid.width, x + width);
    const z1 = Math.min(this.grid.depth, z + depth);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const h = this.cornerHeight(cx, cz);
        if (h > max) max = h;
      }
    }
    return Number.isFinite(max) ? max : this.groundAt(x, z);
  }

  public minGroundInCells(x: number, z: number, width: number, depth: number): number {
    let min = Infinity;
    const x0 = Math.max(0, x);
    const z0 = Math.max(0, z);
    const x1 = Math.min(this.grid.width, x + width);
    const z1 = Math.min(this.grid.depth, z + depth);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const h = this.cornerHeight(cx, cz);
        if (h < min) min = h;
      }
    }
    return Number.isFinite(min) ? min : this.groundAt(x, z);
  }

  public cellInBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < this.grid.width && z < this.grid.depth;
  }
}
