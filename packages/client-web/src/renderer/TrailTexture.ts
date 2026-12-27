import * as THREE from "three";

// Seamless procedural packed-sand texture for trails: gentle ruts and grain,
// scattered pebbles and shallow footprint dents. Used as a neutral modulation
// map on top of the vertex tint so trails sit warmly against the dry sand.

const SIZE = 256;

export interface TrailTextures {
  readonly albedo: THREE.CanvasTexture;
  readonly normal: THREE.CanvasTexture;
}

function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function periodicNoise(x: number, z: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const w = (v: number): number => ((v % period) + period) % period;
  const x0 = w(ix);
  const x1 = w(ix + 1);
  const z0 = w(iz);
  const z1 = w(iz + 1);
  const a = hash2(x0, z0, seed);
  const b = hash2(x1, z0, seed);
  const c = hash2(x0, z1, seed);
  const d = hash2(x1, z1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function smooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function makeTrailTextures(): TrailTextures {
  const height = new Float32Array(SIZE * SIZE);
  const pebbleMask = new Float32Array(SIZE * SIZE);
  const pebbleTone = new Float32Array(SIZE * SIZE).fill(1);
  const dentMask = new Float32Array(SIZE * SIZE);

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      height[y * SIZE + x] =
        0.5 +
        (periodicNoise(u * 6, v * 6, 6, 31) - 0.5) * 0.34 +
        (periodicNoise(u * 12, v * 12, 12, 47) - 0.5) * 0.22 +
        (periodicNoise(u * 24, v * 24, 24, 73) - 0.5) * 0.12 +
        (hash2(x, y, 113) - 0.5) * 0.06;
    }
  }

  // Small pebbles pressed into the packed sand.
  for (let k = 0; k < 34; k++) {
    const cx = Math.floor(hash2(k, 1, 301) * SIZE);
    const cy = Math.floor(hash2(k, 2, 301) * SIZE);
    const radius = 3 + Math.floor(hash2(k, 3, 301) * 3.6);
    const tone = 0.7 + hash2(k, 4, 301) * 0.3;
    const rx = radius * (0.85 + hash2(k, 5, 301) * 0.35);
    for (let dy = -radius - 1; dy <= radius + 1; dy++) {
      for (let dx = -radius - 1; dx <= radius + 1; dx++) {
        const d = Math.sqrt((dx / rx) * (dx / rx) + (dy / radius) * (dy / radius));
        const t = 1 - d;
        if (t <= 0) continue;
        const px = ((cx + dx) % SIZE + SIZE) % SIZE;
        const py = ((cy + dy) % SIZE + SIZE) % SIZE;
        const idx = py * SIZE + px;
        height[idx] += smooth(t * 1.4) * 0.58;
        const mask = smooth((t - 0.22) / 0.45);
        if (mask > pebbleMask[idx]) {
          pebbleMask[idx] = mask;
          pebbleTone[idx] = tone;
        }
      }
    }
  }

  // Paired footprints wandering over the tiled patch.
  for (let k = 0; k < 7; k++) {
    const bx = Math.floor(hash2(k, 11, 401) * SIZE);
    const by = Math.floor(hash2(k, 12, 401) * SIZE);
    for (let pair = 0; pair < 2; pair++) {
      const cx = bx + pair * 8;
      const cy = by + pair * 14;
      const rx = 5;
      const ry = 8;
      for (let dy = -ry; dy <= ry; dy++) {
        for (let dx = -rx; dx <= rx; dx++) {
          const d = Math.sqrt((dx / rx) * (dx / rx) + (dy / ry) * (dy / ry));
          const t = 1 - d;
          if (t <= 0) continue;
          const px = ((cx + dx) % SIZE + SIZE) % SIZE;
          const py = ((cy + dy) % SIZE + SIZE) % SIZE;
          const idx = py * SIZE + px;
          height[idx] -= smooth(t * 1.3) * 0.3;
          dentMask[idx] = Math.max(dentMask[idx], smooth(t * 1.2));
        }
      }
    }
  }

  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = albedoCanvas.height = SIZE;
  const normalCanvas = document.createElement("canvas");
  normalCanvas.width = normalCanvas.height = SIZE;
  const actx = albedoCanvas.getContext("2d")!;
  const nctx = normalCanvas.getContext("2d")!;
  const aimg = actx.createImageData(SIZE, SIZE);
  const nimg = nctx.createImageData(SIZE, SIZE);
  const strength = 4.0;

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      const idx = y * SIZE + x;
      const h = height[idx];
      const grain = (hash2(x, y, 811) - 0.5) * 0.07;
      const mottle = 0.9 + (h - 0.5) * 0.28 + grain;

      // Neutral warm modulation; the hue comes from the vertex tint.
      let r = 236 * mottle;
      let g = 226 * mottle;
      let b = 202 * mottle;
      const dent = dentMask[idx] * 0.18;
      r *= 1 - dent;
      g *= 1 - dent;
      b *= 1 - dent;
      const pm = pebbleMask[idx];
      if (pm > 0) {
        const tone = pebbleTone[idx];
        r = r * (1 - pm) + 182 * tone * pm;
        g = g * (1 - pm) + 172 * tone * pm;
        b = b * (1 - pm) + 150 * tone * pm;
      }
      aimg.data[i] = Math.min(255, Math.max(0, r));
      aimg.data[i + 1] = Math.min(255, Math.max(0, g));
      aimg.data[i + 2] = Math.min(255, Math.max(0, b));
      aimg.data[i + 3] = 255;

      const hl = height[y * SIZE + ((x + SIZE - 1) % SIZE)];
      const hr = height[y * SIZE + ((x + 1) % SIZE)];
      const hu = height[((y + SIZE - 1) % SIZE) * SIZE + x];
      const hd = height[((y + 1) % SIZE) * SIZE + x];
      const nx = -(hr - hl) * strength;
      const ny = -(hd - hu) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nimg.data[i] = (nx * inv * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      nimg.data[i + 3] = 255;
    }
  }

  actx.putImageData(aimg, 0, 0);
  nctx.putImageData(nimg, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = 4;
  const normal = new THREE.CanvasTexture(normalCanvas);
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 4;
  return { albedo, normal };
}
