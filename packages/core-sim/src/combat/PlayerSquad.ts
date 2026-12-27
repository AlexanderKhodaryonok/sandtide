import { Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { MoveStatus, Walker } from "../units/Walker";
import { getPlayerSquadDef, PlayerSquadDef, SquadFacing, SquadType } from "./SquadTypes";

const MS_PER_SECOND = 1000;

/**
 * A player squad occupying one cell: a group of mini-units that walks together
 * along Pathfinder routes, at the combat tick of the SimulationEngine. Its hit
 * points stay per unit so later combat can remove individual miniatures.
 */
export class PlayerSquad extends Walker {
  public facing: SquadFacing;
  public readonly unitHp: Uint16Array;
  public readonly def: PlayerSquadDef;

  public constructor(
    public readonly id: number,
    public readonly type: SquadType,
    grid: VoxelGrid,
    pathfinder: Pathfinder,
    spawn: { x: number; y: number; z: number },
    facing: SquadFacing = SquadFacing.South
  ) {
    const def = getPlayerSquadDef(type);
    // Balance gives one speed per squad; climbing uses the same pace.
    const stepMs = Math.round(MS_PER_SECOND / def.speedCellsPerSec);
    super(grid, pathfinder, spawn, { walkMsPerCell: stepMs, climbMsPerCell: stepMs });
    this.def = def;
    this.facing = facing;
    this.unitHp = new Uint16Array(def.unitCount);
    this.unitHp.fill(def.unitHp);
  }

  public get aliveCount(): number {
    let alive = 0;
    for (let i = 0; i < this.unitHp.length; i++) {
      if (this.unitHp[i] > 0) alive++;
    }
    return alive;
  }

  public get totalHp(): number {
    let hp = 0;
    for (let i = 0; i < this.unitHp.length; i++) hp += this.unitHp[i];
    return hp;
  }

  public get maxTotalHp(): number {
    return this.def.unitCount * this.def.unitHp;
  }

  /**
   * Sends the squad to a cell and optionally turns it. A refused order changes
   * neither the route nor the facing.
   */
  public orderMove(x: number, y: number, z: number, facing?: SquadFacing): MoveStatus {
    const status = this.moveTo(x, y, z);
    if (status !== MoveStatus.Rejected && facing !== undefined) {
      this.facing = facing;
    }
    return status;
  }
}
