import { SquadFacing, SquadType } from "./SquadTypes";

export enum SquadRecruitRejectReason {
  None = 0,
  LimitReached = 1,
  NotEnoughResources = 2,
  NoRoom = 3,
  UnknownType = 4,
  NoTavern = 5
}

export enum SquadMoveRejectReason {
  None = 0,
  UnknownSquad = 1,
  NoPath = 2,
  InvalidFacing = 3
}

export interface SquadRecruitedEvent {
  readonly type: "SQUAD_RECRUITED";
  readonly squadId: number;
  readonly squadType: SquadType;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly facing: SquadFacing;
}

export interface SquadRecruitRejectedEvent {
  readonly type: "SQUAD_RECRUIT_REJECTED";
  readonly squadType: SquadType;
  readonly reason: SquadRecruitRejectReason;
}

export interface SquadMoveStartedEvent {
  readonly type: "SQUAD_MOVE_STARTED";
  readonly squadId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface SquadArrivedEvent {
  readonly type: "SQUAD_ARRIVED";
  readonly squadId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface SquadPathFailedEvent {
  readonly type: "SQUAD_PATH_FAILED";
  readonly squadId: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly reason: SquadMoveRejectReason;
}

export type SquadEvent =
  | SquadRecruitedEvent
  | SquadRecruitRejectedEvent
  | SquadMoveStartedEvent
  | SquadArrivedEvent
  | SquadPathFailedEvent;
