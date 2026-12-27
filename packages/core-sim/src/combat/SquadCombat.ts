import { BuildingManager } from "../economy/buildings/BuildingManager";
import { VoxelGrid } from "../grid/VoxelGrid";
import {
  CombatEvent, DamageCause, PlayerSquadDestroyedEvent, SquadKnockedBackEvent,
  TownHallDamagedEvent, TownHallDestroyedEvent
} from "./CombatEvents";
import {
  findMeleeEnemy, findRangedTarget, incomingPassPermille, isAtTownHall
} from "./CombatTargets";
import { EnemyManager } from "./EnemyManager";
import { EnemySquad } from "./EnemySquad";
import { resolveKnockback } from "./Knockback";
import { PlayerSquad } from "./PlayerSquad";
import { SiegeConfig } from "./SiegeConfig";
import { Squad } from "./Squad";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";
import { SquadManager } from "./SquadManager";
import { SquadSide } from "./SiegeTypes";

/**
 * Resolves automatic melee, musket fire, town hall attacks and sluice-wave impacts.
 * Damage is charged in whole hit points from continuous DPS; dead squads leave
 * their managers immediately so later attackers in the same tick cannot hit them.
 */
export class SquadCombat {
  constructor(
    private readonly grid: VoxelGrid,
    private readonly squadManager: SquadManager,
    private readonly enemyManager: EnemyManager,
    private readonly buildings: BuildingManager,
    private readonly config: SiegeConfig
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

  /**
   * Applies one wave's impact to every squad in its cell, at most once per squad
   * per wave. The wave deals per-unit damage, then knocks survivors back.
   */
  public applyWaveImpact(
    x: number, y: number, z: number, dx: number, dz: number,
    hitPlayers: Set<number>, hitEnemies: Set<number>
  ): CombatEvent[] {
    const events: CombatEvent[] = [];
    const players = this.squadManager.getAll().slice();
    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (!player.isAlive || hitPlayers.has(player.id)) continue;
      if (player.x !== x || player.y !== y || player.z !== z) continue;
      hitPlayers.add(player.id);
      this.waveHit(player, SquadSide.Player, dx, dz, events);
    }
    const enemies = this.enemyManager.getAll().slice();
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive || hitEnemies.has(enemy.id)) continue;
      if (enemy.x !== x || enemy.y !== y || enemy.z !== z) continue;
      hitEnemies.add(enemy.id);
      this.waveHit(enemy, SquadSide.Enemy, dx, dz, events);
    }
    return events;
  }

  private waveHit(squad: Squad, side: SquadSide, dx: number, dz: number, events: CombatEvent[]): void {
    const fromX = squad.x;
    const fromY = squad.y;
    const fromZ = squad.z;
    const waveDamage = this.config.sluiceWave.damagePerUnit;
    squad.takeDamageToAll(waveDamage);
    if (!squad.isAlive) {
      this.removeDead(squad, side, DamageCause.Wave, events);
      return;
    }

    const result = resolveKnockback(
      this.grid, squad, dx, dz, this.config.sluiceWave.knockbackCells, (cx, cy, cz, moving) => {
        const players = this.squadManager.getAll();
        for (let i = 0; i < players.length; i++) {
          const other = players[i];
          if (other === moving || !other.isAlive) continue;
          if (other.x === cx && other.y === cy && other.z === cz) return true;
        }
        const enemies = this.enemyManager.getAll();
        for (let i = 0; i < enemies.length; i++) {
          const other = enemies[i];
          if (other === moving || !other.isAlive) continue;
          if (other.x === cx && other.y === cy && other.z === cz) return true;
        }
        return false;
      }
    );
    squad.displaceTo(result.x, result.y, result.z);

    let fallDamagePerUnit = 0;
    const maxDrop = this.grid.height;
    if (result.deepSea || result.fallHeight > this.config.fall.damageDrop) {
      squad.killAll();
    } else if (result.fallHeight === this.config.fall.damageDrop) {
      fallDamagePerUnit = this.config.fall.damagePerUnit;
      squad.takeDamageToAll(fallDamagePerUnit);
    }

    const killed = !squad.isAlive;
    const knocked: SquadKnockedBackEvent = {
      type: "SQUAD_KNOCKED_BACK",
      side,
      squadId: squad.id,
      fromX, fromY, fromZ,
      toX: result.x, toY: result.y, toZ: result.z,
      fallHeight: result.deepSea ? maxDrop : result.fallHeight,
      waveDamagePerUnit: waveDamage,
      fallDamagePerUnit,
      killed
    };
    events.push(knocked);
    if (killed) {
      const cause = result.deepSea ? DamageCause.DeepSea : DamageCause.Fall;
      this.removeDead(squad, side, cause, events);
    }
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
