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

/** Crop growth rules shared by farm fields and the growth system. */
export interface CropRules {
  readonly maxHp: number;
  readonly minGrowth: number;
  readonly matureGrowth: number;
  readonly growSec: number;
}

/** Sugar cane crop rules from shared-data/terrain.json. */
export const SUGAR_CANE_CROP: CropRules = {
  maxHp: terrainConfig.props.SugarCaneCrop.maxHp,
  minGrowth: terrainConfig.props.SugarCaneCrop.minGrowth,
  matureGrowth: terrainConfig.props.SugarCaneCrop.matureGrowth,
  growSec: terrainConfig.props.SugarCaneCrop.growSec
};

/** Wheat crop rules from shared-data/terrain.json. */
export const WHEAT_CROP: CropRules = {
  maxHp: terrainConfig.props.WheatCrop.maxHp,
  minGrowth: terrainConfig.props.WheatCrop.minGrowth,
  matureGrowth: terrainConfig.props.WheatCrop.matureGrowth,
  growSec: terrainConfig.props.WheatCrop.growSec
};

/** Rules for a crop prop, or null when the prop is not a tended field crop. */
export function getCropRules(type: PropType): CropRules | null {
  if (type === PropType.SugarCaneCrop) return SUGAR_CANE_CROP;
  if (type === PropType.WheatCrop) return WHEAT_CROP;
  return null;
}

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
    case PropType.WheatCrop:
      return terrainConfig.props.WheatCrop.maxHp;
    case PropType.GraniteDeposit:
      return terrainConfig.props.GraniteDeposit.maxHp;
    default:
      return 0;
  }
}
