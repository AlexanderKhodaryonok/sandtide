import { findNearestProp, hasWaterWithin } from "../../grid/GridQuery";
import { PropType } from "../../grid/PropType";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { BuildRejectReason, BuildingDef } from "./BuildingTypes";

function footprintHasProp(
  grid: VoxelGrid, x: number, z: number, size: number, type: PropType
): boolean {
  for (let dz = 0; dz < size; dz++) {
    for (let dx = 0; dx < size; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      for (let y = 1; y < grid.height; y++) {
        if (grid.propType[grid.getIndex(cx, y, cz)] === type) return true;
      }
    }
  }
  return false;
}

/** Shore-distance and deposit-proximity rules that depend on the world around a footprint. */
export function checkPlacementRules(
  grid: VoxelGrid, def: BuildingDef, x: number, z: number
): BuildRejectReason {
  if (def.requiresShoreDistanceMax >= 0 &&
    !hasWaterWithin(grid, x, z, def.size, def.requiresShoreDistanceMax)) {
    return BuildRejectReason.NotNearShore;
  }
  if (def.requiresDeposit !== PropType.None) {
    if (footprintHasProp(grid, x, z, def.size, def.requiresDeposit)) {
      return BuildRejectReason.DepositInFootprint;
    }
    const deposit = findNearestProp(
      grid, x, z, def.size, def.workRadius,
      (type, hp) => type === def.requiresDeposit && hp > 0
    );
    if (deposit === null) return BuildRejectReason.NoDeposit;
  }
  return BuildRejectReason.None;
}
