import { FarmFieldPlan } from "../../world/PlacementTypes";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { FieldFarm } from "./FieldFarm";
import { WHEAT_FARM_CROP } from "./FarmCrop";

/** Living wheat farm: a reaper tends three circular fields around the cone barn. */
export class WheatFarm extends FieldFarm {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation, world: BuildingWorld, fieldPlans: readonly FarmFieldPlan[]
  ) {
    super(id, BuildingType.WheatFarm, x, z, elevation, rotation, world, WHEAT_FARM_CROP, fieldPlans);
  }
}
