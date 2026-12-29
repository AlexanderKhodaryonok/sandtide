import { Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { MoveStatus } from "../units/Walker";
import { EnemySquadDef, getEnemySquadDef, EnemySquadType } from "./EnemySquadTypes";
import { Squad } from "./Squad";
import { SquadFacing } from "./SquadTypes";

export enum EnemyGoalKind {
  None = 0,
  TownHall = 1,
  Wall = 2
}

/** One hostile landing party, with the small amount of AI state its goal needs. */
export class EnemySquad extends Squad {
  public readonly def: EnemySquadDef;
  public aiGoalKind: EnemyGoalKind = EnemyGoalKind.None;
  public aiTargetX = -1;
  public aiTargetY = -1;
  public aiTargetZ = -1;
  public aiStandX = -1;
  public aiStandY = -1;
  public aiStandZ = -1;
  public aiNextThinkTick = 0;

  public constructor(
    id: number,
    public readonly type: EnemySquadType,
    grid: VoxelGrid,
    pathfinder: Pathfinder,
    spawn: { x: number; y: number; z: number },
    facing: SquadFacing = SquadFacing.South
  ) {
    const def = getEnemySquadDef(type);
    super(id, def, grid, pathfinder, spawn, facing);
    this.def = def;
  }

  public orderMove(x: number, y: number, z: number, facing?: SquadFacing): MoveStatus {
    const status = this.moveTo(x, y, z);
    if (status !== MoveStatus.Rejected && facing !== undefined) this.facing = facing;
    return status;
  }
}
