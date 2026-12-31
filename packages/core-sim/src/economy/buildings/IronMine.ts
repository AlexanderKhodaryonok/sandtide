import { VoxelGrid } from "../../grid/VoxelGrid";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { DepositMine } from "./DepositMine";

/** Mines iron ore out of a real OreVein deposit, fed by any Food resource or Rum boost. */
export class IronMine extends DepositMine {
  constructor(
    id: number, x: number, y: number, z: number,
    source?: BuildingWorld | VoxelGrid,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.IronMine, x, y, z, source, rotation);
  }
}
