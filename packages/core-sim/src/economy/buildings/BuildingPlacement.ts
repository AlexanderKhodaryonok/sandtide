import { BlockType, isSolidBlock } from "../../grid/BlockType";
import { RoadGraph } from "../../grid/RoadGraph";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { CellOccupancy, isAccessClear } from "./BuildingAccess";
import { findBoardwalkPlan } from "./Boardwalk";
import { Building } from "./Building";
import { BuildRejectReason, BuildingRotation, BuildingType, getBuildingDef } from "./BuildingDef";
import { findFarmFieldSites } from "./FarmField";
import { checkPlacementRules } from "./PlacementRules";
import { terrainOfBlock } from "./Terrain";
import { Warehouse } from "./Warehouse";

/**
 * Whether a building of the type can go with its corner on the cell, and if not, why:
 * footprint, terrain, water, access, fields, cost and units already standing there.
 */
export function canPlaceBuilding(
  grid: VoxelGrid,
  roads: RoadGraph,
  existing: readonly Building[],
  hub: Warehouse | null,
  type: BuildingType,
  x: number,
  y: number,
  z: number,
  isCellOccupied: CellOccupancy | undefined,
  rotation: BuildingRotation
): BuildRejectReason {
  const def = getBuildingDef(type);
  if (!def.buildable) return BuildRejectReason.NotBuildable;
  let alreadyBuilt = false;
  for (let i = 0; i < existing.length && !alreadyBuilt; i++) {
    alreadyBuilt = existing[i].type === type;
  }
  if (def.unique && alreadyBuilt) return BuildRejectReason.AlreadyBuilt;
  if (x < 0 || z < 0 || y < 1 || x + def.size > grid.width || z + def.size > grid.depth || y + 1 >= grid.height) {
    return BuildRejectReason.OutOfBounds;
  }

  if (def.waterFootprint) {
    // Stilt buildings stand over open sea; their boardwalk reaches the shore.
    for (let dz = 0; dz < def.size; dz++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        if (grid.seaMask[grid.getFlatIndex(cx, cz)] !== 1) {
          return BuildRejectReason.NotInWater;
        }
        const below = grid.blockType[grid.getIndex(cx, y - 1, cz)] as BlockType;
        if (isSolidBlock(below)) return BuildRejectReason.NotInWater;
        if (!grid.isCellVacant(cx, y, cz, true) || !grid.isCellVacant(cx, y + 1, cz, true)) {
          return BuildRejectReason.Obstructed;
        }
      }
    }
    if (findBoardwalkPlan(grid, def, x, y, z, rotation) === null) {
      return BuildRejectReason.NotNearShore;
    }
  } else {
    for (let dz = 0; dz < def.size; dz++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        const support = grid.blockType[grid.getIndex(cx, y - 1, cz)] as BlockType;
        if (!isSolidBlock(support) || support === BlockType.CliffRock) {
          return BuildRejectReason.NoGround;
        }
        if (!def.allowsTerrain(terrainOfBlock(support))) {
          return BuildRejectReason.TerrainNotAllowed;
        }
        // The body needs its own cells and the ones above them free; trees are cleared on build.
        if (!grid.isCellVacant(cx, y, cz, true) || !grid.isCellVacant(cx, y + 1, cz, true)) {
          return BuildRejectReason.Obstructed;
        }
      }
    }

    const special = checkPlacementRules(grid, def, x, z);
    if (special !== BuildRejectReason.None) return special;

    if (!isAccessClear(grid, def, x, y, z, rotation)) return BuildRejectReason.AccessBlocked;
  }
  if (def.fieldCount > 0 && findFarmFieldSites(grid, def, x, y, z, rotation, roads, existing) === null) {
    return BuildRejectReason.NotEnoughFieldSpace;
  }

  for (let r = 0; r < RESOURCE_COUNT; r++) {
    const cost = def.buildCost[r];
    if (cost === 0) continue;
    if (hub === null || hub.getGoodsCount(r as ResourceType) < cost) {
      return BuildRejectReason.NotEnoughResources;
    }
  }

  if (isCellOccupied !== undefined) {
    for (let dz = 0; dz < def.size; dz++) {
      for (let dx = 0; dx < def.size; dx++) {
        if (isCellOccupied(x + dx, y, z + dz)) return BuildRejectReason.UnitInWay;
      }
    }
  }
  return BuildRejectReason.None;
}
