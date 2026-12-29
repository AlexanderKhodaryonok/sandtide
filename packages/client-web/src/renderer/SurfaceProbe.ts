/** Result of probing the visual terrain surface at a world point. */
export interface SurfaceProbe {
  height: number;
  /** Vertical component of the geometric triangle normal, in 0..1. */
  normalY: number;
  /** True when the mountain mesh is the topmost surface at this point. */
  rock: boolean;
}

export type SurfaceSampler = (wx: number, wz: number, out: SurfaceProbe) => boolean;
