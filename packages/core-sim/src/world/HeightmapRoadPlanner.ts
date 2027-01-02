import { CellCostFunction, GridPathSearch } from "./GridPathSearch";
import { NaturalObjectManager } from "./NaturalObjectManager";
import {
  canRoadStep, gridStepCost, isRoadTerrainCell, MIN_STEP_COST
} from "./WorldRules";
import { WorldState } from "./WorldState";

/** Plans a cell route for a public road; trees are passable because construction clears them. */
export class HeightmapRoadPlanner {
  private readonly search: GridPathSearch;
  private readonly canEnter: (flat: number) => boolean;
  private readonly canMove: (fromFlat: number, toFlat: number) => boolean;
  private readonly stepCost: CellCostFunction;

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager
  ) {
    this.search = new GridPathSearch(world.width, world.depth, world.totalCells);
    this.canEnter = (flat: number): boolean =>
      isRoadTerrainCell(world, objects, flat, true);
    this.canMove = (fromFlat: number, toFlat: number): boolean =>
      canRoadStep(world, fromFlat, toFlat);
    this.stepCost = (fromFlat: number, toFlat: number): number =>
      gridStepCost(world.elevationFlat(fromFlat), world.elevationFlat(toFlat));
  }

  public plan(startFlat: number, goalFlat: number): Int32Array | null {
    return this.search.find(
      startFlat, goalFlat, this.canEnter, this.canMove, this.stepCost, MIN_STEP_COST
    );
  }

  public planCells(
    startX: number, startZ: number, goalX: number, goalZ: number
  ): Int32Array | null {
    if (!this.world.inBounds(startX, startZ) || !this.world.inBounds(goalX, goalZ)) {
      return null;
    }
    return this.plan(
      this.world.flatIndex(startX, startZ),
      this.world.flatIndex(goalX, goalZ)
    );
  }

  public validate(path: Int32Array): number {
    return this.search.validate(path, this.canEnter, this.canMove);
  }
}
