import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { MoveStatus } from "../units/Walker";
import { EnemySquadDef, getEnemySquadDef, EnemySquadType } from "./EnemySquadTypes";
import { Squad } from "./Squad";
import { SquadFacing } from "./SquadTypes";

export enum EnemyGoalKind {
  None = 0,
  TownHall = 1,
  Building = 2,
  Object = 3
}

/** One hostile landing party, with the small amount of AI state its goal needs. */
export class EnemySquad extends Squad {
  public readonly def: EnemySquadDef;
  public aiGoalKind: EnemyGoalKind = EnemyGoalKind.None;
  public aiTargetId = -1;
  public aiStandX = -1;
  public aiStandZ = -1;
  public aiNextThinkTick = 0;

  public constructor(
    id: number,
    public readonly type: EnemySquadType,
    world: WorldState,
    objects: NaturalObjectManager,
    pathfinder: HeightmapPathfinder,
    spawn: { x: number; z: number },
    facing: SquadFacing = SquadFacing.South
  ) {
    const def = getEnemySquadDef(type);
    super(id, def, world, objects, pathfinder, spawn, facing);
    this.def = def;
  }

  public orderMove(x: number, z: number, facing?: SquadFacing): MoveStatus {
    const status = this.moveTo(x, z);
    if (status !== MoveStatus.Rejected && facing !== undefined) this.facing = facing;
    return status;
  }
}
