import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { CANE_FARM_CROP } from "./FarmCrop";
import { FieldFarm } from "./FieldFarm";

/** Living sugar cane plantation: a planter tends three circular fields around the hut. */
export class CaneFarm extends FieldFarm {
  constructor(
    id: number, x: number, y: number, z: number,
    world: BuildingWorld, rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.CaneFarm, x, y, z, world, rotation, CANE_FARM_CROP);
  }
}
