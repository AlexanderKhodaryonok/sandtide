import { BuildingRotation } from "@sandtide/core-sim";

/** Three.js yaw matching BuildingRotation's quarter-turn convention (+Y, base South → East). */
export function buildingYaw(rotation: BuildingRotation): number {
  return rotation * (Math.PI / 2);
}

/** Adds quarter turns to a rotation, wrapping around the four orientations. */
export function stepBuildingRotation(rotation: BuildingRotation, delta: number): BuildingRotation {
  return (((rotation + delta) % 4 + 4) % 4) as BuildingRotation;
}
