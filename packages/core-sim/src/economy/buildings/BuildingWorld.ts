import { SeededRandom } from "../../math/SeededRandom";
import { HeightmapPathfinder } from "../../world/HeightmapPathfinder";
import { HeightmapRoadGraph } from "../../world/HeightmapRoadGraph";
import { NaturalObjectManager } from "../../world/NaturalObjectManager";
import { WorldState } from "../../world/WorldState";
import type { BuildingManager } from "./BuildingManager";

/** Shared simulation services available to world-interacting buildings. */
export interface BuildingWorld {
  readonly state: WorldState;
  readonly objects: NaturalObjectManager;
  readonly rng: SeededRandom;
  readonly roads: HeightmapRoadGraph;
  readonly buildings: BuildingManager;
  readonly pathfinder: HeightmapPathfinder;
}
