import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createSmokehouseModel } from "./renderer/buildings/SmokehouseModel";

startModelPreview({
  buildingType: BuildingType.Smokehouse,
  createModel: createSmokehouseModel,
  defaultInputCount: 2,
  defaultOutputCount: 4,
  slowMotionToggle: true,
  dioramaRadius: 3.4,
  maxDistance: 16,
  homeTarget: new THREE.Vector3(-0.02, 0.72, 0.02),
  homeOffset: new THREE.Vector3(7.2, 5.6, 5.2)
});
