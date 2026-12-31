import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Smelts iron ore and coal into iron for weapons and defences. */
export class Smeltery extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Smeltery, x, y, z, rotation);
  }
}
