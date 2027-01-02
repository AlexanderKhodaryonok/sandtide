import { RoadPoint } from "../../world/RoadPoint";
import {
  RESOURCE_COUNT, ResourceCategory, ResourceType, getResourceDef
} from "../resources/Resources";
import { computeBuildingAccess, getAccessCells } from "./BuildingAccess";
import { BuildingDef, BuildingRotation, BuildingType, getBuildingDef } from "./BuildingDef";

/**
 * A building on the island: a size×size footprint of cells on one relief height,
 * with buffers of goods and its own hit points.
 */
export abstract class Building {
  public readonly def: BuildingDef;
  private hpValue: number;

  constructor(
    public readonly id: number,
    public readonly type: BuildingType,
    /** Corner of the footprint nearest the grid origin. */
    public readonly x: number,
    public readonly z: number,
    /** Height of the footprint from the heightmap. */
    public readonly elevation: number,
    /** Quarter turns around the footprint centre; the default keeps the base access side. */
    public readonly rotation: BuildingRotation = BuildingRotation.None,
    /** Flat cells reserved by this building's body. */
    public footprint: Int32Array = new Int32Array(0)
  ) {
    this.def = getBuildingDef(type);
    this.hpValue = this.def.maxHp;
  }

  public get hp(): number {
    return this.hpValue;
  }

  public get maxHp(): number {
    return this.def.maxHp;
  }

  /** Buildings with maxHp 0 cannot be destroyed; the others stay alive at positive hp. */
  public get isAlive(): boolean {
    return this.def.maxHp <= 0 || this.hpValue > 0;
  }

  /** Applies damage and returns the hit points actually removed. */
  public takeDamage(amount: number): number {
    if (amount <= 0 || this.def.maxHp <= 0 || this.hpValue <= 0) return 0;
    const dealt = Math.min(this.hpValue, Math.floor(amount));
    this.hpValue -= dealt;
    return dealt;
  }

  /** Units of the resource the building gives up: what it has made, or what a warehouse holds. */
  public abstract getGoodsCount(resource: ResourceType): number;
  /** Room left in the buffer goods are brought into, in units. */
  public abstract getReceiveRoom(): number;
  /**
   * Room left for one specific resource. Buildings with several required inputs
   * reserve space for the others so one cargo cannot lock the recipe.
   */
  public getReceiveRoomFor(_resource: ResourceType): number {
    return this.getReceiveRoom();
  }
  /**
   * Whether carriers may bring this resource to the building right now. Static
   * recipes use their BuildingDef; switching buildings such as the trading pier
   * narrow this down to the active offer.
   */
  public acceptsInput(resource: ResourceType): boolean {
    if (this.def.acceptsConcreteInput(resource)) return true;
    const category = getResourceDef(resource).category;
    return category !== ResourceCategory.None && this.def.inputCategories[category] > 0;
  }

  /** Whether the building currently gives this resource out to carriers. */
  public providesOutput(resource: ResourceType): boolean {
    return this.def.outputs[resource] > 0;
  }

  public abstract takeGoods(resource: ResourceType, amount: number): boolean;
  public abstract receiveGoods(resource: ResourceType, amount: number): boolean;
  /**
   * Takes back goods that were taken from the building but not delivered, into the
   * buffer they came from. Never refuses valid goods: a temporary overflow is carried
   * off by the next trips.
   */
  public abstract returnGoods(resource: ResourceType, amount: number): boolean;

  /** Fill of the buffer goods are brought into, 0..1. Zero for a building without one. */
  public getInputFill(): number {
    return this.def.inputBufferMax > 0 ? 1 - this.getReceiveRoom() / this.def.inputBufferMax : 0;
  }

  /** Fill of the buffer goods are taken from, 0..1: for a warehouse, how full its storage is. */
  public getOutputFill(): number {
    if (this.def.outputBufferMax <= 0) return 0;
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.getGoodsCount(r as ResourceType);
    return total / this.def.outputBufferMax;
  }

  /** Fixed door position of this building in deci-cells. */
  public getDoorPoint(): RoadPoint {
    return computeBuildingAccess(this.def, this.x, this.z, this.rotation).door;
  }

  /** Fixed lantern position outside the building in deci-cells. */
  public getLanternPoint(): RoadPoint {
    return computeBuildingAccess(this.def, this.x, this.z, this.rotation).lantern;
  }

  /** Cells whose trees are cleared to keep the entrance approach open. */
  public getAccessFootprintCells(): readonly { x: number; z: number }[] {
    return getAccessCells(this.def, this.x, this.z, this.rotation);
  }

  /** Cell path a carrier follows from the door to the public road network. */
  public getRoadAccessCells(): readonly { x: number; z: number }[] {
    return getAccessCells(this.def, this.x, this.z, this.rotation);
  }

  /** Whether the building is actively running its production animation. */
  public get isWorking(): boolean {
    return false;
  }

  /** Advances the building by one tick. */
  public step(): void {}

  /** Claims world state owned by this building once its footprint is registered. */
  public onPlaced(): void {}

  /** Releases world state owned by this building when it is removed from the island. */
  public onRemoved(): void {}
}
