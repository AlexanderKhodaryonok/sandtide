import { ResourceType } from "@sandtide/core-sim";

const DEFAULT_COLOR = 0xffffff;

/** One default color per ResourceType, shared by HUD, warehouse gauges and carrier crates. */
export const RESOURCE_COLORS: ReadonlyMap<ResourceType, number> = new Map<ResourceType, number>([
  [ResourceType.Planks, 0xfde68a],
  [ResourceType.Logs, 0xb45309],
  [ResourceType.SugarCane, 0x65a30d],
  [ResourceType.Rum, 0xfb923c],
  [ResourceType.Coal, 0x71717a],
  [ResourceType.IronOre, 0xc2703f],
  [ResourceType.Iron, 0xdbe4ee],
  [ResourceType.Cannonballs, 0xe2e8f0],
  [ResourceType.Granite, 0x94a3b8],
  [ResourceType.Fish, 0x38bdf8],
  [ResourceType.Bread, 0xd6a35c],
  [ResourceType.CrabMeat, 0xfb7185],
  [ResourceType.Gold, 0xfde047],
  [ResourceType.Doubloons, 0xf59e0b],
  [ResourceType.Grain, 0xedc458],
  [ResourceType.Pig, 0xf2a3b3],
  [ResourceType.Flour, 0xf5ead4],
  [ResourceType.Hardtack, 0xe3b563],
  [ResourceType.SaltPork, 0xb4534a]
]);

export function resourceColorHex(type: ResourceType): number {
  return RESOURCE_COLORS.get(type) ?? DEFAULT_COLOR;
}

export function resourceColorCss(type: ResourceType): string {
  return `#${resourceColorHex(type).toString(16).padStart(6, "0")}`;
}
