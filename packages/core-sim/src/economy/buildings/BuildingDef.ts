import economyConfig from "../../../../shared-data/economy.json";
import gridConfig from "../../../../shared-data/grid.json";
import { PropType } from "../../grid/PropType";
import {
  BuildingJson, BuildingsJson, BoostInputJson
} from "../EconomyConfig";
import {
  RESOURCE_CATEGORY_COUNT, RESOURCE_COUNT, copyAmounts, copyCategoryAmounts,
  resourceTypeByName
} from "../resources/Resources";
import {
  BoostInputDef, BuildingAccessSide, BuildingDef, BuildingType
} from "./BuildingTypes";
import { TerrainType, terrainFromName } from "./Terrain";

export {
  BoostInputDef, BuildRejectReason, BuildingAccessSide, BuildingDef, BuildingRotation, BuildingType
} from "./BuildingTypes";

type BuildingName = keyof BuildingsJson;

const BUILDING_NAMES: readonly BuildingName[] = [
  "Warehouse", "TownHall", "ForesterHut", "WoodcutterHut", "Sawmill",
  "FishermanHut", "CaneFarm", "WheatFarm", "Windmill", "Bakery", "PigFarm", "Smokehouse", "Quarry", "Distillery",
  "CoalMine",
  "IronMine", "Smeltery", "PowderMill", "Mint", "Tavern", "TradingPier", "FalconetTurret"
];

const BUILDING_TYPE_BY_NAME: ReadonlyMap<string, BuildingType> = new Map<string, BuildingType>([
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

const PROP_TYPE_BY_NAME: ReadonlyMap<string, PropType> = new Map<string, PropType>([
  ["PalmTree", PropType.PalmTree],
  ["ForestTree", PropType.ForestTree],
  ["Boulder", PropType.Boulder],
  ["OreVein", PropType.OreVein],
  ["GraniteDeposit", PropType.GraniteDeposit]
]);

const TICKS_PER_SECOND = 1000 / gridConfig.economyTickMs;
const MAX_AMOUNT = 255;

function readCount(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${value}`);
  }
  return value;
}

function readBool(value: boolean | undefined, fallback: boolean, label: string): boolean {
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

function readAccess(name: string, row: BuildingJson, size: number): {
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

function readTerrains(name: string, row: BuildingJson): readonly TerrainType[] {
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

function readBoost(row: BuildingJson, name: string, inputBufferMax: number): BoostInputDef | null {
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

function readDeposit(row: BuildingJson, name: string): PropType {
  const raw = row.requiresDeposit;
  if (raw === undefined) return PropType.None;
  const type = PROP_TYPE_BY_NAME.get(raw);
  if (type === undefined || type === PropType.None) {
    throw new Error(`Unknown requiresDeposit "${raw}" of ${name}`);
  }
  return type;
}

function readDef(name: BuildingName, row: BuildingJson): BuildingDef {
  const type = BUILDING_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown building "${name}"`);
  if (typeof row.label !== "string" || row.label.length === 0) {
    throw new Error(`Bad label of ${name} in shared-data/economy.json`);
  }
  const size = readCount(row.size, `size of ${name}`);
  if (size < 1) throw new Error(`Size of ${name} must be at least 1`);
  const maxHp = readCount(row.maxHp ?? 0, `maxHp of ${name}`);
  if (row.maxHp !== undefined && maxHp < 1) {
    throw new Error(`maxHp of ${name} must be at least 1`);
  }
  const buildable = readBool(row.buildable, true, `buildable of ${name}`);
  const unique = readBool(row.unique, false, `unique of ${name}`);
  const spawnsCarrier = readBool(row.spawnsCarrier, false, `spawnsCarrier of ${name}`);
  const carrierCount = row.carrierCount ?? 1;
  if (!spawnsCarrier) {
    if (row.carrierCount !== undefined) {
      throw new Error(`carrierCount of ${name} requires spawnsCarrier`);
    }
  } else if (!Number.isInteger(carrierCount) || carrierCount < 1) {
    throw new Error(`Bad carrierCount of ${name}: ${carrierCount}`);
  }
  const cycleSec = row.cycleSec ?? 0;
  if (!Number.isFinite(cycleSec) || cycleSec < 0) {
    throw new Error(`Bad cycleSec of ${name}: ${cycleSec}`);
  }
  if (cycleSec > 0 && Math.round(cycleSec * TICKS_PER_SECOND) < 1) {
    throw new Error(`cycleSec of ${name} is shorter than one tick`);
  }
  const inputBufferMax = readCount(row.inputBufferMax ?? 0, `inputBufferMax of ${name}`);
  const outputBufferMax = readCount(row.outputBufferMax ?? 0, `outputBufferMax of ${name}`);
  const workRadius = readCount(row.workRadius ?? 0, `workRadius of ${name}`);
  const treeGrowSec = row.treeGrowSec ?? 0;
  if (!Number.isFinite(treeGrowSec) || treeGrowSec < 0) {
    throw new Error(`Bad treeGrowSec of ${name}: ${treeGrowSec}`);
  }
  const requiresShore = row.requiresShoreDistanceMax;
  if (requiresShore !== undefined && (!Number.isInteger(requiresShore) || requiresShore < 0)) {
    throw new Error(`Bad requiresShoreDistanceMax of ${name}: ${requiresShore}`);
  }
  const waterFootprint = readBool(row.waterFootprint, false, `waterFootprint of ${name}`);
  const boardwalkMaxLength = readCount(
    row.boardwalkMaxLength ?? 0, `boardwalkMaxLength of ${name}`
  );
  if (waterFootprint && boardwalkMaxLength < 2) {
    throw new Error(`waterFootprint of ${name} requires boardwalkMaxLength of at least 2`);
  }
  if (!waterFootprint && boardwalkMaxLength > 0) {
    throw new Error(`boardwalkMaxLength of ${name} requires waterFootprint`);
  }
  const requiresDeposit = readDeposit(row, name);
  const depositDamage = readCount(row.depositDamage ?? 0, `depositDamage of ${name}`);
  if (requiresDeposit !== PropType.None && (workRadius <= 0 || depositDamage <= 0)) {
    throw new Error(`requiresDeposit of ${name} requires workRadius and depositDamage`);
  }
  const hasWorkerFields = row.fieldCount !== undefined || row.fieldRadius !== undefined ||
    row.fieldSearchRadius !== undefined || row.harvestSec !== undefined ||
    row.plantSec !== undefined || row.workerWalkSpeedCellsPerSec !== undefined;
  const fieldCount = readCount(row.fieldCount ?? 0, `fieldCount of ${name}`);
  const fieldRadius = readCount(row.fieldRadius ?? 0, `fieldRadius of ${name}`);
  const fieldSearchRadius = readCount(
    row.fieldSearchRadius ?? 0, `fieldSearchRadius of ${name}`
  );
  const harvestSec = row.harvestSec ?? 0;
  const plantSec = row.plantSec ?? 0;
  const workerSpeed = row.workerWalkSpeedCellsPerSec ?? 0;
  if (hasWorkerFields) {
    const validSeconds = (value: number): boolean => Number.isFinite(value) && value > 0;
    if (
      fieldCount < 1 || fieldRadius < 1 || fieldSearchRadius < 1 ||
      !validSeconds(harvestSec) || !validSeconds(plantSec) ||
      !validSeconds(workerSpeed) || outputBufferMax <= 0
    ) {
      throw new Error(`Bad worker production config of ${name} in shared-data/economy.json`);
    }
  }
  const access = readAccess(name, row, size);
  const def = new BuildingDef(
    type, row.label, row.note ?? "", size, inputBufferMax, outputBufferMax,
    cycleSec, TICKS_PER_SECOND, maxHp, buildable, unique, spawnsCarrier,
    spawnsCarrier ? carrierCount : 0, access.side, access.offset, access.spur,
    readTerrains(name, row), readBoost(row, name, inputBufferMax),
    workRadius, treeGrowSec, requiresShore ?? -1, requiresDeposit, depositDamage,
    fieldCount, fieldRadius, fieldSearchRadius, harvestSec, plantSec, workerSpeed,
    waterFootprint, boardwalkMaxLength
  );
  copyAmounts(def.buildCost, row.buildCost ?? {});
  copyAmounts(def.inputs, row.inputs ?? {});
  copyCategoryAmounts(def.inputCategories, row.inputCategories ?? {});
  copyAmounts(def.outputs, row.outputs ?? {});

  let hasBaseInput = false;
  let hasOutput = false;
  let outputPerCycle = 0;
  for (let r = 0; r < RESOURCE_COUNT; r++) {
    if (def.inputs[r] > 0) hasBaseInput = true;
    if (def.outputs[r] > 0) {
      hasOutput = true;
      outputPerCycle += def.outputs[r];
    }
  }
  for (let c = 0; c < RESOURCE_CATEGORY_COUNT; c++) {
    if (def.inputCategories[c] > 0) hasBaseInput = true;
  }
  if (def.boostInput !== null && !hasBaseInput) {
    throw new Error(`boostInput of ${name} requires base inputs`);
  }
  if (hasBaseInput && def.inputBufferMax <= 0) {
    throw new Error(`inputs of ${name} require inputBufferMax`);
  }
  if (hasOutput && def.cycleTicks <= 0 && !def.usesWorkerProduction) {
    throw new Error(`outputs of ${name} require cycleSec or worker production settings`);
  }
  if (hasOutput && outputPerCycle > def.outputBufferMax) {
    throw new Error(`One cycle of ${name} does not fit in outputBufferMax`);
  }
  return def;
}

const rows: BuildingsJson = economyConfig.buildings;
const defs: BuildingDef[] = [];
const order: BuildingType[] = [];

if (Object.keys(rows).length !== BUILDING_NAMES.length) {
  throw new Error("Unknown building in shared-data/economy.json");
}

for (const name of BUILDING_NAMES) {
  const def = readDef(name, rows[name]);
  if (defs[def.type] !== undefined) throw new Error(`Duplicate building "${name}"`);
  defs[def.type] = def;
  order.push(def.type);
}

for (const key of Object.keys(BuildingType)) {
  const type = BuildingType[key as keyof typeof BuildingType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing building "${key}" in shared-data/economy.json`);
  }
}

/** Building types in the order they are listed in economy.json (used by the HUD). */
export const BUILDING_ORDER: readonly BuildingType[] = order;

/** The stats of a building type. */
export function getBuildingDef(type: BuildingType): BuildingDef {
  return defs[type];
}
