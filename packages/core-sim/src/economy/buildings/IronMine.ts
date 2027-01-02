import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { DepositMine } from "./DepositMine";

/** Mines iron ore out of a real OreVein deposit, fed by any Food resource or Rum boost. */
export class IronMine extends DepositMine {
  constructor(
    id: number, x: number, z: number, elevation: number,
    world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.IronMine, x, z, elevation, world, rotation);
  }
}
