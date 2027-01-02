import { NaturalObjectType } from "../../terrain/TerrainSpecs";
import { BuildingJson } from "../EconomyConfig";
import {
  RESOURCE_CATEGORY_COUNT, RESOURCE_COUNT, copyAmounts, copyCategoryAmounts
} from "../resources/Resources";
import {
  BuildingName, TICKS_PER_SECOND, BUILDING_TYPE_BY_NAME,
  readAccess, readBool, readBoost, readCount, readDeposit, readTerrains
} from "./BuildingDefFields";
import { BuildingDef } from "./BuildingTypes";

/** Compiles one economy.json building row into a BuildingDef, rejecting inconsistent configuration. */
export function readDef(name: BuildingName, row: BuildingJson): BuildingDef {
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
  if (requiresDeposit !== NaturalObjectType.None && (workRadius <= 0 || depositDamage <= 0)) {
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
