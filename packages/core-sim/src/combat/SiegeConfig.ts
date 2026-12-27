import siegeJson from "../../../shared-data/siege.json";
import { BlockType } from "../grid/BlockType";
import { EnemySquadType, enemySquadTypeOf } from "./EnemySquadTypes";

export enum SpawnSide {
  North = 0,
  East = 1,
  South = 2,
  West = 3
}

export interface PlateauConfig {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly topY: number;
  readonly block: BlockType;
}

export interface FlagConfig {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly maxHp: number;
  readonly plateau: PlateauConfig;
}

export interface FallConfig {
  readonly safeDrop: number;
  readonly damageDrop: number;
  readonly damagePerUnit: number;
}

export interface SluiceWaveConfig {
  readonly minSluiceY: number;
  readonly damagePerUnit: number;
  readonly knockbackCells: number;
  readonly waveSpeedCellsPerWaterTick: number;
}

export interface FalconetConfig {
  readonly damage: number;
  readonly rangeCells: number;
  readonly cooldownMs: number;
  readonly cooldownTicks: number;
  readonly telegraphTicks: number;
  readonly impactRadiusCells: number;
}

export interface BomberConfig {
  readonly blastRadiusCells: number;
  readonly blockDamage: number;
}

export interface DoubloonConfig {
  readonly costPlanks: number;
  readonly delayTicks: number;
  readonly cooldownTicks: number;
}

export interface WaveClearRewardConfig {
  readonly planks: number;
  readonly rum: number;
}

export interface WaveGroupDef {
  readonly type: EnemySquadType;
  readonly side: SpawnSide;
}

export interface WaveDef {
  readonly groups: readonly WaveGroupDef[];
}

export interface SiegeConfig {
  readonly buildPhaseMs: number;
  readonly flag: FlagConfig;
  readonly fall: FallConfig;
  readonly sluiceWave: SluiceWaveConfig;
  readonly falconet: FalconetConfig;
  readonly bomber: BomberConfig;
  readonly doubloon: DoubloonConfig;
  readonly waveClearReward: WaveClearRewardConfig;
  readonly waves: readonly WaveDef[];
}

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) throw new Error(`Bad ${label} in shared-data/siege.json: ${value}`);
  return value;
}

function positiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Bad ${label} in shared-data/siege.json: ${value}`);
  return value;
}

function nonNegativeInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) throw new Error(`Bad ${label} in shared-data/siege.json: ${value}`);
  return value;
}

function spawnSideOf(name: string): SpawnSide {
  if (!Object.prototype.hasOwnProperty.call(SpawnSide, name)) {
    throw new Error(`Unknown spawn side "${name}" in shared-data/siege.json`);
  }
  const side = SpawnSide[name as keyof typeof SpawnSide];
  if (typeof side !== "number") throw new Error(`Unknown spawn side "${name}" in shared-data/siege.json`);
  return side;
}

function blockOf(name: string): BlockType {
  if (!Object.prototype.hasOwnProperty.call(BlockType, name)) {
    throw new Error(`Unknown block "${name}" in shared-data/siege.json`);
  }
  const block = BlockType[name as keyof typeof BlockType];
  if (typeof block !== "number") throw new Error(`Unknown block "${name}" in shared-data/siege.json`);
  return block;
}

const waves: WaveDef[] = [];
for (const rawWave of siegeJson.waves) {
  if (rawWave.groups.length === 0) throw new Error("Empty wave in shared-data/siege.json");
  const groups: WaveGroupDef[] = [];
  for (const raw of rawWave.groups) {
    groups.push({ type: enemySquadTypeOf(raw.type), side: spawnSideOf(raw.side) });
  }
  waves.push({ groups });
}
if (waves.length === 0) throw new Error("No waves in shared-data/siege.json");

const telegraphMs = positiveInt(siegeJson.falconet.telegraphMs, "falconet telegraphMs");
if (telegraphMs % 50 !== 0) throw new Error("falconet telegraphMs must be a multiple of the 50 ms combat tick");
const cooldownMs = positiveInt(siegeJson.falconet.cooldownMs, "falconet cooldownMs");
if (cooldownMs % 50 !== 0) throw new Error("falconet cooldownMs must be a multiple of the 50 ms combat tick");
const doubloonDelayMs = positiveInt(siegeJson.doubloon.triggerDelayMs, "doubloon.triggerDelayMs");
if (doubloonDelayMs % 50 !== 0) throw new Error("doubloon triggerDelayMs must be a multiple of the 50 ms combat tick");
const doubloonCooldownMs = positiveInt(siegeJson.doubloon.cooldownMs, "doubloon.cooldownMs");
if (doubloonCooldownMs % 50 !== 0) {
  throw new Error("doubloon cooldownMs must be a multiple of the 50 ms combat tick");
}

/** Shared-data/siege.json, validated once at module load. */
export const SIEGE_CONFIG: SiegeConfig = {
  buildPhaseMs: positiveInt(siegeJson.buildPhaseMs, "buildPhaseMs"),
  flag: {
    x: nonNegativeInt(siegeJson.flag.x, "flag.x"),
    y: positiveInt(siegeJson.flag.y, "flag.y"),
    z: nonNegativeInt(siegeJson.flag.z, "flag.z"),
    maxHp: positiveInt(siegeJson.flag.maxHp, "flag.maxHp"),
    plateau: {
      x: nonNegativeInt(siegeJson.flag.plateau.x, "plateau.x"),
      z: nonNegativeInt(siegeJson.flag.plateau.z, "plateau.z"),
      size: positiveInt(siegeJson.flag.plateau.size, "plateau.size"),
      topY: positiveInt(siegeJson.flag.plateau.topY, "plateau.topY"),
      block: blockOf(siegeJson.flag.plateau.block)
    }
  },
  fall: {
    safeDrop: nonNegativeInt(siegeJson.fall.safeDrop, "fall.safeDrop"),
    damageDrop: positiveInt(siegeJson.fall.damageDrop, "fall.damageDrop"),
    damagePerUnit: positiveInt(siegeJson.fall.damagePerUnit, "fall.damagePerUnit")
  },
  sluiceWave: {
    minSluiceY: positiveInt(siegeJson.sluiceWave.minSluiceY, "sluiceWave.minSluiceY"),
    damagePerUnit: positiveInt(siegeJson.sluiceWave.damagePerUnit, "sluiceWave.damagePerUnit"),
    knockbackCells: nonNegativeInt(siegeJson.sluiceWave.knockbackCells, "sluiceWave.knockbackCells"),
    waveSpeedCellsPerWaterTick: positiveInt(
      siegeJson.sluiceWave.waveSpeedCellsPerWaterTick, "sluiceWave.waveSpeedCellsPerWaterTick"
    )
  },
  falconet: {
    damage: positiveInt(siegeJson.falconet.damage, "falconet.damage"),
    rangeCells: positiveNumber(siegeJson.falconet.rangeCells, "falconet.rangeCells"),
    cooldownMs,
    cooldownTicks: cooldownMs / 50,
    telegraphTicks: telegraphMs / 50,
    impactRadiusCells: positiveNumber(siegeJson.falconet.impactRadiusCells, "falconet.impactRadiusCells")
  },
  bomber: {
    blastRadiusCells: positiveNumber(siegeJson.bomber.blastRadiusCells, "bomber.blastRadiusCells"),
    blockDamage: positiveInt(siegeJson.bomber.blockDamage, "bomber.blockDamage")
  },
  doubloon: {
    costPlanks: nonNegativeInt(siegeJson.doubloon.costPlanks, "doubloon.costPlanks"),
    delayTicks: doubloonDelayMs / 50,
    cooldownTicks: doubloonCooldownMs / 50
  },
  waveClearReward: {
    planks: nonNegativeInt(siegeJson.waveClearReward.Planks, "waveClearReward.Planks"),
    rum: nonNegativeInt(siegeJson.waveClearReward.Rum, "waveClearReward.Rum")
  },
  waves
};
