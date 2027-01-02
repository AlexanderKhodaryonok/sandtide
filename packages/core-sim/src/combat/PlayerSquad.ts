import { MoveStatus } from "../units/Walker";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { Squad } from "./Squad";
import { getPlayerSquadDef, PlayerSquadDef, SquadFacing, SquadType } from "./SquadTypes";

/**
 * A player squad occupying one cell: a group of mini-units that walks together
 * along Pathfinder routes, at the combat tick of the SimulationEngine. Its hit
 * points stay per unit so combat removes individual miniatures.
 */
export class PlayerSquad extends Squad {
  public readonly def: PlayerSquadDef;

  public constructor(
    id: number,
    public readonly type: SquadType,
    world: WorldState,
    objects: NaturalObjectManager,
    pathfinder: HeightmapPathfinder,
    spawn: { x: number; z: number },
    facing: SquadFacing = SquadFacing.South
  ) {
    const def = getPlayerSquadDef(type);
    // Balance gives one speed per squad; climbing uses the same pace.
    super(id, def, world, objects, pathfinder, spawn, facing);
    this.def = def;
  }

  /**
   * Sends the squad to a cell and optionally turns it. A refused order changes
   * neither the route nor the facing.
   */
  public orderMove(x: number, z: number, facing?: SquadFacing): MoveStatus {
    const status = this.moveTo(x, z);
    if (status !== MoveStatus.Rejected && facing !== undefined) {
      this.facing = facing;
    }
    return status;
  }
}
