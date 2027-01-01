import economyConfig from "../../../../shared-data/economy.json";
import { AmountsJson, CategoryAmountsJson } from "../EconomyConfig";
import {
  CATEGORY_NAMES, RESOURCE_COUNT, RESOURCE_NAMES, RESOURCE_TYPE_BY_NAME, CATEGORY_TYPE_BY_NAME,
  resourceCategoryByName, resourceTypeByName
} from "./ResourceTypes";

const MAX_AMOUNT = 255;
const MAX_STOCK_AMOUNT = 65535;

function copyAmountsLimited(
  target: Uint8Array | Uint16Array, source: AmountsJson, maxAmount: number
): void {
  for (const key of Object.keys(source)) {
    if (resourceTypeByName(key) === null) {
      throw new Error(`Unknown resource "${key}" in shared-data/economy.json`);
    }
  }
  for (const name of RESOURCE_NAMES) {
    const amount = source[name];
    if (amount === undefined) continue;
    if (!Number.isInteger(amount) || amount < 0 || amount > maxAmount) {
      throw new Error(`Bad amount for "${name}" in shared-data/economy.json: ${amount}`);
    }
    const type = RESOURCE_TYPE_BY_NAME.get(name);
    if (type === undefined) throw new Error(`Unknown resource "${name}" in shared-data/economy.json`);
    target[type] = amount;
  }
}

/** Copies a JSON object keyed by resource name into an array indexed by ResourceType. */
export function copyAmounts(target: Uint8Array, source: AmountsJson): void {
  copyAmountsLimited(target, source, MAX_AMOUNT);
}

/** Copies a JSON object keyed by category name into a category-indexed array. */
export function copyCategoryAmounts(target: Uint8Array, source: CategoryAmountsJson): void {
  for (const key of Object.keys(source)) {
    if (resourceCategoryByName(key) === null) {
      throw new Error(`Unknown resource category "${key}" in shared-data/economy.json`);
    }
  }
  for (const name of CATEGORY_NAMES) {
    const amount = source[name];
    if (amount === undefined) continue;
    if (!Number.isInteger(amount) || amount < 0 || amount > MAX_AMOUNT) {
      throw new Error(`Bad category amount for "${name}" in shared-data/economy.json: ${amount}`);
    }
    const category = CATEGORY_TYPE_BY_NAME.get(name);
    if (category === undefined) throw new Error(`Unknown resource category "${name}" in shared-data/economy.json`);
    target[category] = amount;
  }
}

/** What the warehouse holds at the start of a game, per resource. */
export function createStartStock(devStock = false): Uint16Array {
  const stock = new Uint16Array(RESOURCE_COUNT);
  copyAmountsLimited(
    stock, devStock ? economyConfig.devStartStock : economyConfig.startStock, MAX_STOCK_AMOUNT
  );
  return stock;
}
