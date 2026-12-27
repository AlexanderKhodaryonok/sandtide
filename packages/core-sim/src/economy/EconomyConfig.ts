import economyConfig from "../../../shared-data/economy.json";

export enum ResourceType {
  Planks = 0,
  Rum = 1,
  Cannonballs = 2
}

export enum BuildingType {
  Warehouse = 0,
  Sawmill = 1,
  Distillery = 2,
  Quarry = 3
}

/** Why a building cannot be put where the player asked for it. None when it can. */
export enum BuildRejectReason {
  None = 0,
  /** The footprint would leave the grid. */
  OutOfBounds = 1,
  /** A cell of the footprint has no solid block underneath. */
  NoGround = 2,
  /** A cell of the footprint, or the air above it, holds a block, water or another building. */
  Obstructed = 3,
  /** A unit stands in the footprint. */
  UnitInWay = 4,
  /** The warehouse holds less than the building costs. */
  NotEnoughResources = 5
}

/** Slots in every per-resource array: one for each member of ResourceType. */
export const RESOURCE_COUNT: number = 3;

type AmountsJson = Readonly<Record<string, number>>;

/** A row of the "buildings" table in shared-data/economy.json. */
interface BuildingJson {
  readonly size: number;
  readonly storage?: number;
  readonly cost?: AmountsJson;
  readonly cycleTicks?: number;
  readonly inputStorage?: number;
  readonly outputStorage?: number;
  readonly inputs?: AmountsJson;
  readonly outputs?: AmountsJson;
}

/**
 * The stats of one building type, from shared-data/economy.json. Amounts per resource
 * sit in arrays indexed by ResourceType: a building costs cost[r], takes inputs[r] and
 * makes outputs[r] every cycleTicks ticks.
 */
export class BuildingDef {
  public readonly cost: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  public readonly inputs: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  public readonly outputs: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  public constructor(
    public readonly type: BuildingType,
    public readonly size: number,
    /** Units the input buffer holds; 0 when the building takes nothing in. */
    public readonly inputStorage: number,
    /** Units the output buffer (a warehouse's storage) holds. */
    public readonly outputStorage: number,
    public readonly cycleTicks: number
  ) {}

  /** The resource the building takes in for its cycles, -1 when it takes none. */
  public get inputResource(): number {
    return firstAmount(this.inputs);
  }

  /** The resource the building makes, -1 when it makes none. */
  public get outputResource(): number {
    return firstAmount(this.outputs);
  }
}

function firstAmount(amounts: Uint8Array): number {
  for (let r = 0; r < amounts.length; r++) {
    if (amounts[r] > 0) return r;
  }
  return -1;
}

/** Copies a JSON object keyed by resource name into an array indexed by ResourceType. */
function readAmounts(target: Uint8Array, source: AmountsJson): void {
  for (const name of Object.keys(source)) {
    target[ResourceType[name as keyof typeof ResourceType]] = source[name];
  }
}

const rows: Readonly<Record<string, BuildingJson>> = economyConfig.buildings;

function readDef(name: string, row: BuildingJson): BuildingDef {
  const def = new BuildingDef(
    BuildingType[name as keyof typeof BuildingType],
    row.size,
    row.inputStorage ?? 0,
    row.storage ?? row.outputStorage ?? 0,
    row.cycleTicks ?? 0
  );
  readAmounts(def.cost, row.cost ?? {});
  readAmounts(def.inputs, row.inputs ?? {});
  readAmounts(def.outputs, row.outputs ?? {});
  return def;
}

const defs: BuildingDef[] = [];
for (const name of Object.keys(rows)) {
  const def = readDef(name, rows[name]);
  defs[def.type] = def;
}

/** The stats of a building type. */
export function getBuildingDef(type: BuildingType): BuildingDef {
  return defs[type];
}

/** What the warehouse holds at the start of a game, per resource. */
export function createStartStock(): Uint8Array {
  const stock = new Uint8Array(RESOURCE_COUNT);
  readAmounts(stock, economyConfig.startStock);
  return stock;
}
