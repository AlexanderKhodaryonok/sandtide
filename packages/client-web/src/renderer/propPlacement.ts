import { PropType } from "@sandtide/core-sim";

/** Deterministic cell jitter range used by rendered props; shared with forester planting targets. */
export const PROP_OFFSET_RANGE = 0.22;

/** New tree cells detected by the renderer, handed to the forester worker animation. */
export interface PlantedTreeEvent {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly type: PropType;
}

/** Deterministic 0..1 hash of a grid cell and salt. */
export function cellHash(x: number, z: number, salt: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function propJitterX(x: number, z: number): number {
  return (cellHash(x, z, 101) - 0.5) * PROP_OFFSET_RANGE;
}

export function propJitterZ(x: number, z: number): number {
  return (cellHash(x, z, 211) - 0.5) * PROP_OFFSET_RANGE;
}

export function propCellKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}
