import terrainConfig from "../../../shared-data/terrain.json";
import { PropType } from "./PropType";

/** Shared forestry rules from shared-data/terrain.json. */
export const FORESTRY = {
  landingZoneMaxX: terrainConfig.forestry.landingZoneMaxX,
  entranceClearanceCells: terrainConfig.forestry.entranceClearanceCells,
  minFreeNeighbors: terrainConfig.forestry.minFreeNeighbors,
  saplingGrowth: terrainConfig.forestry.saplingGrowth,
  matureGrowth: terrainConfig.forestry.matureGrowth,
  defaultTreeGrowSec: terrainConfig.forestry.defaultTreeGrowSec
} as const;

/** Sugar cane crop rules from shared-data/terrain.json. */
export const SUGAR_CANE_CROP = {
  maxHp: terrainConfig.props.SugarCaneCrop.maxHp,
  minGrowth: terrainConfig.props.SugarCaneCrop.minGrowth,
  matureGrowth: terrainConfig.props.SugarCaneCrop.matureGrowth,
  growSec: terrainConfig.props.SugarCaneCrop.growSec
} as const;

/** Maximum hit points of a generated prop, from shared-data/terrain.json. */
export function getPropMaxHp(type: PropType): number {
  switch (type) {
    case PropType.PalmTree:
      return terrainConfig.props.PalmTree.maxHp;
    case PropType.ForestTree:
      return terrainConfig.props.ForestTree.maxHp;
    case PropType.Boulder:
      return terrainConfig.props.Boulder.maxHp;
    case PropType.OreVein:
      return terrainConfig.props.OreVein.maxHp;
    case PropType.SugarCaneCrop:
      return terrainConfig.props.SugarCaneCrop.maxHp;
    case PropType.GraniteDeposit:
      return terrainConfig.props.GraniteDeposit.maxHp;
    default:
      return 0;
  }
}
