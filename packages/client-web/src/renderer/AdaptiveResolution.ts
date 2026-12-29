export const MAX_BASE_PIXEL_RATIO = 1.5;

/** Effective resolution scales, from sharpest to the lowest fallback. */
export const QUALITY_SCALES = [1, 0.85, 0.7, 0.6, 0.5] as const;

export type QualityChangeReason = "load" | "headroom";

export interface QualityChange {
  readonly previousScale: number;
  readonly scale: number;
  readonly avgLoadMs: number;
  readonly avgDeltaMs: number;
  readonly reason: QualityChangeReason;
}

// Sustained frame load above this lowers resolution; comfortable headroom raises it back.
const DOWN_LOAD_MS = 21;
const DOWN_WINDOW_MS = 1800;
const UP_LOAD_MS = 14;
const UP_WINDOW_MS = 4500;
// Do not judge by a single hitch or right after startup / changing resolution.
const STARTUP_GRACE_MS = 3000;
const STEP_COOLDOWN_MS = 2500;
const STALL_FRAME_MS = 200;
// A dropped-vsync cadence blocks upscaling even when the measured work is cheap.
const UP_MAX_FRAME_MS = 20;
const CADENCE_SLACK = 1.15;
const MIN_BASELINE_DELTA_MS = 2;

/**
 * Resolution state machine driven by presented frame cadence and measured frame load.
 * Load comes from the GPU timer when available, otherwise from CPU work time.
 * Kept free of Three.js / DOM so VoxelScene only applies the returned scale.
 */
export class AdaptiveResolution {
  private index = 0;
  private started = false;
  private graceUntil = 0;
  private cooldownUntil = 0;
  private windowStart = 0;
  private sampleCount = 0;
  private loadSum = 0;
  private deltaSum = 0;
  private baselineDeltaMs = Number.POSITIVE_INFINITY;

  public get scale(): number {
    return QUALITY_SCALES[this.index];
  }

  /** Forgets the current measurement window, e.g. after a DPR/resize or visibility change. */
  public resetSampling(now: number, graceMs = 0): void {
    this.clearWindow();
    this.graceUntil = now + graceMs;
    this.baselineDeltaMs = Number.POSITIVE_INFINITY;
  }

  /**
   * Records one rendered frame. `deltaMs` is the rAF interval, `workMs` the CPU time spent in
   * the loop, `gpuMs` the latest completed GPU timer sample (null when unavailable).
   */
  public recordFrame(
    now: number,
    deltaMs: number,
    workMs: number,
    gpuMs: number | null
  ): QualityChange | null {
    if (!this.started) {
      this.started = true;
      this.graceUntil = now + STARTUP_GRACE_MS;
      this.clearWindow();
      return null;
    }
    if (!Number.isFinite(now) || !Number.isFinite(deltaMs) || deltaMs <= 0) return null;

    // A long stall is a background tab, a debugger pause or a hitch, not sustained load.
    if (deltaMs > STALL_FRAME_MS) {
      this.clearWindow();
      return null;
    }

    const measuredLoad = gpuMs !== null && Number.isFinite(gpuMs) && gpuMs > 0 ? gpuMs : workMs;
    if (!Number.isFinite(measuredLoad) || measuredLoad < 0) return null;

    if (deltaMs >= MIN_BASELINE_DELTA_MS) {
      this.baselineDeltaMs = Math.min(this.baselineDeltaMs, deltaMs);
    }

    if (now < this.graceUntil || now < this.cooldownUntil) {
      this.clearWindow();
      return null;
    }

    if (this.sampleCount === 0) this.windowStart = now;
    this.sampleCount++;
    this.loadSum += measuredLoad;
    this.deltaSum += deltaMs;

    const elapsed = now - this.windowStart;
    if (elapsed < DOWN_WINDOW_MS) return null;

    const avgLoadMs = this.loadSum / this.sampleCount;
    const avgDeltaMs = this.deltaSum / this.sampleCount;
    if (avgLoadMs > DOWN_LOAD_MS || avgDeltaMs > DOWN_LOAD_MS) {
      if (this.index < QUALITY_SCALES.length - 1) {
        return this.step(1, now, avgLoadMs, avgDeltaMs, "load");
      }
      this.clearWindow();
      return null;
    }

    if (elapsed >= UP_WINDOW_MS) {
      if (this.index > 0 && this.hasHeadroom(avgLoadMs, avgDeltaMs)) {
        return this.step(-1, now, avgLoadMs, avgDeltaMs, "headroom");
      }
      // Keep sampling in fresh windows so a later slowdown is detected promptly.
      this.clearWindow();
    }
    return null;
  }

  private hasHeadroom(avgLoadMs: number, avgDeltaMs: number): boolean {
    if (avgLoadMs >= UP_LOAD_MS) return false;
    const baseline = Number.isFinite(this.baselineDeltaMs)
      ? this.baselineDeltaMs
      : avgDeltaMs;
    const maxFrameMs = Math.min(UP_MAX_FRAME_MS, baseline * CADENCE_SLACK);
    return avgDeltaMs <= maxFrameMs;
  }

  private step(
    indexDelta: number,
    now: number,
    avgLoadMs: number,
    avgDeltaMs: number,
    reason: QualityChangeReason
  ): QualityChange {
    const previousScale = this.scale;
    this.index = Math.min(
      QUALITY_SCALES.length - 1,
      Math.max(0, this.index + indexDelta)
    );
    this.clearWindow();
    this.cooldownUntil = now + STEP_COOLDOWN_MS;
    return {
      previousScale,
      scale: this.scale,
      avgLoadMs,
      avgDeltaMs,
      reason
    };
  }

  private clearWindow(): void {
    this.windowStart = 0;
    this.sampleCount = 0;
    this.loadSum = 0;
    this.deltaSum = 0;
  }
}
