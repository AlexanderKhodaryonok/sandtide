import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createPowderMillModel } from "./renderer/buildings/PowderMillModel";

startModelPreview({
  buildingType: BuildingType.PowderMill,
  createModel: createPowderMillModel,
  defaultInputCount: 4,
  defaultOutputCount: 4,
  homeTarget: new THREE.Vector3(0, 0.52, -0.04),
  homeOffset: new THREE.Vector3(3.35, 1.7, 4.15)
});
