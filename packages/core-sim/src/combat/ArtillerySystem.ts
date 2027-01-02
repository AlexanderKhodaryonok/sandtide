import { BuildingManager } from "../economy/buildings/BuildingManager";
import { FalconetTurret } from "../economy/buildings/FalconetTurret";
import { ResourceType } from "../economy/resources/Resources";
import { distanceSqToRect } from "../world/FootprintMath";
import { CombatConfig } from "./CombatConfig";
import { CombatEvent, DamageCause } from "./CombatEvents";
import { distanceSq } from "./CombatTargets";
import { EnemyManager } from "./EnemyManager";
import { EnemySquad } from "./EnemySquad";

/** A cannonball already on its way to the marked cell (drawn as a red ground circle). */
export interface PendingShot {
  readonly turretId: number;
  readonly targetX: number;
  readonly targetZ: number;
  ticksLeft: number;
}

interface TurretState {
  cooldownTicks: number;
  pending: PendingShot | null;
}

/**
 * Falconets fire at the nearest hostile squad in range. A shot spends one cannonball
 * from the turret's buffer, locks the target cell, telegraphs it and lands there;
 * a squad that has left the marked cell is missed.
 */
export class ArtillerySystem {
  private readonly states = new Map<number, TurretState>();

  constructor(
    private readonly buildings: BuildingManager,
    private readonly enemies: EnemyManager,
    private readonly config: CombatConfig
  ) {}

  public getTelegraphTicks(): number {
    return this.config.falconet.telegraphTicks;
  }

  public getPendingShots(): readonly PendingShot[] {
    const shots: PendingShot[] = [];
    for (const state of this.states.values()) {
      if (state.pending !== null) shots.push(state.pending);
    }
    return shots;
  }

  /** One 20 Hz combat tick of aiming, telegraphing and resolving shots. */
  public stepCombat(): CombatEvent[] {
    const events: CombatEvent[] = [];
    const turrets = this.getTurrets();
    for (let i = 0; i < turrets.length; i++) {
      const turret = turrets[i];
      const state = this.stateFor(turret.id);
      if (state.cooldownTicks > 0) state.cooldownTicks--;
      const pending = state.pending;
      if (pending !== null) {
        pending.ticksLeft--;
        if (pending.ticksLeft <= 0) {
          state.pending = null;
          this.resolveShot(turret.id, pending, events);
        }
      }
    }

    for (let i = 0; i < turrets.length; i++) {
      const turret = turrets[i];
      const state = this.stateFor(turret.id);
      if (state.pending !== null || state.cooldownTicks > 0 || turret.getAmmoCount() < 1) continue;
      const target = this.findTarget(turret);
      if (target === null) continue;
      if (!turret.takeGoods(ResourceType.Cannonballs, 1)) continue;
      state.cooldownTicks = this.config.falconet.cooldownTicks;
      const shot: PendingShot = {
        turretId: turret.id,
        targetX: target.x,
        targetZ: target.z,
        ticksLeft: this.config.falconet.telegraphTicks
      };
      state.pending = shot;
      events.push({
        type: "FALCONET_FIRED",
        turretId: turret.id,
        x: turret.x,
        z: turret.z,
        targetX: target.x,
        targetZ: target.z
      });
    }
    return events;
  }

  private getTurrets(): FalconetTurret[] {
    const turrets: FalconetTurret[] = [];
    const all = this.buildings.getAll();
    for (let i = 0; i < all.length; i++) {
      const building = all[i];
      if (building instanceof FalconetTurret) turrets.push(building);
    }
    return turrets;
  }

  private stateFor(id: number): TurretState {
    let state = this.states.get(id);
    if (state === undefined) {
      state = { cooldownTicks: 0, pending: null };
      this.states.set(id, state);
    }
    return state;
  }

  private findTarget(turret: FalconetTurret): EnemySquad | null {
    const rangeSq = this.config.falconet.rangeCells * this.config.falconet.rangeCells + 1e-9;
    let best: EnemySquad | null = null;
    let bestDistance = Infinity;
    const enemies = this.enemies.getAll();
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive) continue;
      const distance = distanceSqToRect(
        enemy.x, enemy.z, turret.x, turret.z, turret.def.size, turret.def.size
      );
      if (distance > rangeSq || distance >= bestDistance) continue;
      bestDistance = distance;
      best = enemy;
    }
    return best;
  }

  private resolveShot(turretId: number, shot: PendingShot, events: CombatEvent[]): void {
    const radius = this.config.falconet.impactRadiusCells;
    const radiusSq = radius * radius + 1e-9;
    const hitIds: number[] = [];
    const enemies = this.enemies.getAll();
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i];
      if (!enemy.isAlive) continue;
      const distance = distanceSq(enemy.x, enemy.z, shot.targetX, shot.targetZ);
      if (distance <= radiusSq) hitIds.push(enemy.id);
    }
    events.push({
      type: "CANNON_IMPACT",
      turretId,
      targetX: shot.targetX,
      targetZ: shot.targetZ,
      hitEnemyIds: hitIds
    });
    for (let i = 0; i < hitIds.length; i++) {
      const enemy = this.enemies.get(hitIds[i]);
      if (enemy === null || !enemy.isAlive) continue;
      enemy.takeDamage(this.config.falconet.damage);
      if (!enemy.isAlive) {
        const destroyed = this.enemies.destroy(enemy.id, DamageCause.Cannon);
        if (destroyed !== null) events.push(destroyed);
      }
    }
  }
}
