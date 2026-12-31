import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { createMintModel } from "./renderer/buildings/MintModel";

startModelPreview({
  buildingType: BuildingType.Mint,
  createModel: createMintModel,
  defaultInputCount: 6,
  defaultOutputCount: 10,
  slowMotionToggle: true,
  homeTarget: new THREE.Vector3(-0.15, 0.84, -0.02),
  homeOffset: new THREE.Vector3(4.0, 2.5, 4.9)
});
