import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createPigFarmModel } from "./renderer/buildings/PigFarmModel";

startModelPreview({
  buildingType: BuildingType.PigFarm,
  createModel: createPigFarmModel,
  defaultInputCount: 4,
  defaultOutputCount: 2,
  slowMotionToggle: true,
  dioramaRadius: 4.3,
  maxDistance: 18,
  homeTarget: new THREE.Vector3(-0.25, 0.78, 0.62),
  homeOffset: new THREE.Vector3(8.6, 6.4, 4.0)
});
