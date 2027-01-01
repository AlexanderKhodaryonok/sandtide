/** Why an extra carrier could not be hired through the tavern. */
export enum CarrierHireRejectReason {
  None = 0,
  NoTavern = 1,
  NotEnoughTavernSupplies = 2,
  UnknownBuilding = 3,
  LimitReached = 4,
  NoRoom = 5
}

export interface CarrierHiredEvent {
  readonly type: "CARRIER_HIRED";
  /** Building the new carrier is attached to. */
  readonly building: number;
  readonly carrier: number;
}

export interface CarrierHireRejectedEvent {
  readonly type: "CARRIER_HIRE_REJECTED";
  readonly building: number;
  readonly reason: CarrierHireRejectReason;
}

export type CarrierHireEvent = CarrierHiredEvent | CarrierHireRejectedEvent;
