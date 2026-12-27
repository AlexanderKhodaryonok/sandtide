import { EnemySquadType } from "./EnemySquadTypes";
import { SiegeOutcome, SiegePhase, SquadSide } from "./SiegeTypes";

export enum DamageCause {
  Melee = 0,
  Musket = 1,
  Cannon = 2,
  Wave = 3,
  Fall = 4,
  DeepSea = 5,
  Bomb = 6
}

export interface PhaseChangedEvent {
  readonly type: "PHASE_CHANGED";
  readonly phase: SiegePhase;
  readonly waveNumber: number;
  readonly waveCount: number;
}

export interface WaveStartedEvent {
  readonly type: "WAVE_STARTED";
  readonly waveNumber: number;
  readonly waveCount: number;
  readonly enemyIds: readonly number[];
}

export interface WaveClearedEvent {
  readonly type: "WAVE_CLEARED";
  readonly waveNumber: number;
  readonly waveCount: number;
}

export interface SiegeEndedEvent {
  readonly type: "SIEGE_ENDED";
  readonly outcome: SiegeOutcome;
  readonly waveNumber: number;
}

export interface WaveRewardGrantedEvent {
  readonly type: "WAVE_REWARD_GRANTED";
  readonly waveNumber: number;
  readonly planks: number;
  readonly rum: number;
}

export interface EnemySpawnedEvent {
  readonly type: "ENEMY_SPAWNED";
  readonly enemyId: number;
  readonly enemyType: EnemySquadType;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface EnemyDestroyedEvent {
  readonly type: "ENEMY_DESTROYED";
  readonly enemyId: number;
  readonly enemyType: EnemySquadType;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export interface PlayerSquadDestroyedEvent {
  readonly type: "SQUAD_DESTROYED";
  readonly squadId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export interface TownHallDamagedEvent {
  readonly type: "TOWN_HALL_DAMAGED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
}

export interface TownHallDestroyedEvent {
  readonly type: "TOWN_HALL_DESTROYED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface FalconetFiredEvent {
  readonly type: "FALCONET_FIRED";
  readonly turretId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
}

export interface CannonImpactEvent {
  readonly type: "CANNON_IMPACT";
  readonly turretId: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly hitEnemyIds: readonly number[];
}

export interface BombExplodedEvent {
  readonly type: "BOMB_EXPLODED";
  readonly enemyId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly hitTownHall: boolean;
}

export interface SquadKnockedBackEvent {
  readonly type: "SQUAD_KNOCKED_BACK";
  readonly side: SquadSide;
  readonly squadId: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly fromZ: number;
  readonly toX: number;
  readonly toY: number;
  readonly toZ: number;
  readonly fallHeight: number;
  readonly waveDamagePerUnit: number;
  readonly fallDamagePerUnit: number;
  readonly killed: boolean;
}

export interface SluiceWaveStartedEvent {
  readonly type: "SLUICE_WAVE_STARTED";
  readonly waveId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
}

export interface SluiceWaveFrontEvent {
  readonly type: "SLUICE_WAVE_FRONT";
  readonly waveId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly dx: number;
  readonly dz: number;
}

export type CombatEvent =
  | PhaseChangedEvent
  | WaveStartedEvent
  | WaveClearedEvent
  | SiegeEndedEvent
  | WaveRewardGrantedEvent
  | EnemySpawnedEvent
  | EnemyDestroyedEvent
  | PlayerSquadDestroyedEvent
  | TownHallDamagedEvent
  | TownHallDestroyedEvent
  | FalconetFiredEvent
  | CannonImpactEvent
  | BombExplodedEvent
  | SquadKnockedBackEvent
  | SluiceWaveStartedEvent
  | SluiceWaveFrontEvent;
