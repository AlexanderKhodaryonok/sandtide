import { evaluateBuildingPlacement } from "../../world/BuildingPlacement";
import { NaturalObjectManager } from "../../world/NaturalObjectManager";
import { BuildingPlacementPlan, PlaceRejectReason } from "../../world/PlacementTypes";
import { WorldState } from "../../world/WorldState";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingDef, BuildingRotation, BuildingType } from "./BuildingTypes";
import { Warehouse } from "./Warehouse";

export interface PlacementCheck {
  readonly reason: PlaceRejectReason;
  readonly plan: BuildingPlacementPlan | null;
}

export function checkBuildingPlacement(
  state: WorldState, objects: NaturalObjectManager, def: BuildingDef,
  type: BuildingType, x: number, z: number,
  isCellOccupied: ((x: number, z: number) => boolean) | undefined,
  rotation: BuildingRotation, existing: readonly Building[], hub: Warehouse | null
): PlacementCheck {
  let alreadyBuilt = false;
  for (let i = 0; i < existing.length && !alreadyBuilt; i++) {
    alreadyBuilt = existing[i].type === type;
  }
  if (def.unique && alreadyBuilt) {
    return { reason: PlaceRejectReason.AlreadyBuilt, plan: null };
  }
  const result = evaluateBuildingPlacement(state, objects, def, x, z, rotation);
  if (result.reason !== PlaceRejectReason.None || result.plan === null) {
    return { reason: result.reason, plan: null };
  }
  const plan = result.plan;
  for (let r = 0; r < RESOURCE_COUNT; r++) {
    const cost = def.buildCost[r];
    if (cost === 0) continue;
    if (hub === null || hub.getGoodsCount(r as ResourceType) < cost) {
      return { reason: PlaceRejectReason.NotEnoughResources, plan: null };
    }
  }
  if (isCellOccupied !== undefined) {
    for (let i = 0; i < plan.cells.length; i++) {
      const flat = plan.cells[i];
      if (isCellOccupied(state.xOf(flat), state.zOf(flat))) {
        return { reason: PlaceRejectReason.UnitInWay, plan: null };
      }
    }
  }
  return { reason: PlaceRejectReason.None, plan };
}
