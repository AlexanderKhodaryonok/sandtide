import economyConfig from "../../../../shared-data/economy.json";
import {
  AmountsJson, CategoryAmountsJson, CategoryTableJson, ResourceJson, ResourceTableJson
} from "../EconomyConfig";

export type { AmountsJson, CategoryAmountsJson } from "../EconomyConfig";

export enum ResourceType {
  Planks = 0,
  Logs = 1,
  Rum = 2,
  Cannonballs = 3,
  Granite = 4,
  Fish = 5,
  Bread = 6,
  CrabMeat = 7,
  SugarCane = 8,
  Coal = 9,
  Iron = 10,
  IronOre = 11,
  Gold = 12,
  Doubloons = 13,
  Grain = 14,
  Flour = 15,
  Hardtack = 16,
  Pig = 17,
  SaltPork = 18
}

/** Slots in every per-resource array: one for each member of ResourceType. */
export const RESOURCE_COUNT: number = 19;

export enum ResourceCategory {
  None = 0,
  Food = 1
}

/** Slots in category-indexed arrays: one for each member of ResourceCategory. */
export const RESOURCE_CATEGORY_COUNT: number = 2;

type ResourceName = keyof ResourceTableJson;
type CategoryName = keyof CategoryTableJson;

const RESOURCE_NAMES: readonly ResourceName[] = [
  "Planks", "Logs", "SugarCane", "Rum", "Coal", "IronOre", "Iron", "Cannonballs",
  "Granite", "Fish", "Bread", "CrabMeat", "Gold", "Doubloons", "Grain", "Pig",
  "Flour", "Hardtack", "SaltPork"
];

const RESOURCE_TYPE_BY_NAME: ReadonlyMap<string, ResourceType> = new Map<string, ResourceType>([
  ["Planks", ResourceType.Planks],
  ["Logs", ResourceType.Logs],
  ["SugarCane", ResourceType.SugarCane],
  ["Rum", ResourceType.Rum],
  ["Coal", ResourceType.Coal],
  ["IronOre", ResourceType.IronOre],
  ["Iron", ResourceType.Iron],
  ["Cannonballs", ResourceType.Cannonballs],
  ["Granite", ResourceType.Granite],
  ["Fish", ResourceType.Fish],
  ["Bread", ResourceType.Bread],
  ["CrabMeat", ResourceType.CrabMeat],
  ["Gold", ResourceType.Gold],
  ["Doubloons", ResourceType.Doubloons],
  ["Grain", ResourceType.Grain],
  ["Flour", ResourceType.Flour],
  ["Hardtack", ResourceType.Hardtack],
  ["SaltPork", ResourceType.SaltPork],
  ["Pig", ResourceType.Pig]
]);

const CATEGORY_NAMES: readonly CategoryName[] = ["Food"];

const CATEGORY_TYPE_BY_NAME: ReadonlyMap<string, ResourceCategory> = new Map<string, ResourceCategory>([
  ["Food", ResourceCategory.Food]
]);

const MAX_AMOUNT = 255;
const MAX_STOCK_AMOUNT = 65535;

/** Resource index by its JSON key, or null for an unknown name. */
export function resourceTypeByName(name: string): ResourceType | null {
  return RESOURCE_TYPE_BY_NAME.get(name) ?? null;
}

/** Category index by its JSON key, or null for an unknown name. */
export function resourceCategoryByName(name: string): ResourceCategory | null {
  return CATEGORY_TYPE_BY_NAME.get(name) ?? null;
}

/** Presentation metadata of one resource, from shared-data/economy.json. */
export class ResourceDef {
  public constructor(
    public readonly type: ResourceType,
    public readonly name: string,
    public readonly label: string,
    public readonly costLabel: string,
    public readonly category: ResourceCategory,
    public readonly nutrition: number
  ) {}
}

/** Display metadata of one resource category such as Food. */
export class ResourceCategoryDef {
  public constructor(
    public readonly type: ResourceCategory,
    public readonly name: string,
    public readonly label: string
  ) {}
}

const categoryTable: CategoryTableJson = economyConfig.categories;
const categoryDefs: ResourceCategoryDef[] = [
  new ResourceCategoryDef(ResourceCategory.None, "None", "")
];

if (Object.keys(categoryTable).length !== CATEGORY_NAMES.length) {
  throw new Error("Unknown resource category in shared-data/economy.json");
}
for (const name of CATEGORY_NAMES) {
  const type = CATEGORY_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown resource category "${name}"`);
  const row = categoryTable[name];
  if (typeof row.label !== "string" || row.label.length === 0) {
    throw new Error(`Bad label of category "${name}" in shared-data/economy.json`);
  }
  categoryDefs[type] = new ResourceCategoryDef(type, name, row.label);
}

export function getResourceCategoryDef(type: ResourceCategory): ResourceCategoryDef {
  return categoryDefs[type];
}

export function getAllResourceCategoryDefs(): readonly ResourceCategoryDef[] {
  return CATEGORY_NAMES.map((name) => {
    const type = CATEGORY_TYPE_BY_NAME.get(name);
    if (type === undefined) throw new Error(`Unknown resource category "${name}"`);
    return getResourceCategoryDef(type);
  });
}

const resourceTable: ResourceTableJson = economyConfig.resources;
const defs: ResourceDef[] = [];

if (Object.keys(resourceTable).length !== RESOURCE_NAMES.length) {
  throw new Error("Unknown resource in shared-data/economy.json");
}

for (const name of RESOURCE_NAMES) {
  const type = RESOURCE_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown resource "${name}"`);
  const row: ResourceJson = resourceTable[name];
  if (typeof row.label !== "string" || row.label.length === 0) {
    throw new Error(`Bad label of resource "${name}" in shared-data/economy.json`);
  }
  if (typeof row.costLabel !== "string" || row.costLabel.length === 0) {
    throw new Error(`Bad costLabel of resource "${name}" in shared-data/economy.json`);
  }
  let category = ResourceCategory.None;
  let nutrition = 0;
  if (row.category !== undefined) {
    const parsed = resourceCategoryByName(row.category);
    if (parsed === null || parsed === ResourceCategory.None) {
      throw new Error(`Unknown category "${row.category}" of resource "${name}"`);
    }
    if (row.nutrition === undefined || !Number.isInteger(row.nutrition) || row.nutrition < 1) {
      throw new Error(`Bad nutrition of resource "${name}" in shared-data/economy.json`);
    }
    category = parsed;
    nutrition = row.nutrition;
  } else if (row.nutrition !== undefined) {
    throw new Error(`nutrition of resource "${name}" requires category`);
  }
  defs[type] = new ResourceDef(type, name, row.label, row.costLabel, category, nutrition);
}

/** Resource indices in enum order (used for enum-indexed stock arrays). */
export const RESOURCE_TYPES: readonly ResourceType[] = [
  ResourceType.Planks, ResourceType.Logs, ResourceType.Rum, ResourceType.Cannonballs,
  ResourceType.Granite, ResourceType.Fish, ResourceType.Bread, ResourceType.CrabMeat,
  ResourceType.SugarCane, ResourceType.Coal, ResourceType.Iron, ResourceType.IronOre,
  ResourceType.Gold, ResourceType.Doubloons, ResourceType.Grain, ResourceType.Flour,
  ResourceType.Hardtack, ResourceType.Pig, ResourceType.SaltPork
];

/** Resource indices in the order declared by economy.json (used by the HUD). */
export const RESOURCE_ORDER: readonly ResourceType[] = Object.keys(resourceTable).map((name) => {
  const type = RESOURCE_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown resource "${name}"`);
  return type;
});

export function getResourceDef(type: ResourceType): ResourceDef {
  return defs[type];
}

export function getAllResourceDefs(): readonly ResourceDef[] {
  return RESOURCE_ORDER.map((type) => getResourceDef(type));
}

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
    if (type === undefined) throw new Error(`Unknown resource "${name}"`);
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
    if (category === undefined) throw new Error(`Unknown resource category "${name}"`);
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
