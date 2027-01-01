import economyConfig from "../../../shared-data/economy.json";
import gridConfig from "../../../shared-data/grid.json";
import { AmountsJson, TradeOfferJson, TradeOffersJson } from "./EconomyConfig";
import { ResourceType, resourceTypeByName } from "./resources/Resources";

/** Exchange offers of the smugglers' pier, in the order they are listed in the HUD. */
export enum TradeOffer {
  BuyCoal = 0,
  BuyIron = 1,
  BuyGranite = 2,
  SellRum = 3,
  SellIron = 4
}

/** One exchange: a single given resource turns into a single received resource. */
export class TradeOfferDef {
  public constructor(
    public readonly type: TradeOffer,
    public readonly label: string,
    public readonly giveResource: ResourceType,
    public readonly giveAmount: number,
    public readonly receiveResource: ResourceType,
    public readonly receiveAmount: number,
    public readonly cycleSec: number,
    public readonly cycleTicks: number
  ) {}
}

type OfferName = keyof TradeOffersJson;

const OFFER_NAMES: readonly OfferName[] = [
  "BuyCoal", "BuyIron", "BuyGranite", "SellRum", "SellIron"
];

const OFFER_TYPE_BY_NAME: ReadonlyMap<string, TradeOffer> = new Map<string, TradeOffer>([
  ["BuyCoal", TradeOffer.BuyCoal],
  ["BuyIron", TradeOffer.BuyIron],
  ["BuyGranite", TradeOffer.BuyGranite],
  ["SellRum", TradeOffer.SellRum],
  ["SellIron", TradeOffer.SellIron]
]);

const TICKS_PER_SECOND = 1000 / gridConfig.economyTickMs;
const MAX_AMOUNT = 255;

function singleAmount(amounts: AmountsJson, label: string): {
  resource: ResourceType; amount: number;
} {
  const keys = Object.keys(amounts) as (keyof AmountsJson)[];
  if (keys.length !== 1) {
    throw new Error(`tradingPier offer ${label} must name exactly one resource`);
  }
  const name = keys[0];
  const amount = amounts[name];
  const resource = resourceTypeByName(name);
  if (resource === null) {
    throw new Error(`Unknown tradingPier resource "${name}" of ${label}`);
  }
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 1 || amount > MAX_AMOUNT) {
    throw new Error(`Bad tradingPier amount of ${label}: ${String(amount)}`);
  }
  return { resource, amount };
}

function readOffer(name: OfferName): TradeOfferDef {
  const type = OFFER_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown tradingPier offer "${name}"`);
  const row: TradeOfferJson = economyConfig.tradingPier.offers[name];
  if (typeof row.label !== "string" || row.label.length === 0) {
    throw new Error(`Bad label of tradingPier offer ${name}`);
  }
  const give = singleAmount(row.give, `${name}.give`);
  const receive = singleAmount(row.receive, `${name}.receive`);
  const cycleTicks = Math.round(row.cycleSec * TICKS_PER_SECOND);
  if (!Number.isFinite(row.cycleSec) || row.cycleSec <= 0 || cycleTicks < 1) {
    throw new Error(`Bad cycleSec of tradingPier offer ${name}: ${row.cycleSec}`);
  }
  const pier = economyConfig.buildings.TradingPier;
  if (give.amount > (pier.inputBufferMax ?? 0)) {
    throw new Error(`tradingPier offer ${name} does not fit its input buffer`);
  }
  if (receive.amount > (pier.outputBufferMax ?? 0)) {
    throw new Error(`tradingPier offer ${name} does not fit its output buffer`);
  }
  return new TradeOfferDef(
    type, row.label, give.resource, give.amount,
    receive.resource, receive.amount, row.cycleSec, cycleTicks
  );
}

const defs: TradeOfferDef[] = [];

if (Object.keys(economyConfig.tradingPier.offers).length !== OFFER_NAMES.length) {
  throw new Error("Unknown tradingPier offer in shared-data/economy.json");
}
for (const name of OFFER_NAMES) {
  const def = readOffer(name);
  if (defs[def.type] !== undefined) throw new Error(`Duplicate tradingPier offer "${name}"`);
  defs[def.type] = def;
}
for (const key of Object.keys(TradeOffer)) {
  const type = TradeOffer[key as keyof typeof TradeOffer];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing tradingPier offer "${key}" in shared-data/economy.json`);
  }
}

/** Offers in the order declared in economy.json. */
export const TRADE_OFFER_ORDER: readonly TradeOffer[] = OFFER_NAMES.map((name) => {
  const type = OFFER_TYPE_BY_NAME.get(name);
  if (type === undefined) throw new Error(`Unknown tradingPier offer "${name}"`);
  return type;
});

export const DEFAULT_TRADE_OFFER: TradeOffer = (() => {
  const type = OFFER_TYPE_BY_NAME.get(economyConfig.tradingPier.defaultOffer);
  if (type === undefined) {
    throw new Error(`Unknown tradingPier.defaultOffer "${economyConfig.tradingPier.defaultOffer}"`);
  }
  return type;
})();

export function getTradeOfferDef(type: TradeOffer): TradeOfferDef {
  return defs[type];
}

export function isTradeOffer(value: number): value is TradeOffer {
  return Number.isInteger(value) && value >= 0 && value < TRADE_OFFER_ORDER.length;
}
