import { Building, Workshop } from "@sandtide/core-sim";
import * as THREE from "three";

/** A procedural model for one placed building; its root sits on the footprint floor at the centre. */
export interface BuildingModel {
  readonly root: THREE.Group;
  /** Updates the stock indicators from the building's current buffers. */
  sync(building: Building): void;
  /** Advances idle animations; timeTicks is simulated time in 10 Hz ticks. */
  animate(timeTicks: number, working: boolean): void;
}

/** Whether a building is in the middle of a production cycle. */
export function isBuildingWorking(building: Building): boolean {
  return building instanceof Workshop && building.isWorking;
}
