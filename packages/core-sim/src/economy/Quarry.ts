import { BuildingType } from "./EconomyConfig";
import { Workshop } from "./Workshop";

/** Digs cannonballs for the island's guns, two for every barrel of rum it burns. */
export class Quarry extends Workshop {
  constructor(id: number, x: number, y: number, z: number) {
    super(id, BuildingType.Quarry, x, y, z);
  }
}
