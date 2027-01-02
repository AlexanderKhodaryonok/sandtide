import terrainConfig from "../../../shared-data/terrain.json";
import { PropType } from "./PropType";

export {
  CropRules, FORESTRY, SUGAR_CANE_CROP, WHEAT_CROP
} from "../terrain/TerrainConfig";

import {
  CropRules, SUGAR_CANE_CROP, WHEAT_CROP
} from "../terrain/TerrainConfig";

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
