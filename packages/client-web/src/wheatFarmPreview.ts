import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createWheatFarmPreviewModel } from "./renderer/buildings/WheatFarmPreviewModel";

startModelPreview({
  buildingType: BuildingType.WheatFarm,
  createModel: createWheatFarmPreviewModel,
  defaultOutputCount: 5,
  slowMotionToggle: true,
  dioramaRadius: 6.0,
  maxDistance: 19,
  homeTarget: new THREE.Vector3(-1.35, 0.95, 0.14),
  homeOffset: new THREE.Vector3(-5.5, 3.95, 7.7)
});
