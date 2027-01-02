import gridConfig from "../../../shared-data/grid.json";
import combatJson from "../../../shared-data/combat.json";

export enum SpawnSide {
  North = 0,
  East = 1,
  South = 2,
  West = 3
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
  readonly damage: number;
}

export interface CombatConfig {
  readonly falconet: FalconetConfig;
  readonly bomber: BomberConfig;
}

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) throw new Error(`Bad ${label} in shared-data/combat.json: ${value}`);
  return value;
}

function positiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Bad ${label} in shared-data/combat.json: ${value}`);
  return value;
}

const COMBAT_TICK_MS: number = gridConfig.combatTickMs;
const telegraphMs = positiveInt(combatJson.falconet.telegraphMs, "falconet telegraphMs");
if (telegraphMs % COMBAT_TICK_MS !== 0) {
  throw new Error(`falconet telegraphMs must be a multiple of the ${COMBAT_TICK_MS} ms combat tick`);
}
const cooldownMs = positiveInt(combatJson.falconet.cooldownMs, "falconet cooldownMs");
if (cooldownMs % COMBAT_TICK_MS !== 0) {
  throw new Error(`falconet cooldownMs must be a multiple of the ${COMBAT_TICK_MS} ms combat tick`);
}

/** shared-data/combat.json, validated once at module load. */
export const COMBAT_CONFIG: CombatConfig = {
  falconet: {
    damage: positiveInt(combatJson.falconet.damage, "falconet.damage"),
    rangeCells: positiveNumber(combatJson.falconet.rangeCells, "falconet.rangeCells"),
    cooldownMs,
    cooldownTicks: cooldownMs / COMBAT_TICK_MS,
    telegraphTicks: telegraphMs / COMBAT_TICK_MS,
    impactRadiusCells: positiveNumber(combatJson.falconet.impactRadiusCells, "falconet.impactRadiusCells")
  },
  bomber: {
    blastRadiusCells: positiveNumber(combatJson.bomber.blastRadiusCells, "bomber.blastRadiusCells"),
    damage: positiveInt(combatJson.bomber.damage, "bomber.damage")
  }
};
