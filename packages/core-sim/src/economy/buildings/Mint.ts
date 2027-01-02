import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Stamps gold and coal into doubloons for the island's late-tier economy. */
export class Mint extends Workshop {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Mint, x, z, elevation, rotation);
  }
}
