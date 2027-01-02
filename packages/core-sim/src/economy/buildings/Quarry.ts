import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { DepositMine } from "./DepositMine";

/** Quarries granite out of a real deposit, fed by any Food resource or Rum boost. */
export class Quarry extends DepositMine {
  constructor(
    id: number, x: number, z: number, elevation: number,
    world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Quarry, x, z, elevation, world, rotation);
  }
}
