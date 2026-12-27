import { GridPos, Pathfinder, PathMode } from "../../grid/Pathfinder";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { Building } from "../buildings/Building";

/** A cell a carrier can stand in to be at a building, with what decides which one it walks to. */
export interface AccessCell {
  readonly index: number;
  readonly distance: number;
  readonly order: number;
}

/** Nearest first; cells equally far in the order they were listed. */
function nearestFirst(a: AccessCell, b: AccessCell): number {
  return a.distance - b.distance || a.order - b.order;
}

/** Trail-only route queries for carriers: building access cells and warehouse gates. */
export class TrailRouting {
  constructor(private readonly grid: VoxelGrid, private readonly pathfinder: Pathfinder) {}

  /** Access cells of the building, nearest to (fromX, fromZ) first. */
  public candidates(building: Building, fromX: number, fromZ: number): AccessCell[] {
    return this.sorted(building.getAccessCells(this.grid), fromX, fromZ);
  }

  /** Trail cells on the warehouse's access ring: the gates carriers enter and leave it through. */
  public trailGates(hub: Building, fromX: number, fromZ: number): AccessCell[] {
    const cells = hub.getAccessCells(this.grid);
    const trailCells: number[] = [];
    for (let i = 0; i < cells.length; i++) {
      if (this.grid.isTrailIndex(cells[i])) trailCells.push(cells[i]);
    }
    return this.sorted(Int32Array.from(trailCells), fromX, fromZ);
  }

  /** Whether a trail runs from the warehouse gate to any access cell of the building. */
  public gateReaches(gate: number, building: Building, candidates: readonly AccessCell[]): boolean {
    const from: GridPos = {
      x: this.grid.getX(gate), y: this.grid.getY(gate), z: this.grid.getZ(gate)
    };
    for (let i = 0; i < candidates.length; i++) {
      const index = candidates[i].index;
      const to: GridPos = {
        x: this.grid.getX(index), y: building.y, z: this.grid.getZ(index)
      };
      if (this.pathfinder.findPath(from, to, PathMode.RequireTrail) !== null) return true;
    }
    return false;
  }

  public anyGateReaches(
    gates: readonly AccessCell[], building: Building, candidates: readonly AccessCell[]
  ): boolean {
    for (let i = 0; i < gates.length; i++) {
      if (this.gateReaches(gates[i].index, building, candidates)) return true;
    }
    return false;
  }

  public hasRoute(from: GridPos, to: GridPos): boolean {
    return this.pathfinder.findPath(from, to, PathMode.RequireTrail) !== null;
  }

  private sorted(cells: Int32Array, fromX: number, fromZ: number): AccessCell[] {
    const result: AccessCell[] = [];
    for (let i = 0; i < cells.length; i++) {
      const index = cells[i];
      result.push({
        index,
        distance:
          Math.abs(this.grid.getX(index) - fromX) + Math.abs(this.grid.getZ(index) - fromZ),
        order: i
      });
    }
    result.sort(nearestFirst);
    return result;
  }
}
