import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Ferments sugar cane into rum, the fuel mines run on. */
export class Distillery extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Distillery, x, y, z, rotation);
  }
}
