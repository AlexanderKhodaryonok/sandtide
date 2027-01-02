import gridConfig from "../../../shared-data/grid.json";
import { fbm2, valueNoise } from "../utils/TerrainNoise";
import { clamp } from "../utils/TerrainMath";
import type { GridPoint } from "../utils/TerrainMath";
import { TerrainContext } from "./TerrainContext";
import { HEIGHTMAP, MOUNTAIN, MassifConfig } from "./TerrainConfig";
import { inMountainReach, MountainKind, MountainLayout } from "./MountainLayout";

export function massifCentre(ctx: TerrainContext, massif: MassifConfig): GridPoint {
  return {
    x: ctx.centerX + massif.u * gridConfig.island.radiusX,
    z: ctx.centerZ + massif.v * gridConfig.island.radiusZ
  };
}

/** Builds the massif cores and the flat walkable apron around them. */
export function buildMountainField(ctx: TerrainContext, seed: number): MountainLayout {
  const size = ctx.width * ctx.depth;
  const kind = new Uint8Array(size);
  const top = new Int16Array(size);
  const centres: GridPoint[] = [];
  for (let m = 0; m < MOUNTAIN.massifs.length; m++) {
    centres.push(massifCentre(ctx, MOUNTAIN.massifs[m]));
  }
  for (let m = 0; m < MOUNTAIN.massifs.length; m++) {
    markCore(
      ctx, MOUNTAIN.massifs[m], centres[m], kind, top, seed + 3001 + m * 977
    );
  }
  assignAprons(ctx, centres, kind, top);
  return { kind, top, sites: [] };
}

function markCore(
  ctx: TerrainContext,
  massif: MassifConfig,
  centre: GridPoint,
  kind: Uint8Array,
  top: Int16Array,
  seed: number
): void {
  const cfg = MOUNTAIN;
  let minX = ctx.width;
  let maxX = -1;
  let minZ = ctx.depth;
  let maxZ = -1;
  for (let i = 0; i < massif.lobes.length; i++) {
    const lobe = massif.lobes[i];
    const reach = Math.max(lobe.radiusX, lobe.radiusZ) * 1.35;
    minX = Math.min(minX, Math.floor(centre.x + lobe.dx - reach));
    maxX = Math.max(maxX, Math.ceil(centre.x + lobe.dx + reach));
    minZ = Math.min(minZ, Math.floor(centre.z + lobe.dz - reach));
    maxZ = Math.max(maxZ, Math.ceil(centre.z + lobe.dz + reach));
  }
  minX = Math.max(1, minX);
  maxX = Math.min(ctx.width - 2, maxX);
  minZ = Math.max(1, minZ);
  maxZ = Math.min(ctx.depth - 2, maxZ);

  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inMountainReach(ctx, x, z)) continue;
      const flat = x + z * ctx.width;
      let highest = -1;
      for (let i = 0; i < massif.lobes.length; i++) {
        const lobe = massif.lobes[i];
        const dx = x - (centre.x + lobe.dx);
        const dz = z - (centre.z + lobe.dz);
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
        const rise = clamp(interior * 1.45, 0, 1);
        const rawTop = cfg.cliffMinTopY +
          (lobe.topY - cfg.cliffMinTopY) * Math.pow(rise, 0.62) + ridge;
        const cellTop = Math.round(clamp(rawTop, cfg.cliffMinTopY, lobe.topY));
        if (cellTop > highest) highest = cellTop;
      }
      if (highest < 0) continue;
      kind[flat] = MountainKind.Cliff;
      top[flat] = highest;
    }
  }
}

function assignAprons(
  ctx: TerrainContext,
  centres: readonly GridPoint[],
  kind: Uint8Array,
  top: Int16Array
): void {
  const cfg = MOUNTAIN;
  const width = ctx.width;
  const size = width * ctx.depth;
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
      const nf = nx + nz * width;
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
    const x = i % ctx.width;
    const z = (i / ctx.width) | 0;
    const fringe = Math.floor(fbm2(
      x * cfg.apronFringeNoiseScale, z * cfg.apronFringeNoiseScale, 7331
    ) * cfg.apronFringeCells);
    if (d > massif.apronWidthCells + fringe) continue;
    kind[i] = MountainKind.Slope;
    top[i] = HEIGHTMAP.slopeElevation;
  }
}

function massifOwner(
  flat: number,
  ctx: TerrainContext,
  centres: readonly GridPoint[]
): number {
  const x = flat % ctx.width;
  const z = (flat / ctx.width) | 0;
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
