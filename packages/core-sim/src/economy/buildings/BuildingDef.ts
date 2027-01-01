import economyConfig from "../../../../shared-data/economy.json";
import { BuildingsJson } from "../EconomyConfig";
import { BUILDING_NAMES } from "./BuildingDefFields";
import { readDef } from "./BuildingDefReader";
import { BuildingDef, BuildingType } from "./BuildingTypes";

export {
  BoostInputDef, BuildRejectReason, BuildingAccessSide, BuildingDef, BuildingRotation, BuildingType
} from "./BuildingTypes";

const rows: BuildingsJson = economyConfig.buildings;
const defs: BuildingDef[] = [];
const order: BuildingType[] = [];

if (Object.keys(rows).length !== BUILDING_NAMES.length) {
  throw new Error("Unknown building in shared-data/economy.json");
}

for (const name of BUILDING_NAMES) {
  const def = readDef(name, rows[name]);
  if (defs[def.type] !== undefined) throw new Error(`Duplicate building "${name}"`);
  defs[def.type] = def;
  order.push(def.type);
}

for (const key of Object.keys(BuildingType)) {
  const type = BuildingType[key as keyof typeof BuildingType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing building "${key}" in shared-data/economy.json`);
  }
}

/** Building types in the order they are listed in economy.json (used by the HUD). */
export const BUILDING_ORDER: readonly BuildingType[] = order;

/** The stats of a building type. */
export function getBuildingDef(type: BuildingType): BuildingDef {
  return defs[type];
}
