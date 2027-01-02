import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Turns iron and coal into cannonballs for the island's falconets. */
export class PowderMill extends Workshop {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.PowderMill, x, z, elevation, rotation);
  }
}
