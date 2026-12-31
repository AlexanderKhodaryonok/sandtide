import { Building } from "@sandtide/core-sim";
import * as THREE from "three";

/** A procedural model for one placed building; its root sits on the footprint floor at the centre. */
export interface BuildingModel {
  readonly root: THREE.Group;
  /** Updates the stock indicators from the building's current buffers. */
  sync(building: Building): void;
  /** Advances idle animations; timeTicks is simulated time in 10 Hz ticks. */
  animate(timeTicks: number, working: boolean): void;
}

/** A building model whose doorway reacts to a worker leaving or entering. */
export interface DoorAnimatedModel extends BuildingModel {
  setDoorOpen(open: boolean): void;
}

export function isDoorAnimatedModel(model: BuildingModel): model is DoorAnimatedModel {
  return typeof (model as Partial<DoorAnimatedModel>).setDoorOpen === "function";
}


/** Whether a building is in the middle of a production/work cycle. */
export function isBuildingWorking(building: Building): boolean {
  return building.isWorking;
}
