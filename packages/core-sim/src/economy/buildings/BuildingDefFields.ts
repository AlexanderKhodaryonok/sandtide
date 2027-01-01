import gridConfig from "../../../../shared-data/grid.json";
import { PropType } from "../../grid/PropType";
import { BuildingsJson, BuildingJson, BoostInputJson } from "../EconomyConfig";
import { resourceTypeByName } from "../resources/Resources";
import { BoostInputDef, BuildingAccessSide, BuildingType } from "./BuildingTypes";
import { TerrainType, terrainFromName } from "./Terrain";

export type BuildingName = keyof BuildingsJson;

export const BUILDING_NAMES: readonly BuildingName[] = [
  "Warehouse", "TownHall", "ForesterHut", "WoodcutterHut", "Sawmill",
  "FishermanHut", "CaneFarm", "WheatFarm", "Windmill", "Bakery", "PigFarm", "Smokehouse", "Quarry", "Distillery",
  "CoalMine",
  "IronMine", "Smeltery", "PowderMill", "Mint", "Tavern", "TradingPier", "FalconetTurret"
];

export const BUILDING_TYPE_BY_NAME: ReadonlyMap<string, BuildingType> = new Map<string, BuildingType>([
  ["Warehouse", BuildingType.Warehouse],
  ["TownHall", BuildingType.TownHall],
  ["ForesterHut", BuildingType.ForesterHut],
  ["WoodcutterHut", BuildingType.WoodcutterHut],
  ["Sawmill", BuildingType.Sawmill],
  ["FishermanHut", BuildingType.FishermanHut],
  ["CaneFarm", BuildingType.CaneFarm],
  ["WheatFarm", BuildingType.WheatFarm],
  ["Windmill", BuildingType.Windmill],
  ["Bakery", BuildingType.Bakery],
  ["PigFarm", BuildingType.PigFarm],
  ["Smokehouse", BuildingType.Smokehouse],
  ["Quarry", BuildingType.Quarry],
  ["Distillery", BuildingType.Distillery],
  ["CoalMine", BuildingType.CoalMine],
  ["IronMine", BuildingType.IronMine],
  ["Smeltery", BuildingType.Smeltery],
  ["PowderMill", BuildingType.PowderMill],
  ["Mint", BuildingType.Mint],
  ["Tavern", BuildingType.Tavern],
  ["TradingPier", BuildingType.TradingPier],
  ["FalconetTurret", BuildingType.FalconetTurret]
]);

export const PROP_TYPE_BY_NAME: ReadonlyMap<string, PropType> = new Map<string, PropType>([
  ["PalmTree", PropType.PalmTree],
  ["ForestTree", PropType.ForestTree],
  ["Boulder", PropType.Boulder],
  ["OreVein", PropType.OreVein],
  ["GraniteDeposit", PropType.GraniteDeposit]
]);

export const TICKS_PER_SECOND = 1000 / gridConfig.economyTickMs;
export const MAX_AMOUNT = 255;

export function readCount(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${value}`);
  }
  return value;
}

export function readBool(value: boolean | undefined, fallback: boolean, label: string): boolean {
  const result = value ?? fallback;
  if (typeof result !== "boolean") {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${String(result)}`);
  }
  return result;
}

function readSide(value: string, name: string): BuildingAccessSide {
  if (value === "south") return BuildingAccessSide.South;
  if (value === "east") return BuildingAccessSide.East;
  if (value === "north") return BuildingAccessSide.North;
  if (value === "west") return BuildingAccessSide.West;
  throw new Error(`Unknown access side "${value}" of ${name}`);
}

export function readAccess(name: string, row: BuildingJson, size: number): {
  side: BuildingAccessSide; offset: number; spur: number;
} {
  const access = row.access;
  if (access === undefined) throw new Error(`Missing access of ${name} in shared-data/economy.json`);
  const side = readSide(access.side, name);
  const offset = access.offset ?? 0;
  const spur = access.spur ?? 0.9;
  if (!Number.isFinite(offset) || Math.abs(offset) > size / 2) {
    throw new Error(`Bad access offset of ${name}`);
  }
  if (!Number.isFinite(spur) || spur <= 0.4) {
    throw new Error(`Bad access spur of ${name}`);
  }
  return { side, offset, spur };
}

export function readTerrains(name: string, row: BuildingJson): readonly TerrainType[] {
  const raw = row.allowedTerrains;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error(`Missing allowedTerrains of ${name} in shared-data/economy.json`);
  }
  const result: TerrainType[] = [];
  for (let i = 0; i < raw.length; i++) {
    const terrain = terrainFromName(raw[i]);
    if (terrain === null) {
      throw new Error(`Unknown terrain "${raw[i]}" of ${name} in shared-data/economy.json`);
    }
    if (result.indexOf(terrain) >= 0) {
      throw new Error(`Duplicate terrain "${raw[i]}" of ${name} in shared-data/economy.json`);
    }
    result.push(terrain);
  }
  return result;
}

export function readBoost(row: BuildingJson, name: string, inputBufferMax: number): BoostInputDef | null {
  const raw: BoostInputJson | undefined = row.boostInput;
  if (raw === undefined) return null;
  const resource = resourceTypeByName(raw.resource);
  if (resource === null) {
    throw new Error(`Unknown boostInput resource "${raw.resource}" of ${name}`);
  }
  if (!Number.isInteger(raw.amount) || raw.amount < 1 || raw.amount > MAX_AMOUNT) {
    throw new Error(`Bad boostInput amount of ${name}: ${raw.amount}`);
  }
  if (!Number.isFinite(raw.speedMultiplier) || raw.speedMultiplier <= 0) {
    throw new Error(`Bad boostInput speedMultiplier of ${name}: ${raw.speedMultiplier}`);
  }
  if (inputBufferMax < raw.amount) {
    throw new Error(`Boost input of ${name} does not fit in inputBufferMax`);
  }
  return new BoostInputDef(resource, raw.amount, raw.speedMultiplier);
}

export function readDeposit(row: BuildingJson, name: string): PropType {
  const raw = row.requiresDeposit;
  if (raw === undefined) return PropType.None;
  const type = PROP_TYPE_BY_NAME.get(raw);
  if (type === undefined || type === PropType.None) {
    throw new Error(`Unknown requiresDeposit "${raw}" of ${name}`);
  }
  return type;
}
