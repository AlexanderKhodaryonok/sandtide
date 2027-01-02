import gridConfig from "../../../shared-data/grid.json";
import terrainConfig from "../../../shared-data/terrain.json";
import { fbm2, valueNoise } from "../utils/TerrainNoise";
import { clamp, GenerationContext } from "./TerrainContext";
import {
  inMountainReach, MountainKind, MountainMassifLayout
} from "./MountainLayout";

export interface MountainLobeConfig {
  readonly dx: number;
  readonly dz: number;
  readonly radiusX: number;
  readonly radiusZ: number;
  readonly topY: number;
}

export interface MountainMassifConfig {
  readonly u: number;
  readonly v: number;
  readonly lobes: readonly MountainLobeConfig[];
  readonly apronWidthCells: number;
  readonly bays: readonly unknown[];
}

export interface MountainConfig {
  readonly massifs: readonly MountainMassifConfig[];
  readonly edgeNoiseScale: number;
  readonly edgeNoiseAmplitude: number;
  readonly ridgeNoiseScale: number;
  readonly ridgeNoiseAmplitude: number;
  readonly cliffMinTopY: number;
  readonly apronFringeCells: number;
  readonly apronFringeNoiseScale: number;
}

export const mountainConfig = terrainConfig.mountain as unknown as MountainConfig;

export function massifCentre(ctx: GenerationContext, massif: MountainMassifConfig): {
  x: number;
  z: number;
} {
  return {
    x: ctx.centerX + massif.u * gridConfig.island.radiusX,
    z: ctx.centerZ + massif.v * gridConfig.island.radiusZ
  };
}

/**
 * Builds the massif cores (continuous lobe unions) and the flat walkable apron
 * around them. The apron shares the grove height and has an irregular rocky
 * fringe, so no terraced rings appear around the mountain.
 */
export function buildMountainField(ctx: GenerationContext, seed: number): MountainMassifLayout {
  const grid = ctx.grid;
  const size = grid.width * grid.depth;
  const kind = new Uint8Array(size);
  const top = new Int16Array(size);
  const cfg = mountainConfig;
  const centres = cfg.massifs.map((massif) => massifCentre(ctx, massif));

  for (let m = 0; m < cfg.massifs.length; m++) {
    const massif = cfg.massifs[m];
    const centre = centres[m];
    markCore(ctx, massif, centre.x, centre.z, kind, top, seed + 3001 + m * 977);
  }

  assignAprons(ctx, centres, kind, top);
  return { kind, top, sites: [] };
}

function markCore(
  ctx: GenerationContext,
  massif: MountainMassifConfig,
  centreX: number,
  centreZ: number,
  kind: Uint8Array,
  top: Int16Array,
  seed: number
): void {
  const cfg = mountainConfig;
  const grid = ctx.grid;
  let minX = grid.width;
  let maxX = -1;
  let minZ = grid.depth;
  let maxZ = -1;
  for (let i = 0; i < massif.lobes.length; i++) {
    const lobe = massif.lobes[i];
    const reach = Math.max(lobe.radiusX, lobe.radiusZ) * 1.35;
    minX = Math.min(minX, Math.floor(centreX + lobe.dx - reach));
    maxX = Math.max(maxX, Math.ceil(centreX + lobe.dx + reach));
    minZ = Math.min(minZ, Math.floor(centreZ + lobe.dz - reach));
    maxZ = Math.max(maxZ, Math.ceil(centreZ + lobe.dz + reach));
  }
  minX = Math.max(1, minX);
  maxX = Math.min(grid.width - 2, maxX);
  minZ = Math.max(1, minZ);
  maxZ = Math.min(grid.depth - 2, maxZ);

  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inMountainReach(ctx, x, z)) continue;
      const flat = grid.getFlatIndex(x, z);
      let highest = -1;
      for (let i = 0; i < massif.lobes.length; i++) {
        const lobe = massif.lobes[i];
        const dx = x - (centreX + lobe.dx);
        const dz = z - (centreZ + lobe.dz);
        const raw = Math.sqrt(
          (dx * dx) / (lobe.radiusX * lobe.radiusX) +
          (dz * dz) / (lobe.radiusZ * lobe.radiusZ)
        );
        const edgeNoise = (fbm2(
          x * cfg.edgeNoiseScale, z * cfg.edgeNoiseScale, seed + i * 131
        ) - 0.5) * 2 * cfg.edgeNoiseAmplitude;
        const d = raw + edgeNoise;
        if (d >= 1) continue;
        const interior = clamp((1 - d) / 0.82, 0, 1);
        const shoulder = clamp((1 - d) / 0.24, 0, 1);
        const ridge = (valueNoise(
          x * cfg.ridgeNoiseScale, z * cfg.ridgeNoiseScale, seed + 701 + i * 53
        ) - 0.5) * 2 * cfg.ridgeNoiseAmplitude * shoulder * interior;
        // A quick rise behind the rim gives a sheer cliff foot and a broad craggy cap.
        const rise = clamp(interior * 1.45, 0, 1);
        const rawTop = cfg.cliffMinTopY +
          (lobe.topY - cfg.cliffMinTopY) * Math.pow(rise, 0.62) + ridge;
        const cellTop = Math.round(clamp(rawTop, cfg.cliffMinTopY, lobe.topY));
        if (cellTop > highest) highest = cellTop;
      }
      if (highest < 0) continue;
      // The union of lobes is already core: keep the highest summit there.
      kind[flat] = MountainKind.Cliff;
      top[flat] = highest;
    }
  }
}

function assignAprons(
  ctx: GenerationContext,
  centres: readonly { x: number; z: number }[],
  kind: Uint8Array,
  top: Int16Array
): void {
  const cfg = mountainConfig;
  const grid = ctx.grid;
  const width = grid.width;
  const size = width * grid.depth;
  const dist = new Int16Array(size).fill(-1);
  const owner = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  let maxApron = 0;
  for (let m = 0; m < cfg.massifs.length; m++) {
    maxApron = Math.max(maxApron, cfg.massifs[m].apronWidthCells);
  }
  maxApron += cfg.apronFringeCells;
  for (let i = 0; i < size; i++) {
    if (kind[i] !== MountainKind.Cliff) continue;
    dist[i] = 0;
    owner[i] = massifOwner(i, ctx, centres);
    queue[tail++] = i;
  }

  while (head < tail) {
    const flat = queue[head++];
    const d = dist[flat];
    if (d >= maxApron) continue;
    const x = flat % width;
    const z = (flat / width) | 0;
    for (let dir = 0; dir < 4; dir++) {
      const nx = x + (dir === 0 ? 1 : dir === 1 ? -1 : 0);
      const nz = z + (dir === 2 ? 1 : dir === 3 ? -1 : 0);
      if (!inMountainReach(ctx, nx, nz)) continue;
      const nf = nz * width + nx;
      if (dist[nf] !== -1) continue;
      dist[nf] = d + 1;
      owner[nf] = owner[flat];
      queue[tail++] = nf;
    }
  }

  for (let i = 0; i < size; i++) {
    if (kind[i] !== MountainKind.None) continue;
    const d = dist[i];
    if (d < 1) continue;
    const massif = cfg.massifs[owner[i] - 1];
    if (massif === undefined || d > massif.apronWidthCells + cfg.apronFringeCells) continue;
    const x = i % grid.width;
    const z = (i / grid.width) | 0;
    const fringe = Math.floor(fbm2(
      x * cfg.apronFringeNoiseScale, z * cfg.apronFringeNoiseScale, 7331
    ) * cfg.apronFringeCells);
    if (d > massif.apronWidthCells + fringe) continue;
    kind[i] = MountainKind.Slope;
    top[i] = 1;
  }
}

/** Finds which massif owns a core cell by picking the nearest massif centre. */
function massifOwner(
  flat: number,
  ctx: GenerationContext,
  centres: readonly { x: number; z: number }[]
): number {
  const grid = ctx.grid;
  const x = flat % grid.width;
  const z = (flat / grid.width) | 0;
  let best = 0;
  let bestDist = Infinity;
  for (let m = 0; m < centres.length; m++) {
    const dx = x - centres[m].x;
    const dz = z - centres[m].z;
    const d = dx * dx + dz * dz;
    if (d < bestDist) {
      bestDist = d;
      best = m;
    }
  }
  return best + 1;
}

