import roadsConfig from "../../../shared-data/roads.json";
import { closestOnPolyline, dedupePoints, pointSegmentDistanceSq, segmentIntersection } from "./RoadGeometry";
import { RoadGraph } from "./RoadGraph";
import { RoadTerrain } from "./RoadTerrain";
import { RoadEdge, RoadNode, RoadNodeKind, RoadPlan, RoadPoint, RoadSnap } from "./RoadTypes";
import { VoxelGrid } from "./VoxelGrid";

const SNAP_SQ = roadsConfig.snapDistanceDeci * roadsConfig.snapDistanceDeci;
const MAX_PLANARIZE_STEPS = 256;

/** Splits an edge at an existing node, inserting its exact coordinates into both halves. */
export function splitEdgeWithNode(roads: RoadGraph, edgeId: number, nodeId: number): number[] {
  const edge = roads.getEdge(edgeId);
  const node = roads.getNode(nodeId);
  if (edge === null || node === null) return [];
  if (edge.fromId === nodeId || edge.toId === nodeId) return [edgeId];
  const p: RoadPoint = { x: node.x, z: node.z };
  let bestI = 0;
  let bestD = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < edge.waypoints.length; i++) {
    const a = edge.waypoints[i];
    const b = edge.waypoints[i + 1];
    const d = pointSegmentDistanceSq(p.x, p.z, a.x, a.z, b.x, b.z);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  const wp = edge.waypoints;
  const left = dedupePoints([...wp.slice(0, bestI + 1), p]);
  const right = dedupePoints([p, ...wp.slice(bestI + 1)]);
  if (left.length < 2 || right.length < 2) return [edgeId];
  roads.removeEdgeRaw(edgeId);
  const a = roads.addEdge(edge.fromId, nodeId, left, edge.ownerBuildingId, edge.isValid, edge.broken);
  const b = roads.addEdge(nodeId, edge.toId, right, edge.ownerBuildingId, edge.isValid, edge.broken);
  const created: number[] = [];
  if (a !== null) created.push(a.id);
  if (b !== null) created.push(b.id);
  return created;
}

function nodeAt(roads: RoadGraph, x: number, z: number): RoadNode | null {
  for (const node of roads.getNodes()) {
    if (node.x === x && node.z === z) return node;
  }
  return null;
}

/** Splits a public edge at a projected snap point and returns the junction node id. */
export function splitEdgeAtPoint(roads: RoadGraph, edgeId: number, point: RoadPoint): number | null {
  const edge = roads.getEdge(edgeId);
  if (edge === null || edge.ownerBuildingId !== -1) return null;
  const from = roads.getNode(edge.fromId);
  const to = roads.getNode(edge.toId);
  if (from !== null && from.x === point.x && from.z === point.z) return from.id;
  if (to !== null && to.x === point.x && to.z === point.z) return to.id;
  let existing = nodeAt(roads, point.x, point.z);
  if (existing === null) {
    existing = roads.addNode(point.x, point.z, RoadNodeKind.Junction, -1);
  }
  const parts = splitEdgeWithNode(roads, edgeId, existing.id);
  return parts.length > 0 ? existing.id : null;
}

function resolveSnap(roads: RoadGraph, snap: RoadSnap | null, fallback: RoadPoint): number {
  let active = snap;
  if (active !== null && active.kind === "edge" && roads.getEdge(active.targetId) === null) {
    active = roads.findSnap(active.x, active.z);
  }
  if (active === null) return roads.addNode(fallback.x, fallback.z).id;
  if (active.kind === "node" && roads.getNode(active.targetId) !== null) return active.targetId;
  if (active.kind === "edge") {
    const id = splitEdgeAtPoint(roads, active.targetId, { x: active.x, z: active.z });
    if (id !== null) return id;
  }
  const node = nodeAt(roads, active.x, active.z);
  return node !== null ? node.id : roads.addNode(active.x, active.z).id;
}

function intersectEdges(roads: RoadGraph, current: RoadEdge, other: RoadEdge): RoadPoint | null {
  if (other.id === current.id || other.ownerBuildingId !== -1) return null;
  for (let i = 0; i + 1 < current.waypoints.length; i++) {
    const a = current.waypoints[i];
    const b = current.waypoints[i + 1];
    for (let j = 0; j + 1 < other.waypoints.length; j++) {
      const hit = segmentIntersection(a, b, other.waypoints[j], other.waypoints[j + 1]);
      if (hit !== null) return hit;
    }
  }
  return null;
}

function nearestPublicNode(roads: RoadGraph, edge: RoadEdge): RoadNode | null {
  let best: RoadNode | null = null;
  let bestD2 = SNAP_SQ;
  for (const node of roads.getNodes()) {
    if (node.id === edge.fromId || node.id === edge.toId) continue;
    if (node.kind === RoadNodeKind.BuildingDoor) continue;
    const closest = closestOnPolyline(edge.waypoints, node.x, node.z);
    const dx = closest.point.x - node.x;
    const dz = closest.point.z - node.z;
    const d2 = dx * dx + dz * dz;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = node;
    }
  }
  return best;
}

function planarize(roads: RoadGraph, initialEdgeId: number): void {
  const queue: number[] = [initialEdgeId];
  let steps = 0;
  while (queue.length > 0 && steps++ < MAX_PLANARIZE_STEPS) {
    const edgeId = queue.shift()!;
    const current = roads.getEdge(edgeId);
    if (current === null || current.ownerBuildingId !== -1 || current.broken) continue;
    const nearNode = nearestPublicNode(roads, current);
    if (nearNode !== null) {
      const parts = splitEdgeWithNode(roads, current.id, nearNode.id);
      for (let i = 0; i < parts.length; i++) queue.push(parts[i]);
      continue;
    }
    const edges = roads.getEdges();
    let splitDone = false;
    for (let i = 0; i < edges.length && !splitDone; i++) {
      const other = edges[i];
      if (other.id === current.id) continue;
      const hit = intersectEdges(roads, current, other);
      if (hit === null) continue;
      const node = nodeAt(roads, hit.x, hit.z) ??
        roads.addNode(hit.x, hit.z, RoadNodeKind.Junction, -1);
      const partsA = splitEdgeWithNode(roads, current.id, node.id);
      const partsB = splitEdgeWithNode(roads, other.id, node.id);
      for (let k = 0; k < partsA.length; k++) queue.push(partsA[k]);
      for (let k = 0; k < partsB.length; k++) queue.push(partsB[k]);
      splitDone = true;
    }
  }
}

/** Trees along a road route disappear so the road never stays blocked by them. */
export function clearTreesAlongWaypoints(grid: VoxelGrid, points: readonly RoadPoint[]): void {
  const deci = roadsConfig.deciPerCell;
  const reach = deci * 0.75;
  const reachSq = reach * reach;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) / deci));
    const maxX = Math.min(grid.width - 1, Math.ceil((Math.max(a.x, b.x) + reach) / deci));
    const minZ = Math.max(0, Math.floor((Math.min(a.z, b.z) - reach) / deci));
    const maxZ = Math.min(grid.depth - 1, Math.ceil((Math.max(a.z, b.z) + reach) / deci));
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const d2 = pointSegmentDistanceSq(x * deci, z * deci, a.x, a.z, b.x, b.z);
        if (d2 <= reachSq) grid.clearTreeColumn(x, z);
      }
    }
  }
}

/** Commits a valid plan, snapping endpoints, splitting edges and creating junctions. */
export function applyRoadPlan(
  roads: RoadGraph, plan: RoadPlan, grid?: VoxelGrid
): RoadEdge | null {
  if (!plan.isValid) return null;
  const startId = resolveSnap(roads, plan.startSnap, { x: plan.waypoints[0].x, z: plan.waypoints[0].z });
  const endId = resolveSnap(roads, plan.endSnap, {
    x: plan.waypoints[plan.waypoints.length - 1].x,
    z: plan.waypoints[plan.waypoints.length - 1].z
  });
  if (startId === endId) return null;
  const edge = roads.addEdge(startId, endId, plan.waypoints);
  if (edge === null) return null;
  planarize(roads, edge.id);
  if (grid !== undefined) clearTreesAlongWaypoints(grid, plan.waypoints);
  return edge;
}

/** Marks public roads broken by blocks/water; building spurs also recover when clear. */
export function revalidateRoads(roads: RoadGraph, grid: VoxelGrid): void {
  const terrain = new RoadTerrain(grid);
  const edges = roads.getEdges();
  for (let i = 0; i < edges.length; i++) {
    const edge = edges[i];
    if (edge.ownerBuildingId >= 0) {
      const clear = terrain.polylineClear(edge.waypoints, edge.ownerBuildingId);
      if (edge.broken === clear) roads.setBroken(edge.id, !clear);
    } else if (!edge.broken && !terrain.polylineClear(edge.waypoints)) {
      roads.setBroken(edge.id, true);
    }
  }
}
