import { CropRules, SUGAR_CANE_CROP, WHEAT_CROP } from "../../terrain/TerrainConfig";

/** Growth rules grown by one field-farm building; crops are internal farm state. */
export class FarmCropDef {
  public constructor(
    public readonly name: string,
    public readonly rules: CropRules
  ) {}
}

export const CANE_FARM_CROP = new FarmCropDef("SugarCane", SUGAR_CANE_CROP);
export const WHEAT_FARM_CROP = new FarmCropDef("Wheat", WHEAT_CROP);
