import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Shore-side fishing hut that produces one Fish per production cycle. */
export class FishermanHut extends Workshop {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.FishermanHut, x, z, elevation, rotation);
  }
}
