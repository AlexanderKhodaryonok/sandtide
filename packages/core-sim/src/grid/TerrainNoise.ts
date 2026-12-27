/** Deterministic value noise used by the island generator (C#-portable integer hash). */
export function terrainHash(ix: number, iz: number, seed: number): number {
  let h =
    Math.imul(ix | 0, 374761393) ^
    Math.imul(iz | 0, 668265263) ^
    Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** Smooth value noise on the integer lattice, result in [0, 1]. */
export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = terrainHash(ix, iz, seed);
  const b = terrainHash(ix + 1, iz, seed);
  const c = terrainHash(ix, iz + 1, seed);
  const d = terrainHash(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Two-octave smooth noise in [0, 1] for organic biome outlines. */
export function fbm2(x: number, z: number, seed: number): number {
  return valueNoise(x, z, seed) * 0.65 + valueNoise(x * 2.03, z * 2.03, seed + 101) * 0.35;
}
