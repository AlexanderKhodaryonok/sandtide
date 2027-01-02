import { RoadPoint } from "../../world/RoadPoint";
import { HeightmapRoadGraph } from "../../world/HeightmapRoadGraph";

/** Moves continuously in deci-cells along the cell centres of a road/access route. */
export class WaypointMover {
  private readonly points: RoadPoint[];
  private segmentIndex = 0;
  private segmentProgress = 0;
  private posX = 0;
  private posZ = 0;
  private completedCell: number;
  private finished = false;

  constructor(private readonly cells: Int32Array, roads: HeightmapRoadGraph) {
    this.points = [];
    for (let i = 0; i < cells.length; i++) {
      this.points.push(roads.cellCenterDeci(cells[i]));
    }
    this.completedCell = cells[0];
    const start = this.points[0] ?? { x: 0, z: 0 };
    this.posX = start.x;
    this.posZ = start.z;
    if (this.points.length <= 1) this.finished = true;
  }

  public get x(): number { return this.posX; }
  public get z(): number { return this.posZ; }
  public get lastCompletedCell(): number { return this.completedCell; }
  public get destinationCell(): number { return this.cells[this.cells.length - 1]; }
  public get isFinished(): boolean { return this.finished; }

  /** Every remaining graph cell must still be routable. */
  public routeValid(roads: HeightmapRoadGraph): boolean {
    for (let i = this.segmentIndex; i < this.cells.length; i++) {
      if (!roads.isCellRoutable(this.cells[i])) return false;
    }
    return true;
  }

  /** Advances by a distance in deci-cells, carrying leftover distance across cells. */
  public advance(distance: number): void {
    let left = distance;
    while (!this.finished && left > 0) {
      const a = this.points[this.segmentIndex];
      const b = this.points[this.segmentIndex + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      const remaining = length - this.segmentProgress;
      if (left < remaining && length > 0) {
        this.segmentProgress += left;
        const t = this.segmentProgress / length;
        this.posX = a.x + dx * t;
        this.posZ = a.z + dz * t;
        return;
      }
      left -= Math.max(0, remaining);
      this.posX = b.x;
      this.posZ = b.z;
      this.segmentProgress = 0;
      this.segmentIndex++;
      this.completedCell = this.cells[this.segmentIndex];
      if (this.segmentIndex + 1 >= this.points.length) this.finished = true;
    }
  }
}
