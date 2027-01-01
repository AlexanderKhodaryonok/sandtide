import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Stamps gold and coal into doubloons for the island's late-tier economy. */
export class Mint extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Mint, x, y, z, rotation);
  }
}
