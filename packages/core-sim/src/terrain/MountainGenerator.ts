import { MOUNTAIN } from "./TerrainConfig";
import { TerrainContext } from "./TerrainContext";
import { SurfaceType } from "./HeightmapGrid";
import { buildMountainField } from "./MountainField";
import { carveMountainBays } from "./MountainBays";
import { MountainKind, MountainLayout } from "./MountainLayout";

/**
 * Deterministic interior massifs: high rock cores, walkable foothill aprons,
 * carved mine yards with access lanes and their reserved sites.
 */
export function generateMountains(ctx: TerrainContext, seed: number): MountainLayout {
  const layout = buildMountainField(ctx, seed);
  carveMountainBays(ctx, layout, MOUNTAIN.massifs);
  writeMountainCells(ctx, layout);
  markTreeBuffer(ctx, layout);
  return layout;
}

function writeMountainCells(ctx: TerrainContext, layout: MountainLayout): void {
  for (let flat = 0; flat < layout.kind.length; flat++) {
    if (layout.kind[flat] === MountainKind.None) continue;
    ctx.surface[flat] = SurfaceType.Rock;
    ctx.elevation[flat] = layout.top[flat];
  }
}

/** Keeps trees and flat-land deposits slightly away from rock feet and cliff edges. */
function markTreeBuffer(ctx: TerrainContext, layout: MountainLayout): void {
  const radius = MOUNTAIN.treeBufferCells;
  for (let flat = 0; flat < layout.kind.length; flat++) {
    if (layout.kind[flat] === MountainKind.None) continue;
    const x = flat % ctx.width;
    const z = (flat / ctx.width) | 0;
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dz * dz > radius * radius) continue;
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= ctx.width || nz >= ctx.depth) continue;
        const nf = nx + nz * ctx.width;
        if (layout.kind[nf] === MountainKind.None) ctx.mountainBuffer[nf] = 1;
      }
    }
  }
}
