import { initialGrowthOf, naturalObjectConfig } from "./TerrainConfig";
import { TerrainContext } from "./TerrainContext";
import {
  MountainYard, NaturalObjectSpec, NaturalObjectType
} from "./TerrainSpecs";

/** Builds a deterministic natural-object spec at a valid flat anchor. */
export function makeObjectSpec(
  ctx: TerrainContext, type: NaturalObjectType, x: number, z: number
): NaturalObjectSpec {
  const cfg = naturalObjectConfig(type);
  return {
    type,
    anchorX: x,
    anchorZ: z,
    footprint: { width: cfg.footprintWidth, depth: cfg.footprintDepth },
    height: ctx.elevation[x + z * ctx.width],
    maxHp: cfg.maxHp,
    growth: initialGrowthOf(type)
  };
}

/** Marks every cell of a footprint as occupied for later prop placement. */
export function markFootprintUsed(
  ctx: TerrainContext, x: number, z: number, footprintWidth: number, footprintDepth: number
): void {
  for (let dz = 0; dz < footprintDepth; dz++) {
    for (let dx = 0; dx < footprintWidth; dx++) {
      const nx = x + dx;
      const nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= ctx.width || nz >= ctx.depth) continue;
      ctx.used[nx + nz * ctx.width] = 1;
    }
  }
}

/** Places the guaranteed ore veins and granite clusters of carved mountain yards. */
export function placeYardDeposits(
  ctx: TerrainContext,
  sites: readonly MountainYard[],
  objects: NaturalObjectSpec[]
): void {
  for (let s = 0; s < sites.length; s++) {
    const site = sites[s];
    if (site.deposit === NaturalObjectType.None) continue;
    const cfg = naturalObjectConfig(site.deposit);
    for (let i = 0; i < site.depositCells.length; i++) {
      const flat = site.depositCells[i];
      const x = flat % ctx.width;
      const z = (flat / ctx.width) | 0;
      objects.push(makeObjectSpec(ctx, site.deposit, x, z));
      markFootprintUsed(ctx, x, z, cfg.footprintWidth, cfg.footprintDepth);
    }
  }
}
