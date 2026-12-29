import { BuildingRotation, BuildingType } from "./BuildingDef";
import { Workshop } from "./Workshop";

/** Makes planks out of nothing but time: the island's only source of building material. */
export class Sawmill extends Workshop {
  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Sawmill, x, y, z, rotation);
  }
}
