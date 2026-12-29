import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Mines coal out of rock, fed by any Food resource or Rum boost. */
export class CoalMine extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.CoalMine, x, y, z, rotation);
  }
}
