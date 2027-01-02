import { HEIGHTMAP } from "./TerrainConfig";
import { TerrainContext } from "./TerrainContext";
import {
  inMountainReach, MountainFacing, MountainKind, MountainLayout
} from "./MountainLayout";

/**
 * Reserves a three-cell-wide lane from a yard mouth to the grove. Every lane cell
 * stays on walkable ground and steps by at most maxWalkableStep along the lane.
 */
export function planAccess(
  ctx: TerrainContext,
  layout: MountainLayout,
  anchorX: number,
  anchorZ: number,
  facing: MountainFacing,
  padElevation: number
): number[] | null {
  const width = ctx.width;
  const maxSteps = HEIGHTMAP.accessMaxSteps;
  const maxStep = HEIGHTMAP.maxWalkableStep;
  const cells: number[] = [];
  let previous = [padElevation, padElevation, padElevation];
  let enteredGrove = false;
  for (let step = 1; step <= maxSteps; step++) {
    const baseX = anchorX + facing.fx * step;
    const baseZ = anchorZ + facing.fz * step;
    const next = [HEIGHTMAP.groveElevation, HEIGHTMAP.groveElevation, HEIGHTMAP.groveElevation];
    let allGrove = true;
    for (let lane = -1; lane <= 1; lane++) {
      const x = baseX + facing.tx * lane;
      const z = baseZ + facing.tz * lane;
      if (!inMountainReach(ctx, x, z)) return null;
      const flat = x + z * width;
      const kind = layout.kind[flat];
      if (kind === MountainKind.Cliff || ctx.reserved[flat] !== 0) return null;
      const height = kind === MountainKind.None
        ? HEIGHTMAP.groveElevation
        : layout.top[flat];
      if (Math.abs(height - previous[lane + 1]) > maxStep) return null;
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
