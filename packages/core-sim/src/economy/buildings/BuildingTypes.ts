import { NaturalObjectType } from "../../terrain/TerrainSpecs";
import {
  RESOURCE_CATEGORY_COUNT, RESOURCE_COUNT, ResourceCategory, ResourceType, getResourceDef
} from "../resources/Resources";
import { BuildingAccessSide, BuildingType } from "./BuildingEnums";
import { TerrainType } from "./Terrain";

export {
  BuildRejectReason, BuildingAccessSide, BuildingRotation, BuildingType
} from "./BuildingEnums";

/** Optional accelerated recipe input, e.g. Rum instead of a Food-category resource in a mine. */
export class BoostInputDef {
  public constructor(
    public readonly resource: ResourceType,
    public readonly amount: number,
    public readonly speedMultiplier: number
  ) {}
}

/**
 * The stats of one building type, compiled from shared-data/economy.json. Amounts per
 * resource sit in arrays indexed by ResourceType: a building costs buildCost[r],
 * takes inputs[r] and makes outputs[r] per production cycle.
 */
export class BuildingDef {
  public readonly buildCost: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  public readonly inputs: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  public readonly inputCategories: Uint8Array = new Uint8Array(RESOURCE_CATEGORY_COUNT);
  public readonly outputs: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  /** Ticks per base cycle, derived from cycleSec and the economy tick length. */
  public readonly cycleTicks: number;

  public constructor(
    public readonly type: BuildingType,
    public readonly label: string,
    public readonly note: string,
    public readonly size: number,
    /** Units the input buffer holds; 0 when the building takes nothing in. */
    public readonly inputBufferMax: number,
    /** Units the output buffer (a warehouse's storage) holds. */
    public readonly outputBufferMax: number,
    /** Base production cycle length in seconds; 0 when the building has no cycle. */
    public readonly cycleSec: number,
    ticksPerSec: number,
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
    public readonly accessSpur: number,
    public readonly allowedTerrains: readonly TerrainType[],
    public readonly boostInput: BoostInputDef | null,
    /** Radius in cells for forester/woodcutter/quarry work; 0 when not used. */
    public readonly workRadius: number,
    /** Seconds a planted sapling takes to mature; 0 when not a forester. */
    public readonly treeGrowSec: number,
    /** Maximum distance to water for shore-bound buildings; -1 when unrestricted. */
    public readonly requiresShoreDistanceMax: number,
    /** Natural object that must exist within workRadius before placement; None when not required. */
    public readonly requiresDeposit: NaturalObjectType,
    /** Hit points taken from the nearest deposit per production cycle. */
    public readonly depositDamage: number,
    /** Number of circular fields owned by this building; 0 when it has none. */
    public readonly fieldCount: number,
    /** Radius of one field in cells. */
    public readonly fieldRadius: number,
    /** Maximum search distance from the footprint to a field centre. */
    public readonly fieldSearchRadius: number,
    /** Seconds the farm worker spends harvesting one crop. */
    public readonly harvestSec: number,
    /** Seconds the farm worker spends planting one crop. */
    public readonly plantSec: number,
    /** Farm worker walking speed in cells per second. */
    public readonly workerWalkSpeedCellsPerSec: number,
    /** Whether the footprint stands on stilts over sea cells instead of on ground. */
    public readonly waterFootprint: boolean = false,
    /** Maximum cells from the footprint edge to the boardwalk's shore landing; 0 when none. */
    public readonly boardwalkMaxLength: number = 0
  ) {
    this.cycleTicks = Math.round(cycleSec * ticksPerSec);
    this.harvestTicks = harvestSec > 0 ? Math.max(1, Math.round(harvestSec * ticksPerSec)) : 0;
    this.plantTicks = plantSec > 0 ? Math.max(1, Math.round(plantSec * ticksPerSec)) : 0;
  }

  /** Ticks the farm worker spends on one harvest. */
  public readonly harvestTicks: number;
  /** Ticks the farm worker spends on one planting. */
  public readonly plantTicks: number;

  /** Whether a worker produces this building's outputs instead of a timed recipe cycle. */
  public get usesWorkerProduction(): boolean {
    return this.fieldCount > 0 && this.fieldRadius > 0 && this.fieldSearchRadius > 0 &&
      this.harvestTicks > 0 && this.plantTicks > 0 && this.workerWalkSpeedCellsPerSec > 0;
  }

  /** Backwards-compatible name for buildCost. */
  public get cost(): Uint8Array {
    return this.buildCost;
  }

  /** Backwards-compatible name for inputBufferMax. */
  public get inputStorage(): number {
    return this.inputBufferMax;
  }

  /** Backwards-compatible name for outputBufferMax. */
  public get outputStorage(): number {
    return this.outputBufferMax;
  }

  public get inputResource(): number {
    return firstAmount(this.inputs);
  }

  public get outputResource(): number {
    return firstAmount(this.outputs);
  }

  public get hasRecipe(): boolean {
    return this.cycleTicks > 0 || this.usesWorkerProduction;
  }

  /**
   * Whether this building accepts the concrete resource into its input buffer:
   * an exact recipe input, any unit of a required category (e.g. Food), or the boost input.
   */
  public acceptsInput(resource: ResourceType): boolean {
    if (this.acceptsConcreteInput(resource)) return true;
    const category = getResourceDef(resource).category;
    return category !== ResourceCategory.None && this.inputCategories[category] > 0;
  }

  /** Exact recipe input or boost resource, as opposed to a category match. */
  public acceptsConcreteInput(resource: ResourceType): boolean {
    if (this.inputs[resource] > 0) return true;
    return this.boostInput !== null && this.boostInput.resource === resource;
  }

  public getCategoryInput(category: ResourceCategory): number {
    return this.inputCategories[category];
  }

  public allowsTerrain(terrain: TerrainType | null): boolean {
    if (terrain === null) return false;
    for (let i = 0; i < this.allowedTerrains.length; i++) {
      if (this.allowedTerrains[i] === terrain) return true;
    }
    return false;
  }

  /** Cycle length in ticks when the boost input is used instead of the base inputs. */
  public getBoostedCycleTicks(): number {
    if (this.boostInput === null) return this.cycleTicks;
    return Math.max(1, Math.round(this.cycleTicks / this.boostInput.speedMultiplier));
  }

  /** Whether any recipe input, including category inputs, is configured. */
  public get hasInputs(): boolean {
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.inputs[r] > 0) return true;
    }
    for (let c = 0; c < RESOURCE_CATEGORY_COUNT; c++) {
      if (this.inputCategories[c] > 0) return true;
    }
    return false;
  }
}

function firstAmount(amounts: Uint8Array): number {
  for (let r = 0; r < amounts.length; r++) {
    if (amounts[r] > 0) return r;
  }
  return -1;
}
