import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createSmelteryModel } from "./renderer/buildings/SmelteryModel";

startModelPreview({
  buildingType: BuildingType.Smeltery,
  createModel: createSmelteryModel,
  homeTarget: new THREE.Vector3(-0.22, 1.2, -0.08),
  homeOffset: new THREE.Vector3(3.7, 1.6, 4.35)
});
