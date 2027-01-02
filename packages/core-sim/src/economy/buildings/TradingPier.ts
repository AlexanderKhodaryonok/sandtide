import { RoadPoint } from "../../world/RoadPoint";
import { getAccessCellsBetween } from "./BuildingAccess";
import {
  DEFAULT_TRADE_OFFER, TradeOffer, getTradeOfferDef, isTradeOffer
} from "../TradingPierConfig";
import { TradeOfferRejectReason } from "../TradingPierEvents";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { BoardwalkPlan, boardwalkAccessLayout } from "./Boardwalk";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * Smugglers' pier: converts one delivered resource into another according to the
 * active exchange offer. Buy offers spend Doubloons on scarce goods; sell offers
 * turn surplus Rum or Iron into Doubloons. Carriers fill the input buffer and haul
 * finished trades out of the output buffer, so every exchange is physical cargo.
 */
export class TradingPier extends Building {
  private readonly input: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  private readonly output: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  private offerType: TradeOffer = DEFAULT_TRADE_OFFER;
  private cycleTicksDone = 0;
  private cycleTicksTotal = 0;

  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None,
    /** Shore connection computed on placement; null only for detached test instances. */
    public readonly boardwalk: BoardwalkPlan | null = null
  ) {
    super(id, BuildingType.TradingPier, x, z, elevation, rotation, new Int32Array(0));
  }

  /** The road reaches the pier at the shore end of its boardwalk, not at the footprint. */
  public getDoorPoint(): RoadPoint {
    return this.boardwalk === null ? super.getDoorPoint() : boardwalkAccessLayout(this.boardwalk).door;
  }

  public getLanternPoint(): RoadPoint {
    return this.boardwalk === null
      ? super.getLanternPoint()
      : boardwalkAccessLayout(this.boardwalk).lantern;
  }

  public getAccessFootprintCells(): readonly { x: number; z: number }[] {
    return this.boardwalk === null ? super.getAccessFootprintCells() : this.boardwalk.cells;
  }

  public override getRoadAccessCells(): readonly { x: number; z: number }[] {
    return this.boardwalk === null
      ? super.getRoadAccessCells()
      : getAccessCellsBetween(this.getDoorPoint(), this.getLanternPoint());
  }

  public get offer(): TradeOffer {
    return this.offerType;
  }

  public get isWorking(): boolean {
    return this.cycleTicksDone > 0;
  }

  /**
   * Whether the exchange can be switched now. Unspent input is moved to the
   * output buffer for carriers to haul back, so the output buffer needs room.
   */
  public get canChangeOffer(): boolean {
    return !this.isWorking && this.getOutputTotal() + this.getInputTotal() <= this.def.outputBufferMax;
  }

  /** Switches the exchange; refused while a trade runs or the output cannot take unspent goods. */
  public setOffer(offer: TradeOffer): TradeOfferRejectReason {
    if (!isTradeOffer(offer)) return TradeOfferRejectReason.InvalidOffer;
    if (offer === this.offerType) return TradeOfferRejectReason.None;
    if (!this.canChangeOffer) return TradeOfferRejectReason.OfferBusy;
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.input[r] === 0) continue;
      this.output[r] += this.input[r];
      this.input[r] = 0;
    }
    this.offerType = offer;
    return TradeOfferRejectReason.None;
  }

  public acceptsInput(resource: ResourceType): boolean {
    return getTradeOfferDef(this.offerType).giveResource === resource;
  }

  public providesOutput(resource: ResourceType): boolean {
    return getTradeOfferDef(this.offerType).receiveResource === resource || this.output[resource] > 0;
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.output[resource];
  }

  public getReceiveRoom(): number {
    return Math.max(0, this.def.inputBufferMax - this.getInputTotal());
  }

  public getReceiveRoomFor(resource: ResourceType): number {
    if (!this.acceptsInput(resource)) return 0;
    return this.getReceiveRoom();
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (amount < 1 || this.output[resource] < amount) return false;
    this.output[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (amount < 1 || !this.acceptsInput(resource)) return false;
    if (this.getReceiveRoomFor(resource) < amount) return false;
    this.input[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (amount < 1) return false;
    this.output[resource] += amount;
    return true;
  }

  public step(): void {
    if (this.cycleTicksTotal === 0 && !this.startTrade()) return;
    this.cycleTicksDone++;
    if (this.cycleTicksDone < this.cycleTicksTotal) return;

    const def = getTradeOfferDef(this.offerType);
    this.output[def.receiveResource] += def.receiveAmount;
    this.cycleTicksDone = 0;
    this.cycleTicksTotal = 0;
  }

  private startTrade(): boolean {
    const def = getTradeOfferDef(this.offerType);
    if (this.input[def.giveResource] < def.giveAmount) return false;
    if (this.getOutputTotal() + def.receiveAmount > this.def.outputBufferMax) return false;
    this.input[def.giveResource] -= def.giveAmount;
    this.cycleTicksTotal = def.cycleTicks;
    this.cycleTicksDone = 0;
    return true;
  }

  private getInputTotal(): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.input[r];
    return total;
  }

  private getOutputTotal(): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.output[r];
    return total;
  }
}
