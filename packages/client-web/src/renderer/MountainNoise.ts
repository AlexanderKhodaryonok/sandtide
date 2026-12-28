// Deterministic noise helpers for the renderer's mountain refinement. No simulation
// code may import this file: the mountain look is purely cosmetic and replay-safe.

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const GRAD_X = new Float32Array([
  1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0
]);
const GRAD_Z = new Float32Array([
  1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1
]);

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SimplexNoise2D {
  private readonly perm = new Uint8Array(512);
  private readonly permMod12 = new Uint8Array(512);

  constructor(seed: number) {
    const source = new Uint8Array(256);
    for (let i = 0; i < 256; i++) source[i] = i;
    const random = mulberry32(seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const tmp = source[i];
      source[i] = source[j];
      source[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      const p = source[i & 255];
      this.perm[i] = p;
      this.permMod12[i] = p % 12;
    }
  }

  /** Classic 2D simplex noise in roughly [-1, 1]. */
  public noise(xin: number, yin: number): number {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    let i1 = 0;
    let j1 = 1;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    }
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;
    const gi0 = this.permMod12[ii + this.perm[jj]];
    const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]];
    const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]];

    let n0 = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      t0 *= t0;
      n0 = t0 * t0 * (GRAD_X[gi0] * x0 + GRAD_Z[gi0] * y0);
    }
    let n1 = 0;
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      t1 *= t1;
      n1 = t1 * t1 * (GRAD_X[gi1] * x1 + GRAD_Z[gi1] * y1);
    }
    let n2 = 0;
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      t2 *= t2;
      n2 = t2 * t2 * (GRAD_X[gi2] * x2 + GRAD_Z[gi2] * y2);
    }
    return 70 * (n0 + n1 + n2);
  }
}

export function hash2D(x: number, z: number, seed: number): number {
  let h =
    Math.imul(x | 0, 374761393) ^
    Math.imul(z | 0, 668265263) ^
    Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function valueNoise2D(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2D(ix, iz, seed);
  const b = hash2D(ix + 1, iz, seed);
  const c = hash2D(ix, iz + 1, seed);
  const d = hash2D(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fract(value: number): number {
  return value - Math.floor(value);
}

/** CPU twin of the old mountain fragment hash; keeps baked colours close to the shader. */
export function hash3D(x: number, y: number, z: number): number {
  let px = fract(x * 0.1031);
  let py = fract(y * 0.1031);
  let pz = fract(z * 0.1031);
  const dot = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += dot;
  py += dot;
  pz += dot;
  return fract((px + py) * pz);
}

/** Value noise on an integer lattice, roughly [0, 1]. */
export function valueNoise3D(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const n000 = hash3D(ix, iy, iz);
  const n100 = hash3D(ix + 1, iy, iz);
  const n010 = hash3D(ix, iy + 1, iz);
  const n110 = hash3D(ix + 1, iy + 1, iz);
  const n001 = hash3D(ix, iy, iz + 1);
  const n101 = hash3D(ix + 1, iy, iz + 1);
  const n011 = hash3D(ix, iy + 1, iz + 1);
  const n111 = hash3D(ix + 1, iy + 1, iz + 1);
  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;
  return (nx00 + (nx10 - nx00) * uy) * (1 - uz) + (nx01 + (nx11 - nx01) * uy) * uz;
}

/**
 * Weighted ridged multifractal: each octave folds simplex noise at zero crossings
 * (the ridges), sharpens it, and lets strong ridges carry more fine detail into
 * the next octave. Output is normalised to roughly [0, 1].
 */
export function ridgedMultifractal(
  noise: SimplexNoise2D,
  x: number,
  z: number,
  octaves: number,
  baseFrequency: number,
  lacunarity: number,
  gain: number
): number {
  let sum = 0;
  let ampSum = 0;
  let amp = 1;
  let weight = 1;
  let freq = baseFrequency;
  for (let octave = 0; octave < octaves; octave++) {
    const n = noise.noise(x * freq + octave * 19.7, z * freq - octave * 11.3);
    const ridge = Math.pow(Math.max(0, 1 - Math.abs(n)), 2.5);
    const signal = ridge * weight;
    sum += signal * amp;
    ampSum += amp;
    weight = Math.min(1, ridge * weight * gain);
    amp *= 0.5;
    freq *= lacunarity;
  }
  return ampSum > 0 ? sum / ampSum : 0;
}
