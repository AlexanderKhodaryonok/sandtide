import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Ferments sugar cane into rum, the fuel mines run on. */
export class Distillery extends Workshop {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Distillery, x, z, elevation, rotation);
  }
}
