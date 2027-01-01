/**
 * Strict shape of shared-data/economy.json. The JSON is the single source of truth
 * for resources, recipes, building prices, carrier logistics and squad hiring.
 * Interfaces use explicit named keys (no dynamic dictionaries) so the parser stays
 * straightforward to port to C#.
 */

export interface CategoryJson {
  readonly label: string;
}

export interface CategoryTableJson {
  readonly Food: CategoryJson;
}

export interface ResourceJson {
  readonly label: string;
  /** Genitive form used by the HUD in cost phrases, e.g. "6 досок". */
  readonly costLabel: string;
  /** Optional resource category tag, e.g. "Food". */
  readonly category?: string;
  /** How many production cycles one unit satisfies in its category. */
  readonly nutrition?: number;
}

export interface ResourceTableJson {
  readonly Planks: ResourceJson;
  readonly Logs: ResourceJson;
  readonly SugarCane: ResourceJson;
  readonly Grain: ResourceJson;
  readonly Pig: ResourceJson;
  readonly Flour: ResourceJson;
  readonly Hardtack: ResourceJson;
  readonly SaltPork: ResourceJson;
  readonly Rum: ResourceJson;
  readonly Coal: ResourceJson;
  readonly IronOre: ResourceJson;
  readonly Iron: ResourceJson;
  readonly Cannonballs: ResourceJson;
  readonly Granite: ResourceJson;
  readonly Fish: ResourceJson;
  readonly Bread: ResourceJson;
  readonly CrabMeat: ResourceJson;
  readonly Gold: ResourceJson;
  readonly Doubloons: ResourceJson;
}

/** Per-resource amounts keyed by resource name; omitted resources mean zero. */
export interface AmountsJson {
  readonly Planks?: number;
  readonly Logs?: number;
  readonly SugarCane?: number;
  readonly Grain?: number;
  readonly Pig?: number;
  readonly Flour?: number;
  readonly Hardtack?: number;
  readonly SaltPork?: number;
  readonly Rum?: number;
  readonly Coal?: number;
  readonly IronOre?: number;
  readonly Iron?: number;
  readonly Cannonballs?: number;
  readonly Granite?: number;
  readonly Fish?: number;
  readonly Bread?: number;
  readonly CrabMeat?: number;
  readonly Gold?: number;
  readonly Doubloons?: number;
}

/** Per-category amounts for recipes that accept any resource in a category. */
export interface CategoryAmountsJson {
  readonly Food?: number;
}

export interface CarrierJson {
  readonly walkSpeedCellsPerSec: number;
  readonly climbSpeedCellsPerSec: number;
  readonly initialCapacity: number;
  readonly capacity: number;
  readonly loadTicks: number;
}

export interface LogisticsJson {
  readonly carrier: CarrierJson;
  /** Resource names ordered from most to least urgent for delivery dispatch. */
  readonly priorityOrder: readonly string[];
}

export interface SquadRecruitJson {
  readonly label: string;
  readonly note?: string;
}

/** Tavern hiring rules: shared warehouse stock cost for squads and carrier limits. */
export interface TavernJson {
  readonly maxCarriersPerBuilding: number;
  readonly squadStockCost: AmountsJson;
}

/** One smugglers' pier exchange: give a single resource, receive another after cycleSec. */
export interface TradeOfferJson {
  readonly label: string;
  readonly give: AmountsJson;
  readonly receive: AmountsJson;
  readonly cycleSec: number;
}

export interface TradeOffersJson {
  readonly BuyCoal: TradeOfferJson;
  readonly BuyIron: TradeOfferJson;
  readonly BuyGranite: TradeOfferJson;
  readonly SellRum: TradeOfferJson;
  readonly SellIron: TradeOfferJson;
}

export interface TradingPierJson {
  readonly defaultOffer: string;
  readonly offers: TradeOffersJson;
}

export interface RecruitmentSquadsJson {
  readonly Shieldbearers: SquadRecruitJson;
  readonly Sappers: SquadRecruitJson;
}

export interface RecruitmentJson {
  readonly maxSquads: number;
  readonly squads: RecruitmentSquadsJson;
}

export interface AccessJson {
  readonly side: string;
  readonly offset?: number;
  readonly spur?: number;
}

/** Alternative input that replaces the base recipe inputs and speeds up the cycle. */
export interface BoostInputJson {
  readonly resource: string;
  readonly amount: number;
  /** Cycle speed multiplier, e.g. 1.5 means the cycle takes 1 / 1.5 as long. */
  readonly speedMultiplier: number;
}

export interface BuildingJson {
  readonly label: string;
  readonly note?: string;
  readonly size: number;
  readonly maxHp?: number;
  readonly buildCost?: AmountsJson;
  readonly allowedTerrains: readonly string[];
  readonly spawnsCarrier?: boolean;
  readonly carrierCount?: number;
  readonly unique?: boolean;
  readonly buildable?: boolean;
  readonly access: AccessJson;
  readonly cycleSec?: number;
  readonly inputBufferMax?: number;
  readonly outputBufferMax?: number;
  readonly inputs?: AmountsJson;
  readonly inputCategories?: CategoryAmountsJson;
  readonly outputs?: AmountsJson;
  readonly boostInput?: BoostInputJson;
  /** Radius in cells for world-interacting buildings (forester, woodcutter, quarry, cane farm). */
  readonly workRadius?: number;
  /** Seconds a planted sapling needs to reach mature growth. */
  readonly treeGrowSec?: number;
  /** Number of circular fields laid out around a farm building. */
  readonly fieldCount?: number;
  /** Radius of one circular field in cells. */
  readonly fieldRadius?: number;
  /** Maximum distance from the farm footprint to a candidate field centre. */
  readonly fieldSearchRadius?: number;
  /** Seconds the farm worker spends harvesting one mature bed. */
  readonly harvestSec?: number;
  /** Seconds the farm worker spends planting one bed. */
  readonly plantSec?: number;
  /** Farm worker walking speed in cells per second. */
  readonly workerWalkSpeedCellsPerSec?: number;
  /** Buildings that must stand near water check this distance from the footprint. */
  readonly requiresShoreDistanceMax?: number;
  /** True when the footprint stands on stilts over open sea cells. */
  readonly waterFootprint?: boolean;
  /** Maximum cells from the footprint edge to the land cell reached by the boardwalk. */
  readonly boardwalkMaxLength?: number;
  /** Prop type that must exist within workRadius for placement (e.g. GraniteDeposit). */
  readonly requiresDeposit?: string;
  /** Hit points removed from the nearest deposit per production cycle. */
  readonly depositDamage?: number;
}

export interface BuildingsJson {
  readonly Warehouse: BuildingJson;
  readonly TownHall: BuildingJson;
  readonly ForesterHut: BuildingJson;
  readonly WoodcutterHut: BuildingJson;
  readonly Sawmill: BuildingJson;
  readonly FishermanHut: BuildingJson;
  readonly CaneFarm: BuildingJson;
  readonly WheatFarm: BuildingJson;
  readonly Windmill: BuildingJson;
  readonly Bakery: BuildingJson;
  readonly PigFarm: BuildingJson;
  readonly Smokehouse: BuildingJson;
  readonly Quarry: BuildingJson;
  readonly Distillery: BuildingJson;
  readonly CoalMine: BuildingJson;
  readonly IronMine: BuildingJson;
  readonly Smeltery: BuildingJson;
  readonly PowderMill: BuildingJson;
  readonly Mint: BuildingJson;
  readonly Tavern: BuildingJson;
  readonly TradingPier: BuildingJson;
  readonly FalconetTurret: BuildingJson;
}

export interface EconomyJson {
  readonly categories: CategoryTableJson;
  readonly resources: ResourceTableJson;
  readonly startStock: AmountsJson;
  /** Starting stock used only when the client runs in development mode. */
  readonly devStartStock: AmountsJson;
  readonly logistics: LogisticsJson;
  readonly tavern: TavernJson;
  readonly tradingPier: TradingPierJson;
  readonly recruitment: RecruitmentJson;
  readonly buildings: BuildingsJson;
}
