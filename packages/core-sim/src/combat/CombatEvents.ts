import { DamageCause } from "../world/DamageCause";
import { EnemySquadType } from "./EnemySquadTypes";

export { DamageCause } from "../world/DamageCause";

export interface EnemySpawnedEvent {
  readonly type: "ENEMY_SPAWNED";
  readonly enemyId: number;
  readonly enemyType: EnemySquadType;
  readonly x: number;
  readonly z: number;
}

export interface EnemyDestroyedEvent {
  readonly type: "ENEMY_DESTROYED";
  readonly enemyId: number;
  readonly enemyType: EnemySquadType;
  readonly x: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export interface PlayerSquadDestroyedEvent {
  readonly type: "SQUAD_DESTROYED";
  readonly squadId: number;
  readonly x: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export interface FalconetFiredEvent {
  readonly type: "FALCONET_FIRED";
  readonly turretId: number;
  readonly x: number;
  readonly z: number;
  readonly targetX: number;
  readonly targetZ: number;
}

export interface CannonImpactEvent {
  readonly type: "CANNON_IMPACT";
  readonly turretId: number;
  readonly targetX: number;
  readonly targetZ: number;
  readonly hitEnemyIds: readonly number[];
}

export interface BombExplodedEvent {
  readonly type: "BOMB_EXPLODED";
  readonly enemyId: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly hitBuildingIds: readonly number[];
  readonly hitObjectIds: readonly number[];
  readonly hitSquadIds: readonly number[];
}

export type CombatEvent =
  | EnemySpawnedEvent
  | EnemyDestroyedEvent
  | PlayerSquadDestroyedEvent
  | FalconetFiredEvent
  | CannonImpactEvent
  | BombExplodedEvent;
