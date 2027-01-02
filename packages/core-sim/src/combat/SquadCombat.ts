import { BuildingManager } from "../economy/buildings/BuildingManager";
import { VoxelGrid } from "../grid/VoxelGrid";
import {
  CombatEvent, DamageCause, PlayerSquadDestroyedEvent,
  TownHallDamagedEvent, TownHallDestroyedEvent
} from "./CombatEvents";
import {
  findMeleeEnemy, findRangedTarget, incomingPassPermille, isAtTownHall
} from "./CombatTargets";
import { EnemyManager } from "./EnemyManager";
import { EnemySquad } from "./EnemySquad";
import { PlayerSquad } from "./PlayerSquad";
import { Squad } from "./Squad";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";
import { SquadManager } from "./SquadManager";
import { SquadSide } from "./SiegeTypes";

/**
 * Resolves automatic melee, musket fire and town hall attacks.
 * Damage is charged in whole hit points from continuous DPS; dead squads leave
 * their managers immediately so later attackers in the same tick cannot hit them.
 */
export class SquadCombat {
  constructor(
    private readonly grid: VoxelGrid,
    private readonly squadManager: SquadManager,
    private readonly enemyManager: EnemyManager,
    private readonly buildings: BuildingManager
  ) {}

  public playerIsEngaged(player: PlayerSquad): boolean {
    return findMeleeEnemy(player, this.enemyManager.getAll()) !== null;
  }

  public rangedTargetFor(enemy: EnemySquad): PlayerSquad | null {
    return findRangedTarget(enemy, this.squadManager.getAll(), this.grid);
  }

  public enemyAtTownHall(enemy: EnemySquad): boolean {
    const townHall = this.buildings.townHall;
    return townHall !== null && townHall.isAlive && isAtTownHall(enemy, townHall);
  }

  /** One 20 Hz combat tick of auto-attacks. */
  public step(tickMs: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    const players = this.squadManager.getAll().slice();

    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (this.squadManager.get(player.id) === null) continue;
      if (!player.isAlive) {
        this.removeDead(player, SquadSide.Player, DamageCause.Melee, events);
        continue;
      }
      const target = findMeleeEnemy(player, this.enemyManager.getAll());
      if (target === null) continue;
      this.face(player, target.x, target.z);
      const damage = player.chargeAttack(player.stats.damagePerSec, tickMs);
      this.damageEnemy(target, damage, DamageCause.Melee, events);
    }

    const enemies = this.enemyManager.getAll().slice();
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (this.enemyManager.get(enemy.id) === null) continue;
      if (!enemy.isAlive) {
        this.removeDead(enemy, SquadSide.Enemy, DamageCause.Melee, events);
        continue;
      }
      const target = this.rangedTargetFor(enemy);
      if (target !== null) {
        this.face(enemy, target.x, target.z);
        const pass = incomingPassPermille(target, enemy);
        const damage = enemy.chargeAttack(enemy.stats.damagePerSec, tickMs, pass);
        this.damagePlayer(target, damage, DamageCause.Musket, events);
      } else if (this.enemyAtTownHall(enemy) && enemy.stats.damagePerSec > 0) {
        const townHall = this.buildings.townHall;
        if (townHall === null) continue;
        const size = townHall.def.size;
        this.face(enemy, townHall.x + (size - 1) * 0.5, townHall.z + (size - 1) * 0.5);
        const damage = enemy.chargeAttack(enemy.stats.damagePerSec, tickMs);
        events.push(...this.damageTownHall(damage));
      }
    }
    return events;
  }

  /** Damages the town hall and emits its health/destruction events. */
  public damageTownHall(amount: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    const townHall = this.buildings.townHall;
    if (townHall === null) return events;
    const wasAlive = townHall.isAlive;
    const dealt = townHall.takeDamage(amount);
    if (dealt <= 0) return events;
    const damaged: TownHallDamagedEvent = {
      type: "TOWN_HALL_DAMAGED", x: townHall.x, y: townHall.y, z: townHall.z,
      hp: townHall.hp, maxHp: townHall.maxHp
    };
    events.push(damaged);
    if (wasAlive && !townHall.isAlive) {
      const destroyed: TownHallDestroyedEvent = {
        type: "TOWN_HALL_DESTROYED", x: townHall.x, y: townHall.y, z: townHall.z
      };
      events.push(destroyed);
    }
    return events;
  }

  private damageEnemy(enemy: EnemySquad, amount: number, cause: DamageCause, events: CombatEvent[]): void {
    if (amount <= 0) return;
    enemy.takeDamage(amount);
    if (!enemy.isAlive) this.removeDead(enemy, SquadSide.Enemy, cause, events);
  }

  private damagePlayer(player: PlayerSquad, amount: number, cause: DamageCause, events: CombatEvent[]): void {
    if (amount <= 0) return;
    player.takeDamage(amount);
    if (!player.isAlive) this.removeDead(player, SquadSide.Player, cause, events);
  }

  private removeDead(squad: Squad, side: SquadSide, cause: DamageCause, events: CombatEvent[]): void {
    if (side === SquadSide.Player) {
      const player = squad as PlayerSquad;
      if (!this.squadManager.remove(player.id)) return;
      const destroyed: PlayerSquadDestroyedEvent = {
        type: "SQUAD_DESTROYED", squadId: player.id,
        x: player.x, y: player.y, z: player.z, cause
      };
      events.push(destroyed);
    } else {
      const dead = this.enemyManager.destroy((squad as EnemySquad).id, cause);
      if (dead !== null) events.push(dead);
    }
  }

  private face(squad: Squad, targetX: number, targetZ: number): void {
    const facing: SquadFacing | null = squadFacingFromVector(targetX - squad.x, targetZ - squad.z);
    if (facing !== null) squad.facing = facing;
  }
}
