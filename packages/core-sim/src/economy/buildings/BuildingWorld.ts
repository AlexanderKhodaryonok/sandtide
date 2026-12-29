import { Pathfinder } from "../../grid/Pathfinder";
import { PropGrowthSystem } from "../../grid/PropGrowthSystem";
import { RoadGraph } from "../../grid/RoadGraph";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { SeededRandom } from "../../math/SeededRandom";
import type { BuildingManager } from "./BuildingManager";

/** Shared simulation services available to world-interacting buildings. */
export interface BuildingWorld {
  readonly grid: VoxelGrid;
  readonly rng: SeededRandom;
  readonly roads: RoadGraph;
  readonly buildings: BuildingManager;
  readonly growth: PropGrowthSystem;
  readonly pathfinder: Pathfinder;
}
