import roadsConfig from "../../../shared-data/roads.json";
import { GridPathSearch } from "./GridPathSearch";
import { NaturalObjectManager } from "./NaturalObjectManager";
import {
  canRoadStep, gridStepCost, isRoadTerrainCell, MIN_STEP_COST
} from "./WorldRules";
import { WorldState } from "./WorldState";
import { RoadPoint } from "../grid/RoadTypes";

export interface HeightmapRoad {
  readonly id: number;
  readonly cells: Int32Array;
  broken: boolean;
}

/** Cell-level road network: routes are flat cell paths across reserved road cells. */
export class HeightmapRoadGraph {
  private readonly roads: Map<number, HeightmapRoad> = new Map<number, HeightmapRoad>();
  private readonly cellRoads: Map<number, Set<number>> = new Map<number, Set<number>>();
  private readonly search: GridPathSearch;
  private nextRoadId = 1;

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager
  ) {
    this.search = new GridPathSearch(world.width, world.depth, world.totalCells);
  }

  public get roadCount(): number {
    return this.roads.size;
  }

  public getRoad(id: number): HeightmapRoad | null {
    return this.roads.get(id) ?? null;
  }

  public cellCenterDeci(flat: number): RoadPoint {
    const deci = roadsConfig.deciPerCell;
    return { x: this.world.xOf(flat) * deci, z: this.world.zOf(flat) * deci };
  }

  public addRoad(cells: readonly number[]): number {
    if (cells.length === 0 || !this.validPath(cells)) return -1;
    const path = Int32Array.from(cells);
    this.objects.clearTreesInCells(path);
    if (!this.world.reserveRoadCells(cells)) return -1;
    const road: HeightmapRoad = { id: this.nextRoadId++, cells: path, broken: false };
    this.roads.set(road.id, road);
    for (let i = 0; i < path.length; i++) {
      const flat = path[i];
      let owners = this.cellRoads.get(flat);
      if (owners === undefined) {
        owners = new Set<number>();
        this.cellRoads.set(flat, owners);
      }
      owners.add(road.id);
    }
    return road.id;
  }

  private validPath(cells: readonly number[]): boolean {
    const seen: Set<number> = new Set<number>();
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (seen.has(flat)) return false;
      seen.add(flat);
      if (!isRoadTerrainCell(this.world, this.objects, flat, true)) return false;
      if (i > 0 && !canRoadStep(this.world, cells[i - 1], flat)) return false;
    }
    return true;
  }

  public removeRoad(id: number): boolean {
    const road = this.roads.get(id);
    if (road === undefined) return false;
    const released: number[] = [];
    for (let i = 0; i < road.cells.length; i++) {
      const flat = road.cells[i];
      const owners = this.cellRoads.get(flat);
      if (owners === undefined) continue;
      owners.delete(id);
      if (owners.size === 0) {
        this.cellRoads.delete(flat);
        released.push(flat);
      }
    }
    if (released.length > 0) this.world.releaseRoadCells(released);
    this.roads.delete(id);
    return true;
  }

  /** Re-checks every road against masks and terrain; returns the number of broken roads. */
  public revalidate(): number {
    let broken = 0;
    for (const road of this.roads.values()) {
      let valid = true;
      for (let i = 0; i < road.cells.length; i++) {
        const flat = road.cells[i];
        if (
          this.world.roadMask[flat] === 0 ||
          !isRoadTerrainCell(this.world, this.objects, flat, false)
        ) {
          valid = false;
          break;
        }
        if (i > 0 && !canRoadStep(this.world, road.cells[i - 1], flat)) {
          valid = false;
          break;
        }
      }
      road.broken = !valid;
      if (!valid) broken++;
    }
    return broken;
  }

  public isCellUsable(flat: number): boolean {
    if (this.world.roadMask[flat] === 0) return false;
    const owners = this.cellRoads.get(flat);
    if (owners === undefined) return false;
    for (const id of owners) {
      const road = this.roads.get(id);
      if (road !== undefined && road.broken === false) return true;
    }
    return false;
  }

  public findRoute(fromFlat: number, toFlat: number): Int32Array | null {
    const canEnter = (flat: number): boolean => this.isCellUsable(flat);
    const canMove = (from: number, to: number): boolean =>
      this.isCellUsable(from) && this.isCellUsable(to) &&
      canRoadStep(this.world, from, to);
    const stepCost = (from: number, to: number): number =>
      gridStepCost(this.world.elevationFlat(from), this.world.elevationFlat(to));
    return this.search.find(
      fromFlat, toFlat, canEnter, canMove, stepCost, MIN_STEP_COST
    );
  }
}
