import { CategoryTableJson, ResourceTableJson } from "../EconomyConfig";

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

export type ResourceName = keyof ResourceTableJson;
export type CategoryName = keyof CategoryTableJson;

export const RESOURCE_NAMES: readonly ResourceName[] = [
  "Planks", "Logs", "SugarCane", "Rum", "Coal", "IronOre", "Iron", "Cannonballs",
  "Granite", "Fish", "Bread", "CrabMeat", "Gold", "Doubloons", "Grain", "Pig",
  "Flour", "Hardtack", "SaltPork"
];

export const RESOURCE_TYPE_BY_NAME: ReadonlyMap<string, ResourceType> = new Map<string, ResourceType>([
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

export const CATEGORY_NAMES: readonly CategoryName[] = ["Food"];

export const CATEGORY_TYPE_BY_NAME: ReadonlyMap<string, ResourceCategory> = new Map<string, ResourceCategory>([
  ["Food", ResourceCategory.Food]
]);

/** Resource index by its JSON key, or null for an unknown name. */
export function resourceTypeByName(name: string): ResourceType | null {
  return RESOURCE_TYPE_BY_NAME.get(name) ?? null;
}

/** Category index by its JSON key, or null for an unknown name. */
export function resourceCategoryByName(name: string): ResourceCategory | null {
  return CATEGORY_TYPE_BY_NAME.get(name) ?? null;
}
