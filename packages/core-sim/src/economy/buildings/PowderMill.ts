import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Turns granite and coal into cannonballs for the island's falconets. */
export class PowderMill extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.PowderMill, x, y, z, rotation);
  }
}
