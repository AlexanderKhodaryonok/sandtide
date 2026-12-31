import { BuildingType } from "@sandtide/core-sim";
import * as THREE from "three";
import { startModelPreview } from "./modelPreview";
import { TAVERN_INPUT_MAX, createTavernModel } from "./renderer/buildings/TavernModel";

startModelPreview({
  buildingType: BuildingType.Tavern,
  createModel: createTavernModel,
  defaultInputCount: TAVERN_INPUT_MAX,
  defaultOutputCount: 4,
  homeTarget: new THREE.Vector3(0.03, 0.74, 0.0),
  homeOffset: new THREE.Vector3(3.9, 2.5, 4.7)
});
