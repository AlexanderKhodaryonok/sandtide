import { RoadGraph } from "../../grid/RoadGraph";
import { RoadPoint, RoadRoute } from "../../grid/RoadTypes";

interface RouteLeg {
  readonly edgeId: number;
  readonly endNodeId: number;
  readonly points: readonly RoadPoint[];
}

/** Moves continuously in deci-cells strictly along the waypoints of a graph route. */
export class WaypointMover {
  private readonly legs: RouteLeg[] = [];
  private legIndex = 0;
  private segmentIndex = 0;
  private segmentProgress = 0;
  private posX = 0;
  private posZ = 0;
  private completedNodeId: number;
  private finished = false;

  constructor(private readonly route: RoadRoute, roads: RoadGraph) {
    for (let i = 0; i < route.edgeIds.length; i++) {
      const edge = roads.getEdge(route.edgeIds[i]);
      if (edge === null) continue;
      const forward = edge.fromId === route.nodeIds[i];
      const points = forward ? edge.waypoints : [...edge.waypoints].reverse();
      this.legs.push({ edgeId: edge.id, endNodeId: route.nodeIds[i + 1], points });
    }
    this.completedNodeId = route.nodeIds[0];
    const start = this.legs[0]?.points[0] ?? route.points[0];
    this.posX = start.x;
    this.posZ = start.z;
    if (this.legs.length === 0) this.finished = true;
  }

  public get x(): number { return this.posX; }
  public get z(): number { return this.posZ; }
  public get lastCompletedNodeId(): number { return this.completedNodeId; }
  public get destinationNodeId(): number { return this.route.nodeIds[this.route.nodeIds.length - 1]; }
  public get isFinished(): boolean { return this.finished; }

  /** Every remaining graph edge must still exist and be usable. */
  public routeValid(roads: RoadGraph): boolean {
    for (let i = 0; i < this.route.edgeIds.length; i++) {
      const edge = roads.getEdge(this.route.edgeIds[i]);
      if (edge === null || edge.broken || !edge.isValid) return false;
    }
    return true;
  }

  /** Advances by a distance in deci-cells, carrying leftover distance across waypoints. */
  public advance(distance: number): void {
    let left = distance;
    while (!this.finished && left > 0) {
      const leg = this.legs[this.legIndex];
      const a = leg.points[this.segmentIndex];
      const b = leg.points[this.segmentIndex + 1];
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
      if (this.segmentIndex + 1 >= leg.points.length) {
        this.completedNodeId = leg.endNodeId;
        this.legIndex++;
        this.segmentIndex = 0;
        if (this.legIndex >= this.legs.length) this.finished = true;
      }
    }
  }
}
