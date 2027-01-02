import roadsConfig from "../../../../shared-data/roads.json";
import { BuildingAccessLayout } from "./BuildingAccess";
import { BuildingRotation } from "./BuildingDef";

export interface BoardwalkCell {
  readonly x: number;
  readonly z: number;
}

/**
 * Shore connection of a water-footprint building. The corridor starts just
 * outside the footprint's access side and runs straight to the first land
 * cell; its last entry is that landing cell.
 */
export interface BoardwalkPlan {
  /** Cells from the footprint edge through the landing cell, inclusive. */
  readonly length: number;
  readonly landingX: number;
  readonly landingZ: number;
  /** Grid direction from the footprint toward the shore. */
  readonly dirX: number;
  readonly dirZ: number;
  readonly cells: readonly BoardwalkCell[];
}

function quarterTurns(rotation: BuildingRotation): number {
  const step = Math.trunc(rotation) % 4;
  return step < 0 ? step + 4 : step;
}

/** Grid direction from a footprint toward its access side, base south rotated by quarter turns. */
export function accessDirection(rotation: BuildingRotation): { x: number; z: number } {
  switch (quarterTurns(rotation)) {
    case 1: return { x: 1, z: 0 };
    case 2: return { x: 0, z: -1 };
    case 3: return { x: -1, z: 0 };
    default: return { x: 0, z: 1 };
  }
}

/** Road-side door and lantern points where the boardwalk reaches the shore cell. */
export function boardwalkAccessLayout(plan: BoardwalkPlan): BuildingAccessLayout {
  const deci = roadsConfig.deciPerCell;
  const inset = Math.max(1, Math.round(deci * 0.4));
  const door = { x: plan.landingX * deci, z: plan.landingZ * deci };
  return {
    door,
    lantern: { x: door.x + plan.dirX * inset, z: door.z + plan.dirZ * inset }
  };
}
