import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { WHEAT_FARM_CROP } from "./FarmCrop";
import { FieldFarm } from "./FieldFarm";

/** Living wheat farm: a reaper tends three circular fields around the cone barn. */
export class WheatFarm extends FieldFarm {
  constructor(
    id: number, x: number, y: number, z: number,
    world: BuildingWorld, rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.WheatFarm, x, y, z, world, rotation, WHEAT_FARM_CROP);
  }
}
