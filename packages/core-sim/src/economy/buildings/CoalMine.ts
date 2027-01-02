import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Mines coal out of endless rock, fed by any Food resource or Rum boost. */
export class CoalMine extends Workshop {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.CoalMine, x, z, elevation, rotation);
  }
}
