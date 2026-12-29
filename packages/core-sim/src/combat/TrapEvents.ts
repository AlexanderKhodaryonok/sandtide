/** Why a doubloon trap could not be placed or linked. */
export enum TrapRejectReason {
  None = 0,
  OutOfBounds = 1,
  NoGround = 2,
  Occupied = 3,
  NotEnoughResources = 4,
  NotADoubloon = 5,
  NotASluice = 6
}

export interface DoubloonPlacedEvent {
  readonly type: "DOUBLOON_PLACED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly costPlanks: number;
}

export interface DoubloonRejectedEvent {
  readonly type: "DOUBLOON_REJECTED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly reason: TrapRejectReason;
}

export interface DoubloonLinkedEvent {
  readonly type: "DOUBLOON_LINKED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sluiceX: number;
  readonly sluiceY: number;
  readonly sluiceZ: number;
}

export interface DoubloonLinkRejectedEvent {
  readonly type: "DOUBLOON_LINK_REJECTED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sluiceX: number;
  readonly sluiceY: number;
  readonly sluiceZ: number;
  readonly reason: TrapRejectReason;
}

/** An enemy stepped on the plate and the 0.5 s fuse has started. */
export interface DoubloonPressedEvent {
  readonly type: "DOUBLOON_PRESSED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sluiceX: number;
  readonly sluiceY: number;
  readonly sluiceZ: number;
  readonly delayTicks: number;
}

/** The fuse ran out; the linked sluice opens when opened is true. */
export interface DoubloonFiredEvent {
  readonly type: "DOUBLOON_FIRED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly sluiceX: number;
  readonly sluiceY: number;
  readonly sluiceZ: number;
  readonly opened: boolean;
}

/** The 15 s cooldown is over and the plate is armed again. */
export interface DoubloonRearmedEvent {
  readonly type: "DOUBLOON_REARMED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export type TrapEvent =
  | DoubloonPlacedEvent
  | DoubloonRejectedEvent
  | DoubloonLinkedEvent
  | DoubloonLinkRejectedEvent
  | DoubloonPressedEvent
  | DoubloonFiredEvent
  | DoubloonRearmedEvent;
