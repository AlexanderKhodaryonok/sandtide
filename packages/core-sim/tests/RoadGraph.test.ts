import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, HeightmapRoadGraph, LogisticsManager, ResourceType,
  Sawmill, SurfaceType, Warehouse
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeWorld } from "./worldSetup";

describe("heightmap road logistics", () => {
  it("plans a road around a cliff and a carrier follows its cells", () => {
    const fixture = makeWorld(20, 12, SurfaceType.WetSand, 2);
    for (let z = 1; z <= 8; z++) {
      fixture.world.grid.elevation[fixture.world.flatIndex(8, z)] = 4;
    }
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    const warehouse = buildings.place(BuildingType.Warehouse, 2, 3) as Warehouse;
    const sawmill = buildings.place(BuildingType.Sawmill, 14, 3) as Sawmill;
    ensure(warehouse !== null && sawmill !== null, "warehouse and sawmill");
    ensure(sawmill.receiveGoods(ResourceType.Logs, 1), "sawmill logs");

    const path = connectRoad(fixture, roads, warehouse, sawmill);
    expect(Math.max(...Array.from(path).map((flat) => fixture.world.zOf(flat)))).toBeGreaterThan(8);

    const accessA = roads.getAccess(warehouse.id)!;
    const accessB = roads.getAccess(sawmill.id)!;
    const route = roads.findRoute(accessA.doorFlat, accessB.doorFlat);
    expect(route).not.toBeNull();

    const logistics = new LogisticsManager(buildings, roads);
    let delivered = false;
    let maxCarrierZ = 0;
    let everyStepOnRoad = true;
    for (let tick = 0; tick < 600 && !delivered; tick++) {
      buildings.step();
      const events = logistics.step(100);
      if (events.some((e) => e.building === warehouse.id && e.resource === ResourceType.Planks)) {
        delivered = true;
      }
      const carrier = logistics.carriers[0];
      if (carrier !== undefined && carrier.isMoving) {
        maxCarrierZ = Math.max(maxCarrierZ, carrier.cellZ);
        if (!roads.isCellRoutable(carrier.cellFlat)) everyStepOnRoad = false;
      }
    }
    expect(everyStepOnRoad && maxCarrierZ > 8).toBe(true);
    expect(delivered).toBe(true);
  });
});
