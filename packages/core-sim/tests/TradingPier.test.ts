import { describe, expect, it } from "vitest";
import {
  BuildingManager, BuildingType, HeightmapRoadGraph, LogisticsManager, PlaceRejectReason,
  ResourceType, SurfaceType, TradeOffer, TradeOfferRejectReason, TradingPier, Warehouse,
  getTradeOfferDef
} from "../src";
import { ensure } from "./testSetup";
import { connectRoad, makeWorld, setSea } from "./worldSetup";

describe("trading pier", () => {
  it("trades the active offer, returns unspent input on switch and locks offers during a cycle", () => {
    const pier = new TradingPier(1, 0, 0, 1);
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

    const trading = new TradingPier(2, 0, 0, 1);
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
    const fixture = makeWorld(24, 20, SurfaceType.DrySand, 1);
    // A small sea bay: the pier footprint stands in water, one water cell separates it from shore.
    for (let z = 8; z <= 12; z++) {
      for (let x = 4; x <= 9; x++) setSea(fixture.world, x, z);
    }
    const roads = new HeightmapRoadGraph(fixture.world, fixture.objects);
    const buildings = new BuildingManager(fixture.world, fixture.objects, undefined, roads);
    expect(buildings.canPlace(BuildingType.TradingPier, 2, 3))
      .toBe(PlaceRejectReason.NotInWater);
    const warehouse = buildings.place(BuildingType.Warehouse, 1, 9) as Warehouse;
    ensure(warehouse !== null, "warehouse");
    if (!warehouse.receiveGoods(ResourceType.Granite, 4)) throw new Error("warehouse setup failed");
    const pier = buildings.place(BuildingType.TradingPier, 5, 9) as TradingPier;
    ensure(pier !== null, "trading pier");
    expect(pier.boardwalk?.length).toBe(2);
    const doubloonsBefore = warehouse.getGoodsCount(ResourceType.Doubloons);

    connectRoad(fixture, roads, warehouse, pier);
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
