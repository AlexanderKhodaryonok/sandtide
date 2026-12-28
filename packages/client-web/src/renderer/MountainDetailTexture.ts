import * as THREE from "three";
import { hash2D } from "./MountainNoise";

export const MOUNTAIN_DETAIL_SIZE = 512;
/** World-space size of one tile of the triplanar rock detail texture. */
export const MOUNTAIN_DETAIL_WORLD_SIZE = 5.5;

const DETAIL_SEED = 0x3d17a5;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function wrapInt(value: number, period: number): number {
  const wrapped = value % period;
  return wrapped < 0 ? wrapped + period : wrapped;
}

/** Seamlessly wrapping value noise on a period x period integer lattice. */
function periodicValue(
  x: number,
  y: number,
  period: number,
  seed: number
): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = wrapInt(ix, period);
  const x1 = wrapInt(ix + 1, period);
  const y0 = wrapInt(iy, period);
  const y1 = wrapInt(iy + 1, period);
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Sparse fracture lines from a seamlessly wrapping Worley edge mask. */
function periodicCracks(
  u: number,
  v: number,
  period: number,
  seed: number
): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let nearest = 1e9;
  let second = 1e9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const wx = wrapInt(cx, period);
      const wy = wrapInt(cy, period);
      const px = cx + 0.08 + 0.84 * hash2D(wx, wy, seed);
      const py = cy + 0.08 + 0.84 * hash2D(wx, wy, seed + 17);
      const dx = x - px;
      const dy = y - py;
      const dist = dx * dx + dy * dy;
      if (dist < nearest) {
        second = nearest;
        nearest = dist;
      } else if (dist < second) {
        second = dist;
      }
    }
  }
  const edge = Math.sqrt(second) - Math.sqrt(nearest);
  const t = clamp01((edge - 0.008) / 0.042);
  return 1 - t * t * (3 - 2 * t);
}

/**
 * One deterministic, seamless RGBA tile: RGB = tangent-space rock normal,
 * A = grain/crack shade. Generated once and shared by all mountain materials.
 */
export function createMountainDetailTexture(): THREE.DataTexture {
  const size = MOUNTAIN_DETAIL_SIZE;
  const count = size * size;
  const heights = new Float32Array(count);
  const shades = new Float32Array(count);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const nBroad = periodicValue(u * 4, v * 4, 4, DETAIL_SEED + 11);
      const nMid = periodicValue(u * 10, v * 10, 10, DETAIL_SEED + 12);
      const nFine = periodicValue(u * 23, v * 23, 23, DETAIL_SEED + 13);
      const nMicro = periodicValue(u * 49, v * 49, 49, DETAIL_SEED + 14);
      const crack = periodicCracks(u, v, 6, DETAIL_SEED + 31);
      const i = py * size + px;
      heights[i] =
        0.32 * nBroad + 0.24 * nMid + 0.26 * nFine + 0.18 * nMicro - crack * 0.055;
      const grain = 0.82 + nMicro * 0.18;
      const mottling = 0.91 + nFine * 0.09;
      shades[i] = clamp01(grain * mottling * (1 - crack * 0.22));
    }
  }

  const data = new Uint8Array(count * 4);
  const normalStrength = 18;
  for (let py = 0; py < size; py++) {
    const yPrev = ((py - 1 + size) % size) * size;
    const yCurr = py * size;
    const yNext = ((py + 1) % size) * size;
    for (let px = 0; px < size; px++) {
      const xPrev = (px - 1 + size) % size;
      const xNext = (px + 1) % size;
      const dx = (heights[yCurr + xNext] - heights[yCurr + xPrev]) * normalStrength;
      const dy = (heights[yNext + px] - heights[yPrev + px]) * normalStrength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const i = yCurr + px;
      const o = i * 4;
      data[o] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[o + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[o + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[o + 3] = Math.round(clamp01(shades[i]) * 255);
    }
  }

  const texture = new THREE.DataTexture(
    data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType
  );
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
