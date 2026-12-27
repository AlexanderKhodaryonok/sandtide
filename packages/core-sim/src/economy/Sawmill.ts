import { BuildingType } from "./EconomyConfig";
import { Workshop } from "./Workshop";

/** Makes planks out of nothing but time: the island's only source of building material. */
export class Sawmill extends Workshop {
  constructor(id: number, x: number, y: number, z: number) {
    super(id, BuildingType.Sawmill, x, y, z);
  }
}
