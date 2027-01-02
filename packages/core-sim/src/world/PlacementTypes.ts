import type { BoardwalkPlan } from "../economy/buildings/Boardwalk";
import type { BuildingDef, BuildingRotation } from "../economy/buildings/BuildingTypes";

export enum PlaceRejectReason {
  None = 0,
  OutOfBounds = 1,
  NotBuildable = 2,
  NotOnLand = 3,
  UnevenGround = 4,
  TerrainNotAllowed = 5,
  BuildingOccupied = 6,
  FieldOccupied = 7,
  RoadOccupied = 8,
  AccessOccupied = 9,
  ObjectInFootprint = 10,
  DepositInFootprint = 11,
  NoDeposit = 12,
  NotNearShore = 13,
  AccessBlocked = 14,
  NotInWater = 15,
  NotEnoughFieldSpace = 16,
  AlreadyBuilt = 17,
  NotEnoughResources = 18,
  UnitInWay = 19
}

export interface FarmFieldPlan {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly cells: Int32Array;
}

export interface BuildingPlacementPlan {
  readonly def: BuildingDef;
  readonly x: number;
  readonly z: number;
  readonly elevation: number;
  readonly rotation: BuildingRotation;
  readonly cells: Int32Array;
  readonly boardwalk: BoardwalkPlan | null;
  readonly fields: readonly FarmFieldPlan[];
}

export interface BuildingPlacementResult {
  readonly reason: PlaceRejectReason;
  readonly plan: BuildingPlacementPlan | null;
}
