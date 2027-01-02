import { HEIGHTMAP, HeightmapGrid, SurfaceType } from "@sandtide/core-sim";
import { clamp } from "../../utils/math";
import { ridgedNoise, rockValueNoise } from "./RockNoise";
import type { WorldSampler } from "./WorldSampler";

export enum RockCellKind {
  None = 0,
  Flat = 1,
  Cliff = 2
}

/**
 * Heightmap-derived rock field: classifies Rock cells into flat walkable
 * aprons/yards and high cliff cores, then derives the sculpted cliff height.
 */
export class RockField {
  public readonly width: number;
  public readonly depth: number;
  private readonly grid: HeightmapGrid;
  private readonly sampler: WorldSampler;
  private readonly ground: number;
  private readonly kind: Uint8Array;
  private readonly top: Float32Array;
  private readonly cliffBase: Float32Array;
  private readonly cliffDepth: Float32Array;
  private readonly greenFade: Float32Array;

  constructor(grid: HeightmapGrid, sampler: WorldSampler) {
    this.grid = grid;
    this.sampler = sampler;
    this.width = grid.width;
    this.depth = grid.depth;
    this.ground = HEIGHTMAP.slopeElevation;
    const size = this.width * this.depth;
    this.kind = new Uint8Array(size);
    this.top = new Float32Array(size);
    this.greenFade = new Float32Array(size);
    this.readCells();
    this.prepareGreenFade();
    this.cliffBase = new Float32Array(size);
    this.cliffDepth = new Float32Array(size);
    this.prepareCliffField();
  }

  private readCells(): void {
    const W = this.width;
    for (let z = 0; z < this.depth; z++) {
      for (let x = 0; x < W; x++) {
        const flat = x + z * W;
        if (this.grid.surface[flat] !== SurfaceType.Rock) continue;
        const h = this.grid.elevation[flat];
        this.top[flat] = h;
        this.kind[flat] = h > this.ground ? RockCellKind.Cliff : RockCellKind.Flat;
      }
    }
  }

  private prepareGreenFade(): void {
    const W = this.width;
    const D = this.depth;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Flat) continue;
        let nearest = 4;
        for (let dz = -3; dz <= 3; dz++) {
          const nz = z + dz;
          for (let dx = -3; dx <= 3; dx++) {
            const nx = x + dx;
            const d = Math.max(Math.abs(dx), Math.abs(dz));
            if (d >= nearest || d === 0) continue;
            const outside = nx < 0 || nz < 0 || nx >= W || nz >= D;
            if (!outside && this.kind[nz * W + nx] !== RockCellKind.None) continue;
            nearest = d;
          }
        }
        this.greenFade[i] =
          nearest === 1 ? 0.94 : nearest === 2 ? 0.58 : nearest === 3 ? 0.22 : 0;
      }
    }
  }

  private prepareCliffField(): void {
    const W = this.width;
    const D = this.depth;
    const size = W * D;
    let current = this.cliffBase;
    for (let i = 0; i < size; i++) {
      if (this.kind[i] === RockCellKind.Cliff) current[i] = this.top[i];
    }
    const weights = [1, 2, 1];
    for (let pass = 0; pass < 2; pass++) {
      const next = new Float32Array(size);
      for (let z = 0; z < D; z++) {
        for (let x = 0; x < W; x++) {
          const i = z * W + x;
          if (this.kind[i] !== RockCellKind.Cliff) continue;
          let sum = 0;
          let total = 0;
          for (let dz = -1; dz <= 1; dz++) {
            const zz = z + dz;
            if (zz < 0 || zz >= D) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx;
              if (xx < 0 || xx >= W) continue;
              const j = zz * W + xx;
              if (this.kind[j] !== RockCellKind.Cliff) continue;
              const w = weights[dx + 1] * weights[dz + 1];
              sum += current[j] * w;
              total += w;
            }
          }
          next[i] = total > 0 ? sum / total : current[i];
        }
      }
      current = next;
    }
    this.cliffBase.set(current);

    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Cliff) continue;
        let border = false;
        for (let dir = 0; dir < 4; dir++) {
          const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
          const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
          if (nx < 0 || nz < 0 || nx >= W || nz >= D ||
            this.kind[nz * W + nx] !== RockCellKind.Cliff) {
            border = true;
            break;
          }
        }
        if (!border) continue;
        this.cliffDepth[i] = 1;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const i = queue[head++];
      const x = i % W;
      const z = (i / W) | 0;
      const next = this.cliffDepth[i] + 1;
      for (let dir = 0; dir < 4; dir++) {
        const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
        const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
        if (nx < 0 || nz < 0 || nx >= W || nz >= D) continue;
        const ni = nz * W + nx;
        if (this.kind[ni] !== RockCellKind.Cliff || this.cliffDepth[ni] !== 0) continue;
        this.cliffDepth[ni] = next;
        queue[tail++] = ni;
      }
    }
    for (let i = 0; i < size; i++) {
      if (this.kind[i] === RockCellKind.Cliff && this.cliffDepth[i] === 0) {
        this.cliffDepth[i] = 1;
      }
    }
  }

  public kindAt(x: number, z: number): RockCellKind {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return RockCellKind.None;
    return this.kind[z * this.width + x] as RockCellKind;
  }

  public flatTopAt(x: number, z: number): number {
    return this.top[z * this.width + x];
  }

  public greenFadeAt(x: number, z: number): number {
    return this.greenFade[z * this.width + x];
  }

  /**
   * Continuous visual height of the rock core. The rock mass grows out of the
   * ground: its outer ring sits just above the apron and the full cliff height is
   * reached several cells inward, so the crags flow into steep faces instead of
   * dropping off a single rim wall.
   */
  public cliffHeightAt(wx: number, wz: number): number {
    const W = this.width;
    const D = this.depth;
    const x0 = Math.floor(wx);
    const z0 = Math.floor(wz);
    const tx = wx - x0;
    const tz = wz - z0;
    let sumBase = 0;
    let sumDepth = 0;
    let sumWeight = 0;
    for (let dz = 0; dz <= 1; dz++) {
      const z = z0 + dz;
      if (z < 0 || z >= D) continue;
      const wz1 = dz === 0 ? 1 - tz : tz;
      for (let dx = 0; dx <= 1; dx++) {
        const x = x0 + dx;
        if (x < 0 || x >= W) continue;
        const i = z * W + x;
        if (this.kind[i] !== RockCellKind.Cliff) continue;
        const weight = (dx === 0 ? 1 - tx : tx) * wz1;
        sumBase += this.cliffBase[i] * weight;
        sumDepth += this.cliffDepth[i] * weight;
        sumWeight += weight;
      }
    }
    const ground = this.ground;
    if (sumWeight <= 1e-6) return ground;
    const depth = sumDepth / sumWeight;
    if (depth <= 1.01) return ground;

    // Vary how far the cliff climbs: some faces rise almost immediately, others
    // leave a broader rocky buttress or talus shoulder before the wall.
    const spanNoise = rockValueNoise(wx * 0.12 + 4.7, wz * 0.12 - 3.1, 827);
    const riseSpan = 2.0 + spanNoise * 1.5;
    const t = clamp((depth - 1.05) / riseSpan, 0, 1);
    const profile = t * t * (3 - 2 * t);
    const base = sumBase / sumWeight;
    const macro = ground + (base - ground) * profile;

    const bigRidge = ridgedNoise(wx * 0.085, wz * 0.085, 601) - 0.48;
    const crag = ridgedNoise(wx * 0.205 + 31.7, wz * 0.205 - 17.3, 643) - 0.48;
    const amp = 1.45 + Math.max(0, base - 8.5) * 0.25;
    const relief = (bigRidge * 1.55 + crag * 0.85) * amp * profile;
    return Math.max(ground + 0.02 * profile, macro + relief);
  }

  public cornerTopAt(
    x: number, z: number, kind: RockCellKind, cornerIX: number, cornerIZ: number
  ): number {
    if (kind === RockCellKind.Cliff) {
      return this.cliffHeightAt(cornerIX - 0.5, cornerIZ - 0.5);
    }
    return this.flatTopAt(x, z);
  }

  public neighborTop(nx: number, nz: number, cornerIX: number, cornerIZ: number): number {
    const nKind = this.kindAt(nx, nz);
    if (nKind === RockCellKind.None) {
      return this.sampler.baseCornerHeight(cornerIX, cornerIZ);
    }
    if (nKind === RockCellKind.Cliff) {
      return this.cliffHeightAt(cornerIX - 0.5, cornerIZ - 0.5);
    }
    return this.flatTopAt(nx, nz);
  }
}
