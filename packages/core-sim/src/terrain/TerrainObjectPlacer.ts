import terrainConfig from "../../../shared-data/terrain.json";
import { randomDiscPoint, clamp } from "../utils/TerrainMath";
import type { GridPoint } from "../utils/TerrainMath";
import { SurfaceType } from "./HeightmapGrid";
import { HEIGHTMAP, naturalObjectConfig } from "./TerrainConfig";
import { isExcluded, TerrainContext } from "./TerrainContext";
import { makeObjectSpec, markFootprintUsed } from "./TerrainObjectFactory";
import { NaturalObjectSpec, NaturalObjectType } from "./TerrainSpecs";
import { footprintMaxDelta } from "./TerrainQuery";

export type CellAccept = (surface: SurfaceType, elevation: number) => boolean;

/** Validates a flat, dry, reserved-free footprint with matching surface cells. */
export function canPlaceFootprint(
  ctx: TerrainContext,
  x: number,
  z: number,
  footprintWidth: number,
  footprintDepth: number,
  accept: CellAccept
): boolean {
  if (
    footprintWidth <= 0 || footprintDepth <= 0 ||
    x < 1 || z < 1 ||
    x + footprintWidth > ctx.width - 1 ||
    z + footprintDepth > ctx.depth - 1
  ) {
    return false;
  }
  for (let dz = 0; dz < footprintDepth; dz++) {
    for (let dx = 0; dx < footprintWidth; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      const flat = cx + cz * ctx.width;
      if (ctx.seaMask[flat] !== 0) return false;
      if (ctx.reserved[flat] !== 0 || ctx.used[flat] !== 0) return false;
      if (isExcluded(ctx, cx, cz)) return false;
      if (!accept(ctx.surface[flat] as SurfaceType, ctx.elevation[flat])) return false;
    }
  }
  const delta = footprintMaxDelta(
    ctx.width, ctx.depth, ctx.elevation, x, z, footprintWidth, footprintDepth
  );
  return delta >= 0 && delta <= HEIGHTMAP.maxFlatDelta;
}

function hasUsedWithin(ctx: TerrainContext, x: number, z: number, spacingSq: number): boolean {
  const reach = Math.ceil(Math.sqrt(spacingSq));
  for (let dz = -reach; dz <= reach; dz++) {
    const nz = z + dz;
    if (nz < 0 || nz >= ctx.depth) continue;
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dz * dz >= spacingSq) continue;
      const nx = x + dx;
      if (nx < 0 || nx >= ctx.width) continue;
      if (ctx.used[nx + nz * ctx.width] !== 0) return true;
    }
  }
  return false;
}

export function scatterObjects(
  ctx: TerrainContext,
  objects: NaturalObjectSpec[],
  type: NaturalObjectType,
  count: number,
  attempts: number,
  spacingCells: number,
  minCoastCells: number,
  avoidMountainBuffer: boolean,
  accept: CellAccept
): void {
  const spacingSq = spacingCells * spacingCells;
  const cfg = naturalObjectConfig(type);
  let placed = 0;
  for (let attempt = 0; attempt < attempts && placed < count; attempt++) {
    const point: GridPoint = randomDiscPoint(ctx.rng, ctx.centerX, ctx.centerZ, ctx.radius);
    const x = point.x;
    const z = point.z;
    if (x < 1 || z < 1 || x >= ctx.width - 1 || z >= ctx.depth - 1) continue;
    const flat = x + z * ctx.width;
    if (ctx.seaMask[flat] !== 0) continue;
    if (ctx.reserved[flat] !== 0) continue;
    if (avoidMountainBuffer && ctx.mountainBuffer[flat] !== 0) continue;
    if (ctx.coastDistance[flat] <= minCoastCells) continue;
    if (isExcluded(ctx, x, z)) continue;
    if (hasUsedWithin(ctx, x, z, spacingSq)) continue;
    if (!canPlaceFootprint(
      ctx, x, z, cfg.footprintWidth, cfg.footprintDepth, accept
    )) continue;
    objects.push(makeObjectSpec(ctx, type, x, z));
    markFootprintUsed(ctx, x, z, cfg.footprintWidth, cfg.footprintDepth);
    placed++;
  }
}

function surfaceIsDrySand(surface: SurfaceType): boolean {
  return surface === SurfaceType.DrySand;
}

function surfaceIsGrass(surface: SurfaceType): boolean {
  return surface === SurfaceType.Grass;
}

export function placeOreVeins(ctx: TerrainContext, objects: NaturalObjectSpec[]): void {
  const cfg = terrainConfig.oreVeins;
  const count = clamp(
    Math.round(ctx.radius * cfg.countPerRadius), cfg.minVeins, cfg.maxVeins
  );
  scatterObjects(
    ctx, objects, NaturalObjectType.OreVein, count, count * cfg.attemptsPerVein,
    cfg.spacingCells, 0, false,
    (surface, elevation) =>
      surface === SurfaceType.Rock &&
      elevation === HEIGHTMAP.slopeElevation &&
      elevation >= cfg.minTopY
  );
}

export function placeForestTrees(ctx: TerrainContext, objects: NaturalObjectSpec[]): void {
  const cfg = terrainConfig.grove;
  const count = clamp(
    Math.round(ctx.radius * cfg.forestCountPerRadius),
    cfg.minForestTrees, cfg.maxForestTrees
  );
  scatterObjects(
    ctx, objects, NaturalObjectType.ForestTree, count, count * cfg.forestAttemptsPerTree,
    cfg.forestSpacingCells, 0, true,
    (surface) => surfaceIsGrass(surface)
  );
}

export function placeBeachProps(ctx: TerrainContext, objects: NaturalObjectSpec[]): void {
  const cfg = terrainConfig.beach;
  const count = clamp(
    Math.round(ctx.radius * cfg.palmCountPerRadius), cfg.minPalms, cfg.maxPalms
  );
  scatterObjects(
    ctx, objects, NaturalObjectType.PalmTree, count, count * cfg.palmAttemptsPerProp,
    cfg.palmSpacingCells, cfg.palmMinCoastCells, false,
    (surface) => surfaceIsDrySand(surface)
  );
}

export function placeBoulders(ctx: TerrainContext, objects: NaturalObjectSpec[]): void {
  const cfg = terrainConfig.boulders;
  const count = clamp(
    Math.round(ctx.radius * cfg.countPerRadius), cfg.minBoulders, cfg.maxBoulders
  );
  scatterObjects(
    ctx, objects, NaturalObjectType.Boulder, count, count * cfg.attemptsPerBoulder,
    cfg.spacingCells, cfg.minCoastCells, false,
    (surface, elevation) =>
      surface === SurfaceType.DrySand ||
      surface === SurfaceType.Grass ||
      (surface === SurfaceType.Rock && elevation === HEIGHTMAP.slopeElevation)
  );
}
