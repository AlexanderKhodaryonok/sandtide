import { CellCostFunction, GridPathSearch } from "./GridPathSearch";
import { NaturalObjectManager } from "./NaturalObjectManager";
import {
  canStepElevation, gridStepCost, isWalkerCell, MIN_STEP_COST
} from "./WorldRules";
import { WorldState } from "./WorldState";

/** Walk A* over heightmap cells; paths are flat cell indices without any Y component. */
export class HeightmapPathfinder {
  private readonly search: GridPathSearch;
  private readonly canEnter: (flat: number) => boolean;
  private readonly canMove: (fromFlat: number, toFlat: number) => boolean;
  private readonly stepCost: CellCostFunction;

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager
  ) {
    this.search = new GridPathSearch(world.width, world.depth, world.totalCells);
    this.canEnter = (flat: number): boolean => isWalkerCell(world, objects, flat);
    this.canMove = (fromFlat: number, toFlat: number): boolean => {
      return this.cardinal(fromFlat, toFlat) &&
        canStepElevation(world.elevationFlat(fromFlat), world.elevationFlat(toFlat));
    };
    this.stepCost = (fromFlat: number, toFlat: number): number =>
      gridStepCost(world.elevationFlat(fromFlat), world.elevationFlat(toFlat));
  }

  private cardinal(fromFlat: number, toFlat: number): boolean {
    const fx = fromFlat % this.world.width;
    const fz = (fromFlat / this.world.width) | 0;
    const tx = toFlat % this.world.width;
    const tz = (toFlat / this.world.width) | 0;
    return Math.abs(fx - tx) + Math.abs(fz - tz) === 1;
  }

  public isWalkable(x: number, z: number): boolean {
    if (!this.world.inBounds(x, z)) return false;
    return isWalkerCell(this.world, this.objects, this.world.flatIndex(x, z));
  }

  public findPath(startX: number, startZ: number, goalX: number, goalZ: number): Int32Array | null {
    if (!this.world.inBounds(startX, startZ) || !this.world.inBounds(goalX, goalZ)) {
      return null;
    }
    return this.findPathFlat(
      this.world.flatIndex(startX, startZ),
      this.world.flatIndex(goalX, goalZ)
    );
  }

  public findPathFlat(startFlat: number, goalFlat: number): Int32Array | null {
    return this.search.find(
      startFlat, goalFlat, this.canEnter, this.canMove, this.stepCost, MIN_STEP_COST
    );
  }

  /** Index of the first cell of the route that cannot be walked, or -1 when valid. */
  public validatePath(path: Int32Array): number {
    return this.search.validate(path, this.canEnter, this.canMove);
  }
}
