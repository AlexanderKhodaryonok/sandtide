import economyConfig from "../../../../shared-data/economy.json";
import { CategoryTableJson, ResourceJson, ResourceTableJson } from "../EconomyConfig";
import {
  CATEGORY_NAMES, CATEGORY_TYPE_BY_NAME, RESOURCE_NAMES, RESOURCE_TYPE_BY_NAME,
  ResourceCategory, ResourceType, resourceCategoryByName
} from "./ResourceTypes";

export type { AmountsJson, CategoryAmountsJson } from "../EconomyConfig";
export {
  RESOURCE_CATEGORY_COUNT, RESOURCE_COUNT, ResourceCategory, ResourceType,
  resourceCategoryByName, resourceTypeByName
} from "./ResourceTypes";
export { copyAmounts, copyCategoryAmounts, createStartStock } from "./ResourceAmounts";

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
