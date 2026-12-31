import {
  BuildingDef, RESOURCE_CATEGORY_COUNT, RESOURCE_ORDER, ResourceCategory, ResourceType,
  TradeOfferDef, getResourceCategoryDef, getResourceDef
} from "@sandtide/core-sim";

function formatAmounts(amounts: Uint8Array, costForm: boolean): string {
  const parts: string[] = [];
  for (const type of RESOURCE_ORDER) {
    const amount = amounts[type];
    if (amount <= 0) continue;
    const def = getResourceDef(type);
    parts.push(`${amount} ${costForm ? def.costLabel : def.label}`);
  }
  return parts.join(" + ");
}

/** Formats a resource amount array with genitive labels, e.g. "8 досок + 4 рома". */
export function formatResourceCost(amounts: Uint8Array): string {
  return formatAmounts(amounts, true);
}

/** Human-readable build cost; free buildings are labelled explicitly. */
export function formatBuildCost(amounts: Uint8Array): string {
  const text = formatAmounts(amounts, true);
  return text.length > 0 ? text : "бесплатно";
}

/** Whether every non-zero resource amount is covered by the current stock. */
export function canAfford(amounts: Uint8Array, stock: readonly number[]): boolean {
  for (const type of RESOURCE_ORDER) {
    if ((stock[type] ?? 0) < amounts[type]) return false;
  }
  return true;
}

function formatCategoryAmounts(amounts: Uint8Array): string {
  const parts: string[] = [];
  for (let c = 1; c < RESOURCE_CATEGORY_COUNT; c++) {
    const amount = amounts[c];
    if (amount <= 0) continue;
    parts.push(`${amount} ${getResourceCategoryDef(c as ResourceCategory).label}`);
  }
  return parts.join(" + ");
}

/** Compact recipe summary derived from economy.json, including the boost input. */
export function formatRecipe(def: BuildingDef): string {
  const specifics = formatAmounts(def.inputs, false);
  const categories = formatCategoryAmounts(def.inputCategories);
  const intakeParts: string[] = [];
  if (specifics.length > 0) intakeParts.push(specifics);
  if (categories.length > 0) intakeParts.push(categories);
  const inputs = intakeParts.length > 0 ? intakeParts.join(" + ") : "авто";
  const outputs = formatAmounts(def.outputs, false);
  if (def.usesWorkerProduction) {
    return `сбор: ${outputs || "—"} · ${def.harvestSec} с`;
  }
  if (inputs === "авто" && outputs.length === 0) return `цикл ${def.cycleSec} с`;
  let intake = inputs;
  if (def.boostInput !== null) {
    const boost = def.boostInput;
    const boostLabel = getResourceDef(boost.resource).label;
    intake = `${inputs} / ${boost.amount} ${boostLabel} ×${boost.speedMultiplier}`;
  }
  return `${intake} → ${outputs || "—"} · ${def.cycleSec} с`;
}

export function hasBuildCost(amounts: Uint8Array): boolean {
  for (const type of RESOURCE_ORDER) {
    if (amounts[type] > 0) return true;
  }
  return false;
}

export function resourceLabel(type: ResourceType): string {
  return getResourceDef(type).label;
}

/** Compact exchange rate of a trading pier offer, e.g. "3 рома → 3 пиастра · 4 с". */
export function formatTradeOffer(def: TradeOfferDef): string {
  const give = getResourceDef(def.giveResource);
  const receive = getResourceDef(def.receiveResource);
  return `${def.giveAmount} ${give.label} → ${def.receiveAmount} ${receive.label} · ${def.cycleSec} с`;
}
