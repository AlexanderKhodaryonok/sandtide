import economyConfig from "../../../../shared-data/economy.json";

export enum ResourceType {
  Planks = 0,
  Rum = 1,
  Cannonballs = 2
}

/** Slots in every per-resource array: one for each member of ResourceType. */
export const RESOURCE_COUNT: number = 3;

export type AmountsJson = Readonly<Record<string, number>>;

const MAX_AMOUNT = 255;

/** The index of a resource by its JSON name; throws on a key that names no resource. */
function resourceIndex(name: string): ResourceType {
  if (!Object.prototype.hasOwnProperty.call(ResourceType, name)) {
    throw new Error(`Unknown resource "${name}" in shared-data/economy.json`);
  }
  const value = ResourceType[name as keyof typeof ResourceType];
  if (typeof value !== "number") {
    throw new Error(`Unknown resource "${name}" in shared-data/economy.json`);
  }
  return value;
}

/** Copies a JSON object keyed by resource name into an array indexed by ResourceType. */
export function copyAmounts(target: Uint8Array, source: AmountsJson): void {
  for (const name of Object.keys(source)) {
    const amount = source[name];
    if (!Number.isInteger(amount) || amount < 0 || amount > MAX_AMOUNT) {
      throw new Error(`Bad amount for "${name}" in shared-data/economy.json: ${amount}`);
    }
    target[resourceIndex(name)] = amount;
  }
}

/** What the warehouse holds at the start of a game, per resource. */
export function createStartStock(): Uint8Array {
  const stock = new Uint8Array(RESOURCE_COUNT);
  copyAmounts(stock, economyConfig.startStock);
  return stock;
}
