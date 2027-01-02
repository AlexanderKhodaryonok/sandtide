import { BuildingRotation, BuildingType } from "../economy/buildings/BuildingTypes";
import { NaturalObjectType } from "../terrain/TerrainSpecs";
import { DamageCause } from "./DamageCause";

export interface BuildingPlacedEvent {
  readonly type: "BUILDING_PLACED";
  readonly buildingId: number;
  readonly building: BuildingType;
  readonly x: number;
  readonly z: number;
  readonly elevation: number;
  readonly rotation: BuildingRotation;
}

export interface BuildingRemovedEvent {
  readonly type: "BUILDING_REMOVED";
  readonly buildingId: number;
  readonly building: BuildingType;
  readonly x: number;
  readonly z: number;
}

export interface BuildingDamagedEvent {
  readonly type: "BUILDING_DAMAGED";
  readonly buildingId: number;
  readonly building: BuildingType;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly cause: DamageCause;
}

export interface BuildingDestroyedEvent {
  readonly type: "BUILDING_DESTROYED";
  readonly buildingId: number;
  readonly building: BuildingType;
  readonly x: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export type BuildingEvent =
  | BuildingPlacedEvent
  | BuildingRemovedEvent
  | BuildingDamagedEvent
  | BuildingDestroyedEvent;

export interface ObjectAddedEvent {
  readonly type: "OBJECT_ADDED";
  readonly objectId: number;
  readonly objectType: NaturalObjectType;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
}

export interface ObjectDamagedEvent {
  readonly type: "OBJECT_DAMAGED";
  readonly objectId: number;
  readonly objectType: NaturalObjectType;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly cause: DamageCause;
}

export interface ObjectRemovedEvent {
  readonly type: "OBJECT_REMOVED";
  readonly objectId: number;
  readonly objectType: NaturalObjectType;
  readonly x: number;
  readonly z: number;
  readonly cause: DamageCause;
}

export type NaturalObjectEvent = ObjectAddedEvent | ObjectDamagedEvent | ObjectRemovedEvent;

export interface RoadAddedEvent {
  readonly type: "ROAD_ADDED";
  readonly roadId: number;
  readonly cells: readonly number[];
}

export interface RoadRemovedEvent {
  readonly type: "ROAD_REMOVED";
  readonly roadId: number;
}

export interface RoadStateChangedEvent {
  readonly type: "ROAD_STATE_CHANGED";
  readonly roadId: number;
  readonly broken: boolean;
}

export type RoadEvent = RoadAddedEvent | RoadRemovedEvent | RoadStateChangedEvent;

export type WorldChangeEvent = BuildingEvent | NaturalObjectEvent | RoadEvent;
