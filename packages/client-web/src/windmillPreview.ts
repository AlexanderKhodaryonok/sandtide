import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createWindmillModel } from "./renderer/buildings/WindmillModel";

startModelPreview({
  buildingType: BuildingType.Windmill,
  createModel: createWindmillModel,
  defaultInputCount: 3,
  defaultOutputCount: 5,
  slowMotionToggle: true,
  dioramaRadius: 3.2,
  maxDistance: 13,
  homeTarget: new THREE.Vector3(0.08, 1.48, 0.02),
  homeOffset: new THREE.Vector3(5.1, 3.0, 5.0)
});
