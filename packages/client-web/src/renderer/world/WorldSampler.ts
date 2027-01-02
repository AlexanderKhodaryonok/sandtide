import { HeightmapGrid, SurfaceType } from "@sandtide/core-sim";

/**
 * Client-side vertical mapping of the heightmap. Cell centres sit on integer x/z
 * coordinates. Terrain heights are sampled from corner vertices shared by four
 * cells, so a one-tier difference becomes a slope while a large jump is a cliff.
 */
export class WorldSampler {
  private readonly stride: number;
  private readonly corners: Float32Array;
  /** Corner heights of non-rock cells only; rock is rendered by its own layer. */
  private readonly baseCorners: Float32Array;
  private readonly sea: number;
  public readonly width: number;
  public readonly depth: number;

  public constructor(private readonly grid: HeightmapGrid) {
    this.width = grid.width;
    this.depth = grid.depth;
    this.stride = grid.width + 1;
    this.sea = grid.seaLevel;
    this.corners = new Float32Array(this.stride * (grid.depth + 1));
    this.baseCorners = new Float32Array(this.stride * (grid.depth + 1));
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
    this.buildBaseCorners();
  }

  private buildBaseCorners(): void {
    const grid = this.grid;
    const W = grid.width;
    const D = grid.depth;
    const total = this.stride * (D + 1);
    const valid = new Uint8Array(total);
    for (let cz = 0; cz <= D; cz++) {
      for (let cx = 0; cx <= W; cx++) {
        let sum = 0;
        let count = 0;
        for (let dz = -1; dz <= 0; dz++) {
          for (let dx = -1; dx <= 0; dx++) {
            const x = cx + dx;
            const z = cz + dz;
            if (x < 0 || z < 0 || x >= W || z >= D) continue;
            const flat = x + z * W;
            if (grid.surface[flat] === SurfaceType.Rock) continue;
            sum += grid.elevation[flat];
            count++;
          }
        }
        const i = cx + cz * this.stride;
        if (count > 0) {
          this.baseCorners[i] = sum / count;
          valid[i] = 1;
        }
      }
    }
    // Deep inside a rock core no base corner exists; spread the nearest base
    // height inward so base-mesh normals at rock borders stay level.
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < total; i++) {
      if (valid[i] !== 0) queue[tail++] = i;
    }
    while (head < tail) {
      const i = queue[head++];
      const cx = i % this.stride;
      const cz = (i / this.stride) | 0;
      const h = this.baseCorners[i];
      for (let dz = -1; dz <= 1; dz++) {
        const nz = cz + dz;
        if (nz < 0 || nz > D) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          if (nx < 0 || nx > W) continue;
          const ni = nx + nz * this.stride;
          if (valid[ni] !== 0) continue;
          valid[ni] = 1;
          this.baseCorners[ni] = h;
          queue[tail++] = ni;
        }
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

  /** Height of the base terrain surface, ignoring Rock cells owned by the rock layer. */
  public baseCornerHeight(cx: number, cz: number): number {
    const x = Math.max(0, Math.min(this.grid.width, cx));
    const z = Math.max(0, Math.min(this.grid.depth, cz));
    return this.baseCorners[x + z * this.stride];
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
