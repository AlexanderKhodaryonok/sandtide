import terrainConfig from "../../../shared-data/terrain.json";
import { DEG_TO_RAD, GenerationContext, clamp } from "./TerrainContext";
import { fbm2, valueNoise } from "./TerrainNoise";

export const MOUNTAIN_NONE = 0;
export const MOUNTAIN_SLOPE = 1;
export const MOUNTAIN_CLIFF = 2;

interface GorgeLine {
  readonly dirX: number;
  readonly dirZ: number;
}

interface CliffPeak {
  readonly dx: number;
  readonly dz: number;
  readonly radius: number;
  readonly topY: number;
}

/**
 * Deterministic compact mountain ridge: 2-3 CliffRock peaks (Y 3..5) split by one
 * narrow meandering gorge, surrounded by gentle SlopeRock foothill terraces (Y 1..3).
 */
export class MountainField {
  public readonly kind: Uint8Array;
  public readonly top: Int16Array;

  private readonly cfg = terrainConfig.mountain;
  private readonly rx: number;
  private readonly rz: number;
  private readonly seed: number;
  private readonly gorges: readonly GorgeLine[];
  private readonly peaks: readonly CliffPeak[];

  constructor(private readonly ctx: GenerationContext, seed: number) {
    this.seed = seed;
    this.rx = ctx.radius * this.cfg.radiusXRatio;
    this.rz = ctx.radius * this.cfg.radiusZRatio;
    this.gorges = this.makeGorges(this.cfg.gorgeAnglesDeg);
    this.peaks = this.makePeaks();
    this.kind = new Uint8Array(ctx.grid.width * ctx.grid.depth);
    this.top = new Int16Array(ctx.grid.width * ctx.grid.depth);
    this.fill();
  }

  public kindAt(flat: number): number {
    return this.kind[flat];
  }

  public topAt(flat: number): number {
    return this.top[flat];
  }

  private makeGorges(anglesDeg: readonly number[]): GorgeLine[] {
    const lines: GorgeLine[] = [];
    for (let i = 0; i < anglesDeg.length; i++) {
      const angle = anglesDeg[i] * DEG_TO_RAD;
      lines.push({ dirX: Math.cos(angle), dirZ: Math.sin(angle) });
    }
    return lines;
  }

  private makePeaks(): CliffPeak[] {
    const peaks: CliffPeak[] = [];
    const minRadius = Math.min(this.rx, this.rz);
    const list = this.cfg.cliffPeaks;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      peaks.push({
        dx: p.u * this.rx,
        dz: p.v * this.rz,
        radius: p.radiusRatio * minRadius,
        topY: Math.min(p.topY, this.cfg.cliffMaxTopY)
      });
    }
    return peaks;
  }

  private fill(): void {
    const grid = this.ctx.grid;
    const cfg = this.cfg;
    for (let z = 0; z < grid.depth; z++) {
      for (let x = 0; x < grid.width; x++) {
        const flat = grid.getFlatIndex(x, z);
        if (grid.seaMask[flat] === 1 || this.ctx.clearing[flat] !== 0) continue;
        const dx = x - this.ctx.centerX;
        const dz = z - this.ctx.centerZ;
        const r = Math.sqrt((dx * dx) / (this.rx * this.rx) + (dz * dz) / (this.rz * this.rz));
        const edge = 1 + (fbm2(
          x * cfg.edgeNoiseScale, z * cfg.edgeNoiseScale, this.seed + 29
        ) - 0.5) * cfg.edgeJitter;
        if (r > edge) continue;

        const rNorm = r / edge;
        const inGorge = this.inGorge(dx, dz);
        if (inGorge) this.ctx.reserved[flat] = 1;

        const cliffTop = inGorge ? -1 : this.cliffTopAt(x, z, dx, dz);
        if (cliffTop > 0) {
          this.kind[flat] = MOUNTAIN_CLIFF;
          this.top[flat] = cliffTop;
          continue;
        }

        const innerRatio = cfg.terraceInnerRadiusRatio;
        const slopeNorm = (rNorm - innerRatio) / Math.max(0.0001, 1 - innerRatio);
        const innerT = clamp(1 - slopeNorm, 0, 0.9999);
        const terraceNoise = (valueNoise(
          x * cfg.terraceNoiseScale, z * cfg.terraceNoiseScale, this.seed + 61
        ) - 0.5) * cfg.terraceNoiseAmplitude;
        const bandT = clamp(innerT + terraceNoise, 0, 0.9999);
        const span = cfg.terraceMaxTopY - cfg.terraceMinTopY;
        this.kind[flat] = MOUNTAIN_SLOPE;
        this.top[flat] = cfg.terraceMinTopY + Math.min(span, Math.floor(bandT * (span + 1)));
      }
    }
  }

  private inGorge(dx: number, dz: number): boolean {
    const cfg = this.cfg;
    const halfWidth = cfg.gorgeWidthCells * 0.5;
    for (let i = 0; i < this.gorges.length; i++) {
      const line = this.gorges[i];
      const along = dx * line.dirX + dz * line.dirZ;
      const perp = -dx * line.dirZ + dz * line.dirX;
      const meander = (valueNoise(
        along * cfg.gorgeMeanderFrequency, i * 13.7, this.seed + 97
      ) - 0.5) * 2 * cfg.gorgeMeanderCells;
      if (Math.abs(perp - meander) <= halfWidth) return true;
    }
    return false;
  }

  private cliffTopAt(x: number, z: number, dx: number, dz: number): number {
    const cfg = this.cfg;
    let best = -1;
    for (let i = 0; i < this.peaks.length; i++) {
      const peak = this.peaks[i];
      const px = dx - peak.dx;
      const pz = dz - peak.dz;
      const dist = Math.sqrt(px * px + pz * pz);
      const edge = 1 + (valueNoise(
        x * cfg.cliffNoiseScale, z * cfg.cliffNoiseScale, this.seed + 113 + i * 37
      ) - 0.5) * 2 * cfg.cliffEdgeNoiseAmplitude;
      const d = dist / peak.radius;
      if (d > edge) continue;
      const t = clamp(1 - d / edge, 0, 1);
      const raw = cfg.cliffMinTopY + (peak.topY - cfg.cliffMinTopY) * Math.pow(t, 0.65);
      const ridge = (valueNoise(
        x * cfg.cliffNoiseScale, z * cfg.cliffNoiseScale, this.seed + 211
      ) - 0.5) * cfg.cliffNoiseAmplitude;
      const top = clamp(Math.round(raw + ridge), cfg.cliffMinTopY, cfg.cliffMaxTopY);
      if (top > best) best = top;
    }
    return best;
  }
}
