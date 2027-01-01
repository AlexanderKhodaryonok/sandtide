import {
  CropRules, SUGAR_CANE_CROP, WHEAT_CROP
} from "../../grid/PropConfig";
import { PropType } from "../../grid/PropType";

/** The prop and growth rules grown by one field-farm building. */
export class FarmCropDef {
  public constructor(
    public readonly propType: PropType,
    public readonly rules: CropRules
  ) {}
}

export const CANE_FARM_CROP = new FarmCropDef(PropType.SugarCaneCrop, SUGAR_CANE_CROP);
export const WHEAT_FARM_CROP = new FarmCropDef(PropType.WheatCrop, WHEAT_CROP);
