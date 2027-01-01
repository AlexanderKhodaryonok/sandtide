import { RoadEdge, RoadNode, RoadPoint, RoadRoute } from "./RoadTypes";

/** Edges touching a node, in the order the graph stored them. */
export function edgesAt(edges: Map<number, RoadEdge>, nodeId: number): RoadEdge[] {
  const out: RoadEdge[] = [];
  for (const edge of edges.values()) {
    if (edge.fromId === nodeId || edge.toId === nodeId) out.push(edge);
  }
  return out;
}

function edgeLength(edge: RoadEdge): number {
  let total = 0;
  for (let i = 0; i + 1 < edge.waypoints.length; i++) {
    total += Math.hypot(
      edge.waypoints[i + 1].x - edge.waypoints[i].x,
      edge.waypoints[i + 1].z - edge.waypoints[i].z
    );
  }
  return total;
}

function reconstructRoute(
  edges: Map<number, RoadEdge>,
  fromId: number, toId: number, prevNode: Map<number, number>, prevEdge: Map<number, number>
): RoadRoute {
  const edgeIds: number[] = [];
  const nodesRev: number[] = [toId];
  let cur = toId;
  while (cur !== fromId) {
    const e = prevEdge.get(cur);
    const p = prevNode.get(cur);
    if (e === undefined || p === undefined) break;
    edgeIds.push(e);
    nodesRev.push(p);
    cur = p;
  }
  edgeIds.reverse();
  const nodeIds = nodesRev.reverse();
  const points: RoadPoint[] = [];
  for (let i = 0; i < edgeIds.length; i++) {
    const edge = edges.get(edgeIds[i])!;
    const forward = edge.fromId === nodeIds[i];
    const wps = forward ? edge.waypoints : [...edge.waypoints].reverse();
    for (let k = 0; k < wps.length; k++) {
      const p = wps[k];
      const last = points.length > 0 ? points[points.length - 1] : null;
      if (last === null || last.x !== p.x || last.z !== p.z) points.push({ x: p.x, z: p.z });
    }
  }
  return { edgeIds, nodeIds, points };
}

/**
 * Dijkstra over the graph's edges: builds a valid route from one node to another,
 * skipping broken and invalid edges. Ties resolve by the lower node id, so the route
 * depends only on the graph contents.
 */
export function findRoadRoute(
  nodes: Map<number, RoadNode>, edges: Map<number, RoadEdge>, fromNodeId: number, toNodeId: number
): RoadRoute | null {
  if (!nodes.has(fromNodeId) || !nodes.has(toNodeId)) return null;
  const ids = Array.from(nodes.keys()).sort((a, b) => a - b);
  const dist: Map<number, number> = new Map<number, number>();
  const prevNode: Map<number, number> = new Map<number, number>();
  const prevEdge: Map<number, number> = new Map<number, number>();
  const done: Set<number> = new Set<number>();
  dist.set(fromNodeId, 0);
  while (true) {
    let current = -1;
    let currentDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (done.has(id)) continue;
      const d = dist.get(id);
      if (d !== undefined && d < currentDist) {
        current = id;
        currentDist = d;
      }
    }
    if (current < 0) return null;
    if (current === toNodeId) break;
    done.add(current);
    const nodeEdges = edgesAt(edges, current);
    for (let i = 0; i < nodeEdges.length; i++) {
      const edge = nodeEdges[i];
      if (edge.broken || !edge.isValid) continue;
      const other = edge.fromId === current ? edge.toId : edge.fromId;
      if (done.has(other)) continue;
      const old = dist.get(other);
      const candidate = currentDist + edgeLength(edge);
      if (old === undefined || candidate < old) {
        dist.set(other, candidate);
        prevNode.set(other, current);
        prevEdge.set(other, edge.id);
      }
    }
  }
  return reconstructRoute(edges, fromNodeId, toNodeId, prevNode, prevEdge);
}
