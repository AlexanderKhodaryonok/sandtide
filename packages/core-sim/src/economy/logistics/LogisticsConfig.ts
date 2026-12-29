import economyConfig from "../../../../shared-data/economy.json";
import { LogisticsJson, CarrierJson } from "../EconomyConfig";
import {
  RESOURCE_COUNT, ResourceType, resourceTypeByName
} from "../resources/Resources";

export interface CarrierConfig {
  readonly walkSpeedCellsPerSec: number;
  readonly climbSpeedCellsPerSec: number;
  readonly initialCapacity: number;
  readonly capacity: number;
  readonly loadTicks: number;
}

function positiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${value}`);
  }
  return value;
}

function positiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${value}`);
  }
  return value;
}

function readCarrier(raw: CarrierJson): CarrierConfig {
  return {
    walkSpeedCellsPerSec: positiveNumber(raw.walkSpeedCellsPerSec, "carrier.walkSpeedCellsPerSec"),
    climbSpeedCellsPerSec: positiveNumber(raw.climbSpeedCellsPerSec, "carrier.climbSpeedCellsPerSec"),
    initialCapacity: positiveInt(raw.initialCapacity, "carrier.initialCapacity"),
    capacity: positiveInt(raw.capacity, "carrier.capacity"),
    loadTicks: positiveInt(raw.loadTicks, "carrier.loadTicks")
  };
}

function readPriority(raw: readonly string[]): readonly ResourceType[] {
  if (!Array.isArray(raw) || raw.length !== RESOURCE_COUNT) {
    throw new Error("logistics.priorityOrder must list every resource exactly once");
  }
  const result: ResourceType[] = [];
  for (let i = 0; i < raw.length; i++) {
    const resource = resourceTypeByName(raw[i]);
    if (resource === null) {
      throw new Error(`Unknown resource "${raw[i]}" in logistics.priorityOrder`);
    }
    if (result.indexOf(resource) >= 0) {
      throw new Error(`Duplicate resource "${raw[i]}" in logistics.priorityOrder`);
    }
    result.push(resource);
  }
  return result;
}

const logistics: LogisticsJson = economyConfig.logistics;

export const CARRIER_CONFIG: CarrierConfig = readCarrier(logistics.carrier);

/** Resources ordered from most to least urgent for delivery collection. */
export const RESOURCE_PRIORITY_ORDER: readonly ResourceType[] = readPriority(logistics.priorityOrder);

/** Priority rank per ResourceType: lower values are dispatched first. */
export const RESOURCE_PRIORITY: Uint8Array = (() => {
  const priority = new Uint8Array(RESOURCE_COUNT);
  for (let i = 0; i < RESOURCE_PRIORITY_ORDER.length; i++) {
    priority[RESOURCE_PRIORITY_ORDER[i]] = i;
  }
  return priority;
})();

export function getResourcePriority(resource: ResourceType): number {
  return RESOURCE_PRIORITY[resource];
}
