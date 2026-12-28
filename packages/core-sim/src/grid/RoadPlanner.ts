import roadsConfig from "../../../shared-data/roads.json";
import { dedupePoints } from "./RoadGeometry";
import { RoadGraph } from "./RoadGraph";
import { smoothRoad } from "./RoadSmoothing";
import { RoadSearchHeap } from "./RoadSearch";
import { RoadTerrain } from "./RoadTerrain";
import {
  RoadPlan, RoadPlanFailure, RoadPoint, RoadSnap
} from "./RoadTypes";
import { VoxelGrid } from "./VoxelGrid";

const DIR_X: readonly number[] = [1, -1, 0, 0, 1, 1, -1, -1];
const DIR_Z: readonly number[] = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * Deterministic obstacle-aware road planner: 0.5-cell A*, string pulling and
 * rounded corners. Planning never mutates the grid or the road graph.
 */
export class RoadPlanner {
  public plan(grid: VoxelGrid, roads: RoadGraph, from: RoadPoint, to: RoadPoint): RoadPlan {
    const terrain = new RoadTerrain(grid);
    const startSnap = roads.findSnap(from.x, from.z);
    const endSnap = roads.findSnap(to.x, to.z);
    const start = startSnap === null ? { x: from.x, z: from.z } : { x: startSnap.x, z: startSnap.z };
    const end = endSnap === null ? { x: to.x, z: to.z } : { x: endSnap.x, z: endSnap.z };

    if (!terrain.pointClear(start.x, start.z) || terrain.surfaceY(start.x, start.z) < 0) {
      return this.failed(from, to, start, end, RoadPlanFailure.StartBlocked, startSnap, endSnap);
    }
    if (!terrain.pointClear(end.x, end.z) || terrain.surfaceY(end.x, end.z) < 0) {
      return this.failed(from, to, start, end, RoadPlanFailure.EndBlocked, startSnap, endSnap);
    }
    if (Math.hypot(end.x - start.x, end.z - start.z) < 1) {
      return this.failed(from, to, start, end, RoadPlanFailure.NoRoute, startSnap, endSnap);
    }

    for (let attempt = 0; attempt < roadsConfig.detourAttempts; attempt++) {
      const margin = roadsConfig.detourMarginCells * Math.pow(2, attempt);
      const raw = this.search(grid, terrain, start, end, margin);
      if (raw === null) continue;
      const waypoints = smoothRoad(raw, terrain);
      if (!terrain.polylineClear(waypoints)) {
        return this.failed(from, to, start, end, RoadPlanFailure.SurfaceBroken, startSnap, endSnap);
      }
      return {
        from, to, waypoints, isValid: true, failure: RoadPlanFailure.None,
        startSnap, endSnap
      };
    }
    return this.failed(from, to, start, end, RoadPlanFailure.NoRoute, startSnap, endSnap);
  }

  private failed(
    from: RoadPoint, to: RoadPoint, start: RoadPoint, end: RoadPoint,
    failure: RoadPlanFailure, startSnap: RoadSnap | null, endSnap: RoadSnap | null
  ): RoadPlan {
    return {
      from, to, waypoints: dedupePoints([start, end]), isValid: false, failure,
      startSnap, endSnap
    };
  }

  private search(
    grid: VoxelGrid, terrain: RoadTerrain, from: RoadPoint, to: RoadPoint, marginCells: number
  ): RoadPoint[] | null {
    const step = roadsConfig.subcellStepDeci;
    const maxKX = (grid.width - 1) * 2;
    const maxKZ = (grid.depth - 1) * 2;
    const marginK = marginCells * 2;
    const fromKX = Math.round(from.x / step);
    const fromKZ = Math.round(from.z / step);
    const toKX = Math.round(to.x / step);
    const toKZ = Math.round(to.z / step);
    const minKX = Math.max(0, Math.min(fromKX, toKX) - marginK);
    const maxKXBound = Math.min(maxKX, Math.max(fromKX, toKX) + marginK);
    const minKZ = Math.max(0, Math.min(fromKZ, toKZ) - marginK);
    const maxKZBound = Math.min(maxKZ, Math.max(fromKZ, toKZ) + marginK);
    if (fromKX < minKX || fromKX > maxKXBound || fromKZ < minKZ || fromKZ > maxKZBound ||
      toKX < minKX || toKX > maxKXBound || toKZ < minKZ || toKZ > maxKZBound) return null;

    const width = maxKXBound - minKX + 1;
    const height = maxKZBound - minKZ + 1;
    const total = width * height;
    const gScore = new Float64Array(total).fill(Number.POSITIVE_INFINITY);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const local = (kx: number, kz: number): number => (kz - minKZ) * width + (kx - minKX);
    const startIdx = local(fromKX, fromKZ);
    const goalIdx = local(toKX, toKZ);
    const heap = new RoadSearchHeap();
    gScore[startIdx] = 0;
    heap.push(startIdx, this.heuristic(fromKX, fromKZ, toKX, toKZ) * step);

    while (heap.size > 0) {
      const current = heap.popIndex();
      if (closed[current] === 1) continue;
      closed[current] = 1;
      if (current === goalIdx) return this.reconstruct(cameFrom, current, width, minKX, minKZ, step, from, to);
      const kx = (current % width) + minKX;
      const kz = Math.floor(current / width) + minKZ;
      const here: RoadPoint = { x: kx * step, z: kz * step };
      for (let d = 0; d < 8; d++) {
        const nx = kx + DIR_X[d];
        const nz = kz + DIR_Z[d];
        if (nx < minKX || nx > maxKXBound || nz < minKZ || nz > maxKZBound) continue;
        const ni = (nz - minKZ) * width + (nx - minKX);
        if (closed[ni] === 1) continue;
        const next: RoadPoint = { x: nx * step, z: nz * step };
        if (!terrain.pointClear(next.x, next.z) || !terrain.stepAllowed(here, next)) continue;
        if (d >= 4) {
          const sideA: RoadPoint = { x: nx * step, z: kz * step };
          const sideB: RoadPoint = { x: kx * step, z: nz * step };
          if (!terrain.pointClear(sideA.x, sideA.z) || !terrain.pointClear(sideB.x, sideB.z) ||
            !terrain.stepAllowed(here, sideA) || !terrain.stepAllowed(sideA, next)) continue;
        }
        const stepCost = d < 4 ? step : Math.SQRT2 * step;
        const ng = gScore[current] + stepCost;
        if (ng >= gScore[ni]) continue;
        gScore[ni] = ng;
        cameFrom[ni] = current;
        heap.push(ni, ng + this.heuristic(nx, nz, toKX, toKZ) * step);
      }
    }
    return null;
  }

  private heuristic(ax: number, az: number, bx: number, bz: number): number {
    const dx = Math.abs(ax - bx);
    const dz = Math.abs(az - bz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  }

  private reconstruct(
    cameFrom: Int32Array, goalIdx: number, width: number,
    minKX: number, minKZ: number, step: number, exactFrom: RoadPoint, exactTo: RoadPoint
  ): RoadPoint[] {
    const reversed: RoadPoint[] = [];
    for (let idx = goalIdx; idx !== -1; idx = cameFrom[idx]) {
      const kx = (idx % width) + minKX;
      const kz = Math.floor(idx / width) + minKZ;
      reversed.push({ x: kx * step, z: kz * step });
    }
    reversed.reverse();
    const points: RoadPoint[] = [{ x: exactFrom.x, z: exactFrom.z }];
    for (let i = 0; i < reversed.length; i++) points.push(reversed[i]);
    points.push({ x: exactTo.x, z: exactTo.z });
    return dedupePoints(points);
  }
}
