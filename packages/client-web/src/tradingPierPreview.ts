import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createTradingPierModel } from "./renderer/buildings/TradingPierModel";

startModelPreview({
  buildingType: BuildingType.TradingPier,
  createModel: createTradingPierModel,
  defaultInputCount: 8,
  defaultOutputCount: 7,
  slowMotionToggle: true,
  shore: { waterY: -0.14, centerZ: 6.4, radius: 2.9 },
  maxDistance: 11.5,
  homeTarget: new THREE.Vector3(0.2, 0.62, 1.2),
  homeOffset: new THREE.Vector3(4.8, 3.0, 6.6)
});
