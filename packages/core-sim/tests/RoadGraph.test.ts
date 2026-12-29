import { describe, expect, it } from "vitest";
import {
  BlockType, BuildingManager, BuildingType, LogisticsManager, ResourceType, RoadGraph, RoadPlanner,
  Sawmill, VoxelGrid, Warehouse, applyRoadPlan, pointSegmentDistanceSq, type RoadPoint
} from "../src";

function flatGrid(): VoxelGrid {
  const grid = new VoxelGrid();
  for (let z = 0; z < 12; z++) {
    for (let x = 0; x < 20; x++) grid.setBlock(x, 0, z, BlockType.WetSand);
  }
  return grid;
}

function distanceToRoute(points: readonly RoadPoint[], x: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i + 1 < points.length; i++) {
    const d2 = pointSegmentDistanceSq(x, z, points[i].x, points[i].z, points[i + 1].x, points[i + 1].z);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

describe("RoadGraph", () => {
  it("plans a road around an obstacle and a carrier follows its waypoints", () => {
    const grid = flatGrid();
    for (let z = 1; z <= 8; z++) grid.setBlock(8, 1, z, BlockType.CliffRock);
    const buildings = new BuildingManager(grid);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 1, 3) as Warehouse;
    const sawmill = buildings.place(BuildingType.Sawmill, 14, 1, 3) as Sawmill;
    expect(warehouse).not.toBeNull();
    expect(sawmill).not.toBeNull();
    expect(sawmill.receiveGoods(ResourceType.Logs, 1)).toBe(true);

    const roads = new RoadGraph();
    roads.attachBuilding(warehouse.id, warehouse.getDoorPoint(), warehouse.getLanternPoint());
    roads.attachBuilding(sawmill.id, sawmill.getDoorPoint(), sawmill.getLanternPoint());
    const plan = new RoadPlanner().plan(
      grid, roads, warehouse.getLanternPoint(), sawmill.getLanternPoint()
    );
    expect(plan.isValid).toBe(true);
    expect(Math.max(...plan.waypoints.map((p) => p.z))).toBeGreaterThan(85);
    applyRoadPlan(roads, plan);

    const accessA = roads.getAccess(warehouse.id)!;
    const accessB = roads.getAccess(sawmill.id)!;
    const route = roads.findRoute(accessA.doorNodeId, accessB.doorNodeId);
    expect(route).not.toBeNull();
    const routePoints = route!.points;

    const logistics = new LogisticsManager(buildings, roads);
    let delivered = false;
    let maxCarrierZ = 0;
    let everyStepOnRoad = true;
    for (let tick = 0; tick < 600 && !delivered; tick++) {
      buildings.step();
      const events = logistics.step(100);
      if (events.some((e) => e.building === warehouse.id && e.resource === ResourceType.Planks)) delivered = true;
      const carrier = logistics.carriers[0];
      if (carrier !== undefined && carrier.isMoving) {
        const x = carrier.positionX * 10;
        const z = carrier.positionZ * 10;
        maxCarrierZ = Math.max(maxCarrierZ, z);
        if (distanceToRoute(routePoints, x, z) > 1.2) everyStepOnRoad = false;
      }
    }
    expect(everyStepOnRoad && maxCarrierZ > 85).toBe(true);
    expect(delivered).toBe(true);
  });
});
