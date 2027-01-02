import { FarmFieldPlan } from "../../world/PlacementTypes";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { CANE_FARM_CROP } from "./FarmCrop";
import { FieldFarm } from "./FieldFarm";

/** Living sugar cane plantation: a planter tends three circular fields around the hut. */
export class CaneFarm extends FieldFarm {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation, world: BuildingWorld, fieldPlans: readonly FarmFieldPlan[]
  ) {
    super(id, BuildingType.CaneFarm, x, z, elevation, rotation, world, CANE_FARM_CROP, fieldPlans);
  }
}
