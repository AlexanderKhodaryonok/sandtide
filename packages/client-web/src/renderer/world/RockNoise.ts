import { integerHash2 } from "@sandtide/core-sim";
import { smooth01 } from "../../utils/math";

/** Smooth value noise on the integer lattice, result in [0, 1]. */
export function rockValueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth01(x - ix);
  const fz = smooth01(z - iz);
  const a = integerHash2(ix, iz, seed);
  const b = integerHash2(ix + 1, iz, seed);
  const c = integerHash2(ix, iz + 1, seed);
  const d = integerHash2(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}

/** Sharp-crested fractal noise; lifts cliff tops into crags instead of smooth domes. */
export function ridgedNoise(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.58;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < 3; i++) {
    const v = 1 - Math.abs(2 * rockValueNoise(x * freq, z * freq, seed + i * 37) - 1);
    sum += v * v * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum / norm;
}
