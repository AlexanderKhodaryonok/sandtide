/**
 * Deterministic 0..1 hash of two integer coordinates and a seed. C#-portable: only
 * 32-bit integer multiply, xor and shift. Shared by the island generator in core-sim
 * and by the renderer's cosmetic jitter, so every world variation derives from one formula.
 */
export function integerHash2(x: number, z: number, seed: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
