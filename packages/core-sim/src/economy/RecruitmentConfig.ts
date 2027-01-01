import economyConfig from "../../../shared-data/economy.json";
import { RecruitmentJson, RecruitmentSquadsJson, SquadRecruitJson } from "./EconomyConfig";
import { RESOURCE_COUNT } from "./resources/Resources";
import { TAVERN_SQUAD_STOCK_COST } from "./TavernConfig";

export enum SquadType {
  Shieldbearers = 0,
  Sappers = 1
}

/** HUD price and label of one recruitable squad type. */
export class SquadRecruitDef {
  public readonly cost: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  public constructor(
    public readonly type: SquadType,
    public readonly name: string,
    public readonly label: string,
    public readonly note: string
  ) {}
}

type SquadName = keyof RecruitmentSquadsJson;

const SQUAD_NAMES: readonly SquadName[] = ["Shieldbearers", "Sappers"];

const SQUAD_TYPE_BY_NAME: ReadonlyMap<string, SquadType> = new Map<string, SquadType>([
  ["Shieldbearers", SquadType.Shieldbearers],
  ["Sappers", SquadType.Sappers]
]);

function readDef(name: SquadName, row: SquadRecruitJson): SquadRecruitDef {
  const type = SQUAD_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown squad "${name}"`);
  if (typeof row.label !== "string" || row.label.length === 0) {
    throw new Error(`Bad label of squad "${name}" in shared-data/economy.json`);
  }
  const def = new SquadRecruitDef(type, name, row.label, row.note ?? "");
  // Squad warehouse stock cost is shared through the tavern config; the tavern
  // input buffer (Rum + Fish) is paid separately by the building itself.
  for (let r = 0; r < RESOURCE_COUNT; r++) def.cost[r] = TAVERN_SQUAD_STOCK_COST[r];
  return def;
}

const recruitment: RecruitmentJson = economyConfig.recruitment;
const maxSquads = recruitment.maxSquads;
if (!Number.isInteger(maxSquads) || maxSquads < 1) {
  throw new Error(`Bad recruitment.maxSquads in shared-data/economy.json: ${maxSquads}`);
}

/** Maximum number of player squads allowed by the economy configuration. */
export const MAX_PLAYER_SQUADS: number = maxSquads;

const rows: RecruitmentSquadsJson = recruitment.squads;
const defs: SquadRecruitDef[] = [];
const order: SquadType[] = [];

if (Object.keys(rows).length !== SQUAD_NAMES.length) {
  throw new Error("Unknown squad in shared-data/economy.json recruitment");
}

for (const name of SQUAD_NAMES) {
  const def = readDef(name, rows[name]);
  defs[def.type] = def;
  order.push(def.type);
}

for (const key of Object.keys(SquadType)) {
  const type = SquadType[key as keyof typeof SquadType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing squad "${key}" in shared-data/economy.json recruitment`);
  }
}

/** Recruitable squad types in economy.json order. */
export const SQUAD_ORDER: readonly SquadType[] = order;

export function getSquadRecruitDef(type: SquadType): SquadRecruitDef {
  return defs[type];
}
