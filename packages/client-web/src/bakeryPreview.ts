import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createBakeryModel } from "./renderer/buildings/BakeryModel";

startModelPreview({
  buildingType: BuildingType.Bakery,
  createModel: createBakeryModel,
  defaultInputCount: 3,
  defaultOutputCount: 5,
  slowMotionToggle: true,
  dioramaRadius: 3.2,
  maxDistance: 13,
  homeTarget: new THREE.Vector3(0.02, 1.3, 0.02),
  homeOffset: new THREE.Vector3(5.25, 3.25, 5.45)
});
