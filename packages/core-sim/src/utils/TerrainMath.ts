import { SeededRandom } from "../math/SeededRandom";

export const DEG_TO_RAD = Math.PI / 180;
export const FULL_TURN = Math.PI * 2;

export interface GridPoint {
  readonly x: number;
  readonly z: number;
}

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/** Deterministic point in the island disc, rounded to grid cells. */
export function randomDiscPoint(
  rng: SeededRandom, centerX: number, centerZ: number, radius: number
): GridPoint {
  const angle = rng.next() * FULL_TURN;
  const dist = radius * Math.sqrt(rng.next());
  return {
    x: Math.round(centerX + Math.cos(angle) * dist),
    z: Math.round(centerZ + Math.sin(angle) * dist)
  };
}
