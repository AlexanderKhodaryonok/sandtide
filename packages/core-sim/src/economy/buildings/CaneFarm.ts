import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Grows sugar cane on grove soil; the distillery turns it into rum. */
export class CaneFarm extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.CaneFarm, x, y, z, rotation);
  }
}
