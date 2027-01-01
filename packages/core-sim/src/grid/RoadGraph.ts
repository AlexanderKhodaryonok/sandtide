import roadsConfig from "../../../shared-data/roads.json";
import { closestPointOnSegment, dedupePoints, pointSegmentDistanceSq } from "./RoadGeometry";
import { edgesAt, findRoadRoute } from "./RoadGraphRouting";
import { RoadTerrain } from "./RoadTerrain";
import { BuildingAccess, RoadEdge, RoadNode, RoadNodeKind, RoadPoint, RoadRoute, RoadSnap } from "./RoadTypes";
import { VoxelGrid } from "./VoxelGrid";
const SNAP_SQ = roadsConfig.snapDistanceDeci * roadsConfig.snapDistanceDeci;

/** Mutable road network with deterministic IDs and its building access spurs. */
export class RoadGraph {
  private readonly nodes: Map<number, RoadNode> = new Map<number, RoadNode>();
  private readonly edges: Map<number, RoadEdge> = new Map<number, RoadEdge>();
  private readonly accesses: Map<number, BuildingAccess> = new Map<number, BuildingAccess>();
  private nextNodeId = 0;
  private nextEdgeId = 0;
  private graphVersion = 0;
  public get version(): number { return this.graphVersion; }
  public get nodeCount(): number { return this.nodes.size; }
  public get edgeCount(): number { return this.edges.size; }
  public getNodes(): RoadNode[] { return Array.from(this.nodes.values()); }
  public getEdges(): RoadEdge[] { return Array.from(this.edges.values()); }
  public getNode(id: number): RoadNode | null { return this.nodes.get(id) ?? null; }
  public getEdge(id: number): RoadEdge | null { return this.edges.get(id) ?? null; }
  public getAccess(buildingId: number): BuildingAccess | null { return this.accesses.get(buildingId) ?? null; }
  public getAccesses(): BuildingAccess[] { return Array.from(this.accesses.values()); }

  /** Closest graph node to a deci-point, ties resolved by the lower node id. */
  public findNearestNode(deciX: number, deciZ: number): RoadNode | null {
    let best: RoadNode | null = null;
    let bestD2 = Number.POSITIVE_INFINITY;
    for (const node of this.nodes.values()) {
      const dx = node.x - deciX;
      const dz = node.z - deciZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2 || (d2 === bestD2 && best !== null && node.id < best.id)) {
        best = node;
        bestD2 = d2;
      }
    }
    return best;
  }
  public addNode(x: number, z: number, kind: RoadNodeKind = RoadNodeKind.Junction, buildingId = -1): RoadNode {
    const node: RoadNode = { id: this.nextNodeId++, x, z, kind, buildingId };
    this.nodes.set(node.id, node);
    this.graphVersion++;
    return node;
  }
  public addEdge(
    fromId: number, toId: number, waypoints: readonly RoadPoint[],
    ownerBuildingId = -1, isValid = true, broken = false
  ): RoadEdge | null {
    const from = this.nodes.get(fromId);
    const to = this.nodes.get(toId);
    if (from === undefined || to === undefined || fromId === toId) return null;
    const points = dedupePoints([{ x: from.x, z: from.z }, ...waypoints, { x: to.x, z: to.z }]);
    if (points.length < 2) return null;
    const edge: RoadEdge = {
      id: this.nextEdgeId++, fromId, toId, waypoints: points,
      isValid, broken, ownerBuildingId
    };
    this.edges.set(edge.id, edge);
    this.graphVersion++;
    return edge;
  }

  public removePublicEdge(edgeId: number): boolean {
    const edge = this.edges.get(edgeId);
    if (edge === undefined || edge.ownerBuildingId !== -1) return false;
    this.edges.delete(edgeId);
    this.pruneNode(edge.fromId);
    this.pruneNode(edge.toId);
    this.graphVersion++;
    return true;
  }

  /** Removes an edge during a graph edit (split, revalidation); does not prune nodes. */
  public removeEdgeRaw(edgeId: number): RoadEdge | null {
    const edge = this.edges.get(edgeId);
    if (edge === undefined) return null;
    this.edges.delete(edgeId);
    this.graphVersion++;
    return edge;
  }

  public setBroken(edgeId: number, broken: boolean): void {
    const edge = this.edges.get(edgeId);
    if (edge === undefined || edge.broken === broken) return;
    this.edges.set(edgeId, { ...edge, broken });
    this.graphVersion++;
  }

  private pruneNode(nodeId: number): void {
    const node = this.nodes.get(nodeId);
    if (node === undefined || node.kind === RoadNodeKind.BuildingDoor) return;
    if (edgesAt(this.edges, nodeId).length === 0) {
      this.nodes.delete(nodeId);
      this.graphVersion++;
    }
  }

  public attachBuilding(buildingId: number, door: RoadPoint, lantern: RoadPoint): BuildingAccess {
    const existing = this.accesses.get(buildingId);
    if (existing !== undefined) return existing;
    const doorNode = this.addNode(door.x, door.z, RoadNodeKind.BuildingDoor, buildingId);
    const lanternNode = this.addNode(lantern.x, lantern.z, RoadNodeKind.BuildingLantern, buildingId);
    const edge = this.addEdge(doorNode.id, lanternNode.id, [door, lantern], buildingId)!;
    const access: BuildingAccess = {
      buildingId, doorNodeId: doorNode.id, lanternNodeId: lanternNode.id,
      edgeId: edge.id, door: { x: door.x, z: door.z }, lantern: { x: lantern.x, z: lantern.z }
    };
    this.accesses.set(buildingId, access);
    return access;
  }

  public detachBuilding(buildingId: number): void {
    const access = this.accesses.get(buildingId);
    if (access === undefined) return;
    this.edges.delete(access.edgeId);
    this.nodes.delete(access.doorNodeId);
    if (edgesAt(this.edges, access.lanternNodeId).length === 0) {
      this.nodes.delete(access.lanternNodeId);
    } else {
      this.nodes.set(access.lanternNodeId, {
        id: access.lanternNodeId, x: access.lantern.x, z: access.lantern.z,
        kind: RoadNodeKind.Junction, buildingId: -1
      });
    }
    this.accesses.delete(buildingId);
    this.graphVersion++;
  }

  /** Whether a cell's center lies on or within half a cell of any road node or edge. */
  public isCellOnRoad(x: number, z: number): boolean {
    const deci = roadsConfig.deciPerCell;
    const px = x * deci;
    const pz = z * deci;
    const reach = deci * 0.75;
    const reachSq = reach * reach;
    for (const node of this.nodes.values()) {
      const dx = node.x - px;
      const dz = node.z - pz;
      if (dx * dx + dz * dz <= reachSq) return true;
    }
    for (const edge of this.edges.values()) {
      for (let i = 0; i + 1 < edge.waypoints.length; i++) {
        const a = edge.waypoints[i];
        const b = edge.waypoints[i + 1];
        if (pointSegmentDistanceSq(px, pz, a.x, a.z, b.x, b.z) <= reachSq) return true;
      }
    }
    return false;
  }

  /** Nearest public node or normal edge within the snap radius of a deci-point. */
  public findSnap(x: number, z: number): RoadSnap | null {
    let best: RoadSnap | null = null;
    let bestD2 = SNAP_SQ;
    for (const node of this.nodes.values()) {
      let target = node;
      if (node.kind === RoadNodeKind.BuildingDoor) {
        const access = this.accesses.get(node.buildingId);
        const lantern = access === undefined ? undefined : this.nodes.get(access.lanternNodeId);
        if (lantern === undefined) continue;
        target = lantern;
      }
      const dx = node.x - x;
      const dz = node.z - z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= bestD2) {
        bestD2 = d2;
        best = { kind: "node", targetId: target.id, x: target.x, z: target.z };
      }
    }
    for (const edge of this.edges.values()) {
      if (edge.broken || !edge.isValid) continue;
      for (let i = 0; i + 1 < edge.waypoints.length; i++) {
        const a = edge.waypoints[i];
        const b = edge.waypoints[i + 1];
        const d2 = pointSegmentDistanceSq(x, z, a.x, a.z, b.x, b.z);
        if (d2 >= bestD2) continue;
        if (edge.ownerBuildingId !== -1) {
          const access = this.accesses.get(edge.ownerBuildingId);
          const lantern = access === undefined ? undefined : this.nodes.get(access.lanternNodeId);
          if (lantern === undefined) continue;
          bestD2 = d2;
          best = { kind: "node", targetId: lantern.id, x: lantern.x, z: lantern.z };
          continue;
        }
        const q = closestPointOnSegment(x, z, a.x, a.z, b.x, b.z);
        bestD2 = d2;
        best = { kind: "edge", targetId: edge.id, x: q.x, z: q.z };
      }
    }
    return best;
  }

  /** Builds a valid route over graph edges; broken and invalid edges are skipped. */
  public findRoute(fromNodeId: number, toNodeId: number): RoadRoute | null {
    return findRoadRoute(this.nodes, this.edges, fromNodeId, toNodeId);
  }
}
