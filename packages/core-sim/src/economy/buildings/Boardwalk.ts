import roadsConfig from "../../../../shared-data/roads.json";
import { BlockType, isSolidBlock } from "../../grid/BlockType";
import { isCropProp } from "../../grid/PropType";
import { NO_BUILDING, VoxelGrid } from "../../grid/VoxelGrid";
import { BuildingAccessLayout, computeBuildingAccess } from "./BuildingAccess";
import { BuildingDef, BuildingRotation } from "./BuildingDef";
import { terrainOfBlock } from "./Terrain";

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

/** Along-wall offset vector matching the rotated access side. */
function offsetVector(rotation: BuildingRotation, offset: number): { x: number; z: number } {
  switch (quarterTurns(rotation)) {
    case 1: return { x: 0, z: -offset };
    case 2: return { x: -offset, z: 0 };
    case 3: return { x: 0, z: offset };
    default: return { x: offset, z: 0 };
  }
}

/**
 * Finds the straight boardwalk from a water-footprint building's access side to
 * the first shore cell. Requires at least one open water cell before landing;
 * trees on the landing cell are allowed and cleared when the building is placed.
 */
export function findBoardwalkPlan(
  grid: VoxelGrid, def: BuildingDef, x: number, y: number, z: number,
  rotation: BuildingRotation
): BoardwalkPlan | null {
  if (!def.waterFootprint || def.boardwalkMaxLength < 2 || y < 1) return null;
  const dir = accessDirection(rotation);
  const off = offsetVector(rotation, def.accessOffset);
  const edge = (def.size + 1) / 2;
  const startX = Math.round(x + (def.size - 1) / 2 + off.x + dir.x * edge);
  const startZ = Math.round(z + (def.size - 1) / 2 + off.z + dir.z * edge);
  const cells: BoardwalkCell[] = [];

  for (let k = 1; k <= def.boardwalkMaxLength; k++) {
    const cx = startX + dir.x * (k - 1);
    const cz = startZ + dir.z * (k - 1);
    if (cx < 0 || cz < 0 || cx >= grid.width || cz >= grid.depth) return null;
    const below = grid.blockType[grid.getIndex(cx, y - 1, cz)] as BlockType;
    if (isSolidBlock(below) && below !== BlockType.CliffRock) {
      // The dock must stand in water with at least one water cell before the shore.
      if (k < 2) return null;
      if (!def.allowsTerrain(terrainOfBlock(below))) return null;
      if (!grid.isStandable(cx, y, cz, true)) return null;
      if (isCropProp(grid.getPropType(cx, y, cz)) || grid.hasFieldCell(cx, y, cz)) return null;
      cells.push({ x: cx, z: cz });
      return { length: k, landingX: cx, landingZ: cz, dirX: dir.x, dirZ: dir.z, cells };
    }

    const flat = grid.getFlatIndex(cx, cz);
    if (grid.seaMask[flat] !== 1) return null;
    if (grid.buildingId[grid.getIndex(cx, y, cz)] !== NO_BUILDING) return null;
    if (!grid.isCellVacant(cx, y, cz, true)) return null;
    cells.push({ x: cx, z: cz });
  }
  return null;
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

/** Access layout for placement previews; water buildings point at their shore landing. */
export function computeBuildingAccessOnGrid(
  grid: VoxelGrid, def: BuildingDef, x: number, y: number, z: number,
  rotation: BuildingRotation
): BuildingAccessLayout {
  if (!def.waterFootprint) return computeBuildingAccess(def, x, z, rotation);
  const plan = findBoardwalkPlan(grid, def, x, y, z, rotation);
  return plan === null
    ? computeBuildingAccess(def, x, z, rotation)
    : boardwalkAccessLayout(plan);
}
