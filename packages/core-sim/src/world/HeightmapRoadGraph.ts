import roadsConfig from "../../../shared-data/roads.json";
import { EventLog } from "../utils/EventLog";
import { cellsToFlatIndices } from "./FootprintMath";
import { RoadPoint } from "./RoadPoint";
import { RoadEvent } from "./WorldEvents";
import { GridPathSearch } from "./GridPathSearch";
import { NaturalObjectManager } from "./NaturalObjectManager";
import {
  canRoadStep, gridStepCost, isRoadTerrainCell, MIN_STEP_COST
} from "./WorldRules";
import { WorldState } from "./WorldState";

export interface HeightmapRoad {
  readonly id: number;
  readonly cells: Int32Array;
  broken: boolean;
}

export interface BuildingRoadAccess {
  readonly buildingId: number;
  readonly cells: Int32Array;
  readonly doorFlat: number;
  readonly lanternFlat: number;
}
/** Cell-level road network: routes are flat cell paths across road and access cells. */
export class HeightmapRoadGraph {
  private readonly roads: Map<number, HeightmapRoad> = new Map<number, HeightmapRoad>();
  private readonly cellRoads: Map<number, Set<number>> = new Map<number, Set<number>>();
  private readonly accesses: Map<number, BuildingRoadAccess> = new Map<number, BuildingRoadAccess>();
  private readonly accessCells: Map<number, Set<number>> = new Map<number, Set<number>>();
  private readonly search: GridPathSearch;
  private nextRoadId = 1;
  private readonly changes = new EventLog<RoadEvent>();

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager
  ) {
    this.search = new GridPathSearch(world.width, world.depth, world.totalCells);
  }

  public get roadCount(): number { return this.roads.size; }
  public getRoad(id: number): HeightmapRoad | null { return this.roads.get(id) ?? null; }
  public getAccess(buildingId: number): BuildingRoadAccess | null { return this.accesses.get(buildingId) ?? null; }

  public cellCenterDeci(flat: number): RoadPoint {
    const deci = roadsConfig.deciPerCell;
    return { x: this.world.xOf(flat) * deci, z: this.world.zOf(flat) * deci };
  }

  /** Registers a building's door-to-lantern spur as routable cells. */
  public attachBuilding(
    buildingId: number, cells: readonly { x: number; z: number }[]
  ): BuildingRoadAccess | null {
    const flats = cellsToFlatIndices(this.world, cells);
    if (flats.length === 0) return null;
    return this.attachBuildingCells(buildingId, flats);
  }

  public attachBuildingCells(
    buildingId: number, cells: readonly number[]
  ): BuildingRoadAccess | null {
    if (cells.length === 0) return null;
    this.detachBuilding(buildingId);
    const path = Int32Array.from(cells);
    const access: BuildingRoadAccess = {
      buildingId,
      cells: path,
      doorFlat: path[0],
      lanternFlat: path[path.length - 1]
    };
    this.accesses.set(buildingId, access);
    for (let i = 0; i < path.length; i++) {
      const flat = path[i];
      let owners = this.accessCells.get(flat);
      if (owners === undefined) {
        owners = new Set<number>();
        this.accessCells.set(flat, owners);
      }
      owners.add(buildingId);
    }
    return access;
  }

  /** Building owning an access cell, or -1 for a plain road cell. */
  public accessOwnerAt(flat: number): number {
    const owners = this.accessCells.get(flat);
    if (owners === undefined || owners.size === 0) return -1;
    let best = -1;
    for (const id of owners) {
      if (best < 0 || id < best) best = id;
    }
    return best;
  }

  public detachBuilding(buildingId: number): boolean {
    const access = this.accesses.get(buildingId);
    if (access === undefined) return false;
    for (let i = 0; i < access.cells.length; i++) {
      const flat = access.cells[i];
      const owners = this.accessCells.get(flat);
      if (owners === undefined) continue;
      owners.delete(buildingId);
      if (owners.size === 0) this.accessCells.delete(flat);
    }
    this.accesses.delete(buildingId);
    return true;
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
    this.changes.push({ type: "ROAD_ADDED", roadId: road.id, cells: Array.from(path) });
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
    this.changes.push({ type: "ROAD_REMOVED", roadId: id });
    return true;
  }

  public drainEvents(): RoadEvent[] { return this.changes.drain(); }
  public clearEvents(): void { this.changes.clear(); }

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
      const wasBroken = road.broken;
      road.broken = !valid;
      if (!valid) broken++;
      if (wasBroken !== road.broken) {
        this.changes.push({ type: "ROAD_STATE_CHANGED", roadId: road.id, broken: road.broken });
      }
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

  /** A cell is routable when it lies on an unbroken road or a building access spur. */
  public isCellRoutable(flat: number): boolean {
    if (!this.world.isValidFlat(flat)) return false;
    if (this.isCellUsable(flat)) return true;
    const owners = this.accessCells.get(flat);
    return owners !== undefined && owners.size > 0;
  }

  /** Nearest routable cell to a grid cell, ties resolved by the lower flat index. */
  public findNearestRoutableCell(x: number, z: number): number {
    let best = -1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (const flat of this.cellRoads.keys()) {
      if (!this.isCellUsable(flat)) continue;
      const distance = this.cellDistanceSq(flat, x, z);
      if (distance < bestDistance || (distance === bestDistance && flat < best)) {
        best = flat;
        bestDistance = distance;
      }
    }
    for (const flat of this.accessCells.keys()) {
      const distance = this.cellDistanceSq(flat, x, z);
      if (distance < bestDistance || (distance === bestDistance && flat < best)) {
        best = flat;
        bestDistance = distance;
      }
    }
    return best;
  }

  private cellDistanceSq(flat: number, x: number, z: number): number {
    const dx = this.world.xOf(flat) - x, dz = this.world.zOf(flat) - z;
    return dx * dx + dz * dz;
  }

  public findRoute(fromFlat: number, toFlat: number): Int32Array | null {
    const canEnter = (flat: number): boolean => this.isCellRoutable(flat);
    const canMove = (from: number, to: number): boolean =>
      this.isCellRoutable(from) && this.isCellRoutable(to) &&
      canRoadStep(this.world, from, to);
    const stepCost = (from: number, to: number): number =>
      gridStepCost(this.world.elevationFlat(from), this.world.elevationFlat(to));
    return this.search.find(
      fromFlat, toFlat, canEnter, canMove, stepCost, MIN_STEP_COST
    );
  }
}
