import { Walker, WalkerPos } from "../units/Walker";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { SquadFacing } from "./SquadTypes";

const MS_PER_SECOND = 1000;

/** Balance numbers shared by player and enemy squads. */
export interface SquadStats {
  readonly unitCount: number;
  readonly unitHp: number;
  readonly damagePerSec: number;
  readonly speedCellsPerSec: number;
  readonly frontDamageBlock: number;
}

/**
 * A grid-snapped group of mini-units with individual hit points. Movement and
 * per-unit casualties live here; player and enemy managers add their own AI.
 */
export abstract class Squad extends Walker {
  public readonly unitHp: Uint16Array;
  public facing: SquadFacing;
  private attackChargeMilli = 0;

  protected constructor(
    public readonly id: number,
    public readonly stats: SquadStats,
    world: WorldState,
    objects: NaturalObjectManager,
    pathfinder: HeightmapPathfinder,
    spawn: WalkerPos,
    facing: SquadFacing
  ) {
    const stepMs = Math.round(MS_PER_SECOND / stats.speedCellsPerSec);
    super(world, objects, pathfinder, spawn, { walkMsPerCell: stepMs, climbMsPerCell: stepMs });
    this.facing = facing;
    this.unitHp = new Uint16Array(stats.unitCount);
    this.unitHp.fill(stats.unitHp);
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
    return this.stats.unitCount * this.stats.unitHp;
  }

  public get isAlive(): boolean {
    return this.totalHp > 0;
  }

  /**
   * Applies a single hit to the mini-units in front order; excess damage spills
   * into the next living unit. Returns the hit points actually removed.
   */
  public takeDamage(amount: number): number {
    let left = Math.max(0, Math.floor(amount));
    let removed = 0;
    for (let i = 0; i < this.unitHp.length && left > 0; i++) {
      if (this.unitHp[i] === 0) continue;
      const hit = Math.min(this.unitHp[i], left);
      this.unitHp[i] -= hit;
      left -= hit;
      removed += hit;
    }
    return removed;
  }

  /** Applies the same damage to every still-living mini-unit (area attacks). */
  public takeDamageToAll(amount: number): number {
    const hit = Math.max(0, Math.floor(amount));
    let removed = 0;
    for (let i = 0; i < this.unitHp.length; i++) {
      if (this.unitHp[i] === 0) continue;
      const dealt = Math.min(this.unitHp[i], hit);
      this.unitHp[i] -= dealt;
      removed += dealt;
    }
    return removed;
  }

  public killAll(): void {
    this.unitHp.fill(0);
  }

  /**
   * Accumulates continuous DPS in thousandths of a hit point for this tick and
   * returns the whole points ready to be dealt. passPermille applies front block.
   */
  public chargeAttack(dpsPerSec: number, tickMs: number, passPermille = 1000): number {
    this.attackChargeMilli += Math.floor((dpsPerSec * tickMs * passPermille) / 1000);
    const whole = Math.floor(this.attackChargeMilli / 1000);
    this.attackChargeMilli -= whole * 1000;
    return whole;
  }
}
