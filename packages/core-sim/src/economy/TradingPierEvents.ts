import { TradeOffer } from "./TradingPierConfig";

/** Why the trading pier could not switch its active exchange offer. */
export enum TradeOfferRejectReason {
  None = 0,
  UnknownBuilding = 1,
  NotTradingPier = 2,
  InvalidOffer = 3,
  /** A trade is running or the output buffer cannot take unspent input for return. */
  OfferBusy = 4
}

export interface TradeOfferSetEvent {
  readonly type: "TRADE_OFFER_SET";
  readonly building: number;
  readonly offer: TradeOffer;
}

export interface TradeOfferRejectedEvent {
  readonly type: "TRADE_OFFER_REJECTED";
  readonly building: number;
  readonly offer: TradeOffer;
  readonly reason: TradeOfferRejectReason;
}

export type TradeOfferEvent = TradeOfferSetEvent | TradeOfferRejectedEvent;
