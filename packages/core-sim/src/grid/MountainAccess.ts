import { GenerationContext } from "./TerrainContext";
import {
  inMountainReach, MountainFacing, MountainKind, MountainMassifLayout
} from "./MountainLayout";

/**
 * Reserves a three-cell-wide lane from a bay mouth across the terraces until it
 * reaches the grove. Heights may change by at most one block along every lane.
 */
export function planAccess(
  ctx: GenerationContext,
  layout: MountainMassifLayout,
  anchorX: number,
  anchorZ: number,
  facing: MountainFacing,
  padTopY: number
): number[] | null {
  const grid = ctx.grid;
  const gridWidth = grid.width;
  const maxSteps = 26;
  const cells: number[] = [];
  let previous = [padTopY, padTopY, padTopY];
  let enteredGrove = false;
  for (let step = 1; step <= maxSteps; step++) {
    const baseX = anchorX + facing.fx * step;
    const baseZ = anchorZ + facing.fz * step;
    const next = [1, 1, 1];
    let allGrove = true;
    for (let lane = -1; lane <= 1; lane++) {
      const x = baseX + facing.tx * lane;
      const z = baseZ + facing.tz * lane;
      if (!inMountainReach(ctx, x, z)) return null;
      const flat = z * gridWidth + x;
      const kind = layout.kind[flat];
      if (kind === MountainKind.Cliff || ctx.reserved[flat] !== 0) return null;
      const height = kind === MountainKind.None ? 1 : layout.top[flat];
      if (Math.abs(height - previous[lane + 1]) > 1) return null;
      if (kind !== MountainKind.None) allGrove = false;
      next[lane + 1] = height;
      cells.push(flat);
    }
    previous = next;
    if (allGrove) {
      enteredGrove = true;
      break;
    }
  }
  if (!enteredGrove) return null;
  return cells.length >= 3 ? cells : null;
}
