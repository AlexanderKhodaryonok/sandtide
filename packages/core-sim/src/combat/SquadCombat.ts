import { BuildingManager } from "../economy/buildings/BuildingManager";
import { DamageCause } from "../world/DamageCause";
import { distanceSqToRect } from "../world/FootprintMath";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import {
  BombExplodedEvent, CombatEvent, EnemyDestroyedEvent, PlayerSquadDestroyedEvent
} from "./CombatEvents";
import {
  distanceSq, findMeleeEnemy, findRangedTarget, incomingPassPermille, isAtTownHall
} from "./CombatTargets";
import { EnemyManager } from "./EnemyManager";
import { EnemySquad } from "./EnemySquad";
import { PlayerSquad } from "./PlayerSquad";
import { Squad } from "./Squad";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";
import { SquadManager } from "./SquadManager";

/** Resolves automatic melee, musket fire, building attacks and area explosions. */
export class SquadCombat {
  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager,
    private readonly squadManager: SquadManager,
    private readonly enemyManager: EnemyManager,
    private readonly buildings: BuildingManager
  ) {}

  public playerIsEngaged(player: PlayerSquad): boolean {
    return findMeleeEnemy(player, this.enemyManager.getAll(), this.world) !== null;
  }

  public rangedTargetFor(enemy: EnemySquad): PlayerSquad | null {
    return findRangedTarget(
      enemy, this.squadManager.getAll(), this.world, this.objects, this.buildings
    );
  }

  public enemyAtTownHall(enemy: EnemySquad): boolean {
    const townHall = this.buildings.townHall;
    return townHall !== null && townHall.isAlive && isAtTownHall(enemy, townHall, this.world);
  }

  /** One 20 Hz combat tick of auto-attacks. */
  public step(tickMs: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    const players = this.squadManager.getAll().slice();

    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (this.squadManager.get(player.id) === null) continue;
      if (!player.isAlive) {
        this.removeDead(player, true, DamageCause.Melee, events);
        continue;
      }
      const target = findMeleeEnemy(player, this.enemyManager.getAll(), this.world);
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
        this.removeDead(enemy, false, DamageCause.Melee, events);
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
        this.buildings.damage(townHall.id, damage, DamageCause.Melee);
      }
    }
    return events;
  }

  /** Damages whole entities in a blast radius, once per entity, and removes the bomber. */
  public explodeBomber(enemy: EnemySquad, radius: number, damage: number): CombatEvent[] {
    const events: CombatEvent[] = [];
    const hitBuildingIds: number[] = [];
    const hitObjectIds: number[] = [];
    const hitSquadIds: number[] = [];
    const radiusSq = radius * radius + 1e-9;

    const allBuildings = this.buildings.getAll();
    for (let i = 0; i < allBuildings.length; i++) {
      const building = allBuildings[i];
      if (!building.isAlive || building.maxHp <= 0) continue;
      const distance = distanceSqToRect(
        enemy.x, enemy.z, building.x, building.z, building.def.size, building.def.size
      );
      if (distance > radiusSq) continue;
      if (this.buildings.damage(building.id, damage, DamageCause.Bomb) > 0) {
        hitBuildingIds.push(building.id);
      }
    }

    const allObjects = this.objects.all();
    for (let i = 0; i < allObjects.length; i++) {
      const object = allObjects[i];
      if (!object.alive || object.hp <= 0) continue;
      const distance = distanceSqToRect(
        enemy.x, enemy.z, object.anchorX, object.anchorZ,
        object.footprintWidth, object.footprintDepth
      );
      if (distance > radiusSq) continue;
      hitObjectIds.push(object.id);
      this.objects.damage(object.id, damage, DamageCause.Bomb);
    }

    const players = this.squadManager.getAll().slice();
    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      if (!player.isAlive) continue;
      if (distanceSq(enemy.x, enemy.z, player.x, player.z) > radiusSq) continue;
      hitSquadIds.push(player.id);
      this.damagePlayer(player, damage, DamageCause.Bomb, events);
    }

    const exploded: BombExplodedEvent = {
      type: "BOMB_EXPLODED",
      enemyId: enemy.id,
      x: enemy.x,
      z: enemy.z,
      radius,
      hitBuildingIds,
      hitObjectIds,
      hitSquadIds
    };
    events.push(exploded);
    enemy.killAll();
    const destroyed = this.enemyManager.destroy(enemy.id, DamageCause.Bomb);
    if (destroyed !== null) events.push(destroyed);
    return events;
  }

  private damageEnemy(
    enemy: EnemySquad, amount: number, cause: DamageCause, events: CombatEvent[]
  ): void {
    if (amount <= 0) return;
    enemy.takeDamage(amount);
    if (!enemy.isAlive) this.removeDead(enemy, false, cause, events);
  }

  private damagePlayer(
    player: PlayerSquad, amount: number, cause: DamageCause, events: CombatEvent[]
  ): void {
    if (amount <= 0) return;
    player.takeDamage(amount);
    if (!player.isAlive) this.removeDead(player, true, cause, events);
  }

  private removeDead(
    squad: Squad, playerSide: boolean, cause: DamageCause, events: CombatEvent[]
  ): void {
    if (playerSide) {
      const player = squad as PlayerSquad;
      if (!this.squadManager.remove(player.id)) return;
      const destroyed: PlayerSquadDestroyedEvent = {
        type: "SQUAD_DESTROYED", squadId: player.id,
        x: player.x, z: player.z, cause
      };
      events.push(destroyed);
    } else {
      const dead: EnemyDestroyedEvent | null =
        this.enemyManager.destroy((squad as EnemySquad).id, cause);
      if (dead !== null) events.push(dead);
    }
  }

  private face(squad: Squad, targetX: number, targetZ: number): void {
    const facing: SquadFacing | null = squadFacingFromVector(targetX - squad.x, targetZ - squad.z);
    if (facing !== null) squad.facing = facing;
  }
}
