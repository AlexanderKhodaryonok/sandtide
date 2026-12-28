import economyConfig from "../../../../shared-data/economy.json";
import { AmountsJson, RESOURCE_COUNT, copyAmounts } from "../resources/Resources";

export enum BuildingType {
  Warehouse = 0,
  Sawmill = 1,
  Distillery = 2,
  Quarry = 3,
  FalconetTurret = 4,
  TownHall = 5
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
  NotEnoughResources = 5,
  /** This building type is part of the island and cannot be put up by the player. */
  NotBuildable = 6,
  /** A unique building of this type already stands on the island. */
  AlreadyBuilt = 7,
  /** The fixed entrance, its spur or lantern has no clear walkable ground. */
  AccessBlocked = 8
}

export enum BuildingAccessSide {
  South = 0,
  East = 1,
  North = 2,
  West = 3
}

interface AccessJson {
  readonly side: string;
  readonly offset?: number;
  readonly spur?: number;
}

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
  readonly maxHp?: number;
  readonly buildable?: boolean;
  readonly unique?: boolean;
  readonly spawnsCarrier?: boolean;
  readonly carrierCount?: number;
  readonly access?: AccessJson;
}

/** The type of a building by its JSON name; throws on a name that names no type. */
function buildingTypeOf(name: string): BuildingType {
  if (!Object.prototype.hasOwnProperty.call(BuildingType, name)) {
    throw new Error(`Unknown building "${name}" in shared-data/economy.json`);
  }
  const value = BuildingType[name as keyof typeof BuildingType];
  if (typeof value !== "number") {
    throw new Error(`Unknown building "${name}" in shared-data/economy.json`);
  }
  return value;
}

function readCount(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Bad ${label} in shared-data/economy.json: ${value}`);
  }
  return value;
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
    public readonly cycleTicks: number,
    /** Hit points of an attackable building; 0 for the ones that cannot be destroyed. */
    public readonly maxHp: number,
    /** Whether the player may put this type up with the build command. */
    public readonly buildable: boolean,
    /** Only one building of this type may stand on the island at a time. */
    public readonly unique: boolean,
    /** Whether placing this building adds carriers to the island's pool. */
    public readonly spawnsCarrier: boolean,
    /** How many carriers one building of this type adds; 0 when it adds none. */
    public readonly carrierCount: number,
    /** Side of the footprint holding the fixed door. */
    public readonly accessSide: BuildingAccessSide,
    /** Door offset along the wall in cells, positive toward increasing axis. */
    public readonly accessOffset: number,
    /** Distance from the outer wall to the lantern in cells. */
    public readonly accessSpur: number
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

const rows: Readonly<Record<string, BuildingJson>> = economyConfig.buildings;

function readSide(value: string, name: string): BuildingAccessSide {
  if (value === "south") return BuildingAccessSide.South;
  if (value === "east") return BuildingAccessSide.East;
  if (value === "north") return BuildingAccessSide.North;
  if (value === "west") return BuildingAccessSide.West;
  throw new Error(`Unknown access side "${value}" of ${name}`);
}

function readAccess(name: string, access: AccessJson | undefined, size: number): {
  side: BuildingAccessSide; offset: number; spur: number;
} {
  if (access === undefined) throw new Error(`Missing access of ${name} in shared-data/economy.json`);
  const side = readSide(access.side, name);
  const offset = access.offset ?? 0;
  const spur = access.spur ?? 0.9;
  if (typeof offset !== "number" || !Number.isFinite(offset) || Math.abs(offset) > size / 2) {
    throw new Error(`Bad access offset of ${name}`);
  }
  if (typeof spur !== "number" || !Number.isFinite(spur) || spur <= 0.4) {
    throw new Error(`Bad access spur of ${name}`);
  }
  return { side, offset, spur };
}

function readDef(name: string, row: BuildingJson): BuildingDef {
  const size = readCount(row.size, `size of ${name}`);
  if (size < 1) throw new Error(`Size of ${name} in shared-data/economy.json must be at least 1`);
  const maxHp = readCount(row.maxHp ?? 0, `maxHp of ${name}`);
  if (row.maxHp !== undefined && maxHp < 1) {
    throw new Error(`maxHp of ${name} in shared-data/economy.json must be at least 1`);
  }
  const buildable = row.buildable ?? true;
  if (typeof buildable !== "boolean") {
    throw new Error(`Bad buildable of ${name} in shared-data/economy.json: ${String(buildable)}`);
  }
  const unique = row.unique ?? false;
  if (typeof unique !== "boolean") {
    throw new Error(`Bad unique of ${name} in shared-data/economy.json: ${String(unique)}`);
  }
  const spawnsCarrier = row.spawnsCarrier ?? false;
  if (typeof spawnsCarrier !== "boolean") {
    throw new Error(`Bad spawnsCarrier of ${name} in shared-data/economy.json: ${String(spawnsCarrier)}`);
  }
  const carrierCount = row.carrierCount ?? 1;
  if (!spawnsCarrier) {
    if (row.carrierCount !== undefined) {
      throw new Error(`carrierCount of ${name} requires spawnsCarrier in shared-data/economy.json`);
    }
  } else if (!Number.isInteger(carrierCount) || carrierCount < 1) {
    throw new Error(`Bad carrierCount of ${name} in shared-data/economy.json: ${carrierCount}`);
  }
  const access = readAccess(name, row.access, size);
  const def = new BuildingDef(
    buildingTypeOf(name),
    size,
    readCount(row.inputStorage ?? 0, `inputStorage of ${name}`),
    readCount(row.storage ?? row.outputStorage ?? 0, `outputStorage of ${name}`),
    readCount(row.cycleTicks ?? 0, `cycleTicks of ${name}`),
    maxHp,
    buildable,
    unique,
    spawnsCarrier,
    spawnsCarrier ? carrierCount : 0,
    access.side,
    access.offset,
    access.spur
  );
  copyAmounts(def.cost, row.cost ?? {});
  copyAmounts(def.inputs, row.inputs ?? {});
  copyAmounts(def.outputs, row.outputs ?? {});
  return def;
}

const defs: BuildingDef[] = [];

for (const name of Object.keys(rows)) {
  const def = readDef(name, rows[name]);
  if (defs[def.type] !== undefined) {
    throw new Error(`Duplicate building "${name}" in shared-data/economy.json`);
  }
  defs[def.type] = def;
}

for (const key of Object.keys(BuildingType)) {
  const type = BuildingType[key as keyof typeof BuildingType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing building "${key}" in shared-data/economy.json`);
  }
}

/** The stats of a building type. */
export function getBuildingDef(type: BuildingType): BuildingDef {
  return defs[type];
}
