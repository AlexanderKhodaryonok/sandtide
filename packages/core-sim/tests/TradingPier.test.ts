import { describe, expect, it } from "vitest";
import {
  BlockType, BuildRejectReason, Building, BuildingManager, BuildingType, LogisticsManager,
  ResourceType, RoadGraph, RoadPlanner, TradeOffer, TradeOfferRejectReason, TradingPier, VoxelGrid,
  Warehouse, applyRoadPlan, getTradeOfferDef
} from "../src";

function attach(roads: RoadGraph, building: Building): void {
  roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
}

function connect(roads: RoadGraph, grid: VoxelGrid, from: Building, to: Building): void {
  const a = roads.getAccess(from.id)!;
  const b = roads.getAccess(to.id)!;
  const plan = new RoadPlanner().plan(grid, roads, a.lantern, b.lantern);
  if (!plan.isValid) throw new Error("road plan failed");
  applyRoadPlan(roads, plan);
}

describe("trading pier", () => {
  it("trades the active offer, returns unspent input on switch and locks offers during a cycle", () => {
    const pier = new TradingPier(1, 0, 1, 0);
    if (!pier.receiveGoods(ResourceType.Doubloons, 2)) throw new Error("pier setup failed");
    const switchReason = pier.setOffer(TradeOffer.SellRum);
    expect({
      switchReason,
      unspent: pier.getGoodsCount(ResourceType.Doubloons),
      roomForRum: pier.getReceiveRoomFor(ResourceType.Rum)
    }).toEqual({
      switchReason: TradeOfferRejectReason.None,
      unspent: 2,
      roomForRum: 12
    });

    const trading = new TradingPier(2, 0, 1, 0);
    if (!trading.receiveGoods(ResourceType.Doubloons, 2)) {
      throw new Error("pier setup failed");
    }
    const cycleTicks = getTradeOfferDef(TradeOffer.BuyCoal).cycleTicks;
    for (let i = 0; i < cycleTicks - 1; i++) trading.step();
    const beforeLast = {
      working: trading.isWorking,
      coal: trading.getGoodsCount(ResourceType.Coal),
      switchReason: trading.setOffer(TradeOffer.SellRum)
    };
    trading.step();
    expect({
      beforeLast,
      completed: {
        working: trading.isWorking,
        coal: trading.getGoodsCount(ResourceType.Coal)
      }
    }).toEqual({
      beforeLast: { working: true, coal: 0, switchReason: TradeOfferRejectReason.OfferBusy },
      completed: { working: false, coal: 3 }
    });
    expect({
      switchReason: trading.setOffer(TradeOffer.SellRum),
      acceptsRum: trading.receiveGoods(ResourceType.Rum, 2)
    }).toEqual({
      switchReason: TradeOfferRejectReason.None,
      acceptsRum: true
    });
  });

  it("stands over sea, reaches the beach by boardwalk and trades through the road network", () => {
    const grid = new VoxelGrid();
    for (let z = 0; z < 20; z++) {
      for (let x = 0; x < 24; x++) grid.setBlock(x, 0, z, BlockType.DrySand);
    }
    // A small sea bay: the pier footprint stands in water, one water cell separates it from shore.
    for (let z = 8; z <= 12; z++) {
      for (let x = 4; x <= 9; x++) {
        grid.setBlock(x, 0, z, BlockType.Air);
        grid.seaMask[grid.getFlatIndex(x, z)] = 1;
        grid.waterLevel[grid.getIndex(x, 0, z)] = 4;
      }
    }
    const buildings = new BuildingManager(grid);
    expect(buildings.canPlace(BuildingType.TradingPier, 2, 1, 3))
      .toBe(BuildRejectReason.NotInWater);
    const warehouse = buildings.place(BuildingType.Warehouse, 1, 1, 9) as Warehouse;
    if (!warehouse.receiveGoods(ResourceType.Granite, 4)) throw new Error("warehouse setup failed");
    const pier = buildings.place(BuildingType.TradingPier, 5, 1, 9) as TradingPier;
    expect(pier.boardwalk?.length).toBe(2);
    const doubloonsBefore = warehouse.getGoodsCount(ResourceType.Doubloons);

    const roads = new RoadGraph();
    attach(roads, warehouse);
    attach(roads, pier);
    connect(roads, grid, warehouse, pier);
    const logistics = new LogisticsManager(buildings, roads);
    for (let tick = 0; tick < 2400 && buildings.getStock(ResourceType.Coal) < 3; tick++) {
      buildings.step();
      logistics.step(100);
    }
    expect({
      hasCoal: buildings.getStock(ResourceType.Coal) >= 3,
      paidDoubloons: warehouse.getGoodsCount(ResourceType.Doubloons) <= doubloonsBefore - 2
    }).toEqual({ hasCoal: true, paidDoubloons: true });
  });
});
