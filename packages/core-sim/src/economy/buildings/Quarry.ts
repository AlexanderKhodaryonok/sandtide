import { VoxelGrid } from "../../grid/VoxelGrid";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { DepositMine } from "./DepositMine";

/** Quarries granite out of a real deposit, fed by any Food resource or Rum boost. */
export class Quarry extends DepositMine {
  constructor(
    id: number, x: number, y: number, z: number,
    source?: BuildingWorld | VoxelGrid,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Quarry, x, y, z, source, rotation);
  }
}
