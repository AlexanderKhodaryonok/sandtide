import economyConfig from "../../../shared-data/economy.json";
import { getBuildingDef } from "./buildings/BuildingDef";
import { BuildingType } from "./buildings/BuildingTypes";
import { RESOURCE_COUNT, copyAmounts } from "./resources/Resources";

/**
 * Cost paid from the tavern's input buffer for one hire (a squad or an extra
 * carrier): the Tavern building's `inputs` (2 Rum + 1 Fish).
 */
export const TAVERN_HIRE_COST: Uint8Array = (() => {
  const cost = new Uint8Array(RESOURCE_COUNT);
  const inputs = getBuildingDef(BuildingType.Tavern).inputs;
  let total = 0;
  for (let r = 0; r < RESOURCE_COUNT; r++) {
    cost[r] = inputs[r];
    total += inputs[r];
  }
  if (total < 1) throw new Error("Tavern inputs must define the hire cost in shared-data/economy.json");
  return cost;
})();

/** Warehouse stock paid on top of the tavern buffer for every hired squad. */
export const TAVERN_SQUAD_STOCK_COST: Uint8Array = (() => {
  const cost = new Uint8Array(RESOURCE_COUNT);
  copyAmounts(cost, economyConfig.tavern.squadStockCost);
  let total = 0;
  for (let r = 0; r < RESOURCE_COUNT; r++) total += cost[r];
  if (total < 1) {
    throw new Error("tavern.squadStockCost must not be empty in shared-data/economy.json");
  }
  return cost;
})();

const maxCarriers = economyConfig.tavern.maxCarriersPerBuilding;
if (!Number.isInteger(maxCarriers) || maxCarriers < 1) {
  throw new Error(`Bad tavern.maxCarriersPerBuilding in shared-data/economy.json: ${maxCarriers}`);
}

/** Upper limit of carriers (base + hired) attached to one building. */
export const MAX_CARRIERS_PER_BUILDING: number = maxCarriers;
