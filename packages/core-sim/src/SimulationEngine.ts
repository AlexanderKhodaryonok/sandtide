import gridConfig from "../../shared-data/grid.json";
import unitsConfig from "../../shared-data/units.json";
import { BuildingRotation, BuildingType } from "./economy/buildings/BuildingDef";
import { BuildingManager } from "./economy/buildings/BuildingManager";
import { TownHall } from "./economy/buildings/TownHall";
import { TradingPier } from "./economy/buildings/TradingPier";
import { TradeOffer } from "./economy/TradingPierConfig";
import { TradeOfferEvent, TradeOfferRejectReason } from "./economy/TradingPierEvents";
import { DeliveryEvent } from "./economy/logistics/DeliveryEvent";
import { CarrierHireEvent } from "./economy/logistics/CarrierHire";
import { LogisticsManager } from "./economy/logistics/LogisticsManager";
import { SquadEvent, SquadMoveRejectReason } from "./combat/SquadEvents";
import { SquadManager } from "./combat/SquadManager";
import { isSquadFacing, SquadFacing, SquadType } from "./combat/SquadTypes";
import { ArtillerySystem } from "./combat/ArtillerySystem";
import { CombatEvent } from "./combat/CombatEvents";
import { EnemyAI } from "./combat/EnemyAI";
import { EnemyManager } from "./combat/EnemyManager";
import { COMBAT_CONFIG } from "./combat/CombatConfig";
import { SquadCombat } from "./combat/SquadCombat";
import { SeededRandom } from "./math/SeededRandom";
import { TerrainGenerator } from "./terrain/TerrainGenerator";
import { TestUnit } from "./units/TestUnit";
import { MoveStatus, Walker } from "./units/Walker";
import { HeightmapPathfinder } from "./world/HeightmapPathfinder";
import { HeightmapRoadGraph } from "./world/HeightmapRoadGraph";
import { HeightmapRoadPlanner } from "./world/HeightmapRoadPlanner";
import { NaturalObjectManager } from "./world/NaturalObjectManager";
import { PlaceRejectReason } from "./world/PlacementTypes";
import { WorldState } from "./world/WorldState";
import {
  BuildingEvent, NaturalObjectEvent, RoadEvent
} from "./world/WorldEvents";

export type SimCommand =
  | { type: "BUILD_ROAD"; fromX: number; fromZ: number; toX: number; toZ: number }
  | { type: "REMOVE_ROAD"; roadId: number }
  | { type: "BUILD"; building: BuildingType; x: number; z: number; rotation?: BuildingRotation }
  | { type: "MOVE_TEST_UNIT"; x: number; z: number }
  | { type: "RECRUIT_SQUAD"; squadType: SquadType }
  | { type: "HIRE_CARRIER"; buildingId: number }
  | { type: "SET_TRADE_OFFER"; buildingId: number; offer: TradeOffer }
  | { type: "MOVE_SQUAD"; squadId: number; x: number; z: number; facing?: SquadFacing };

export interface BuildRejectedEvent {
  readonly type: "BUILD_REJECTED";
  readonly building: BuildingType;
  readonly x: number;
  readonly z: number;
  readonly rotation: BuildingRotation;
  readonly reason: PlaceRejectReason;
}

export type SimEvent =
  | { type: "TEST_UNIT_MOVE_STARTED"; x: number; z: number }
  | { type: "TEST_UNIT_ARRIVED"; x: number; z: number }
  | { type: "TEST_UNIT_PATH_FAILED"; x: number; z: number }
  | BuildRejectedEvent
  | DeliveryEvent
  | CarrierHireEvent
  | TradeOfferEvent
  | SquadEvent
  | CombatEvent
  | BuildingEvent
  | NaturalObjectEvent
  | RoadEvent;

export class SimulationEngine {
  public readonly world: WorldState;
  public readonly objects: NaturalObjectManager;
  public readonly rng: SeededRandom;
  public readonly buildings: BuildingManager;
  public readonly roads: HeightmapRoadGraph;
  public readonly logistics: LogisticsManager;
  public readonly squadManager: SquadManager;
  public readonly testUnit: TestUnit;
  public readonly enemyManager: EnemyManager;
  public readonly squadCombat: SquadCombat;
  public readonly enemyAI: EnemyAI;
  public readonly artillery: ArtillerySystem;

  private readonly pathfinder: HeightmapPathfinder;
  private readonly roadPlanner: HeightmapRoadPlanner;
  private lastRoadWorldVersion = -1;
  private events: SimEvent[] = [];
  private tickCount = 0;
  private accumulatorMs = 0;
  private combatTickCount = 0;
  private combatAccumulatorMs = 0;

  constructor(seed = 1337, devStock = false) {
    this.rng = new SeededRandom(seed);
    const generated = TerrainGenerator.generate(seed);
    this.world = new WorldState(generated.heightmap);
    this.objects = new NaturalObjectManager(this.world);
    this.objects.addFromSpecs(generated.objects);
    this.pathfinder = new HeightmapPathfinder(this.world, this.objects);
    this.roads = new HeightmapRoadGraph(this.world, this.objects);
    this.roadPlanner = new HeightmapRoadPlanner(this.world, this.objects);
    this.buildings = new BuildingManager(
      this.world, this.objects, this.rng, this.roads, devStock
    );
    this.logistics = new LogisticsManager(this.buildings, this.roads);
    this.squadManager = new SquadManager(
      this.world, this.objects, this.pathfinder, this.buildings
    );
    this.testUnit = new TestUnit(
      this.world, this.objects, this.pathfinder, unitsConfig.testUnitSpawn
    );
    this.enemyManager = new EnemyManager(
      this.world, this.objects, this.pathfinder, (x, z) => this.isUnitInCell(x, z)
    );
    this.squadCombat = new SquadCombat(
      this.world, this.objects, this.squadManager, this.enemyManager, this.buildings
    );
    this.enemyAI = new EnemyAI(
      this.world, this.objects, this.pathfinder, this.enemyManager,
      this.buildings, COMBAT_CONFIG, this.squadCombat
    );
    this.artillery = new ArtillerySystem(
      this.buildings, this.enemyManager, COMBAT_CONFIG
    );
    this.discardInitialChanges();
  }

  public get townHall(): TownHall | null {
    return this.buildings.townHall;
  }

  /** Plans a road without mutating the graph; used for the drag preview. */
  public planRoad(fromX: number, fromZ: number, toX: number, toZ: number): Int32Array | null {
    return this.roadPlanner.planCells(fromX, fromZ, toX, toZ);
  }

  public executeCommand(cmd: SimCommand): void {
    if (cmd.type === "BUILD_ROAD") {
      const path = this.roadPlanner.planCells(cmd.fromX, cmd.fromZ, cmd.toX, cmd.toZ);
      if (path !== null) this.roads.addRoad(Array.from(path));
    } else if (cmd.type === "REMOVE_ROAD") {
      this.roads.removeRoad(cmd.roadId);
    } else if (cmd.type === "BUILD") {
      this.build(cmd.building, cmd.x, cmd.z, cmd.rotation ?? BuildingRotation.None);
    } else if (cmd.type === "MOVE_TEST_UNIT") {
      this.moveTestUnit(cmd.x, cmd.z);
    } else if (cmd.type === "RECRUIT_SQUAD") {
      this.recruitSquad(cmd.squadType);
    } else if (cmd.type === "HIRE_CARRIER") {
      this.hireCarrier(cmd.buildingId);
    } else if (cmd.type === "SET_TRADE_OFFER") {
      this.setTradeOffer(cmd.buildingId, cmd.offer);
    } else if (cmd.type === "MOVE_SQUAD") {
      this.moveSquad(cmd.squadId, cmd.x, cmd.z, cmd.facing);
    }
    this.syncRoads();
    this.flushDomainEvents();
  }

  /** Re-checks road corridors only after the world masks or objects changed. */
  private syncRoads(): void {
    if (this.world.version === this.lastRoadWorldVersion) return;
    this.lastRoadWorldVersion = this.world.version;
    this.roads.revalidate();
  }

  public canBuild(
    type: BuildingType, x: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ): PlaceRejectReason {
    return this.buildings.canPlace(
      type, x, z, (cx, cz) => this.isUnitInCell(cx, cz), rotation
    );
  }

  /** Events raised since the last call, oldest first. */
  public drainEvents(): SimEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  public get tick(): number {
    return this.tickCount;
  }

  public get tickProgress(): number {
    return this.accumulatorMs / gridConfig.economyTickMs;
  }

  public get combatTick(): number {
    return this.combatTickCount;
  }

  public get combatTickProgress(): number {
    return this.combatAccumulatorMs / gridConfig.combatTickMs;
  }

  public update(deltaMs: number): void {
    this.accumulatorMs += deltaMs;
    this.combatAccumulatorMs += deltaMs;

    const combatMs = gridConfig.combatTickMs;
    while (this.combatAccumulatorMs >= combatMs) {
      this.combatAccumulatorMs -= combatMs;
      this.stepCombat();
    }

    const stepMs = gridConfig.economyTickMs;
    while (this.accumulatorMs >= stepMs) {
      this.accumulatorMs -= stepMs;
      this.stepWorld();
    }
  }

  /** Advances exactly one economy tick (100 ms), including its two 50 ms combat ticks. */
  public step(): void {
    this.stepCombat();
    this.stepCombat();
    this.stepWorld();
  }

  private stepWorld(): void {
    this.tickCount++;
    this.stepEconomy();
    this.stepTestUnit();
    this.syncRoads();
    this.flushDomainEvents();
  }

  private stepCombat(): void {
    this.combatTickCount++;
    const tickMs = gridConfig.combatTickMs;
    this.pushCombatEvents(this.enemyAI.step(tickMs, this.combatTickCount));
    const squadEvents = this.squadManager.step(
      tickMs, (squad) => this.squadCombat.playerIsEngaged(squad)
    );
    for (let i = 0; i < squadEvents.length; i++) this.events.push(squadEvents[i]);
    this.pushCombatEvents(this.squadCombat.step(tickMs));
    this.pushCombatEvents(this.artillery.stepCombat());
    this.pushCombatEvents(this.enemyManager.drainEvents());
    this.syncRoads();
    this.flushDomainEvents();
  }

  private pushCombatEvents(events: readonly CombatEvent[]): void {
    for (let i = 0; i < events.length; i++) this.events.push(events[i]);
  }

  private flushDomainEvents(): void {
    const buildingEvents = this.buildings.drainEvents();
    for (let i = 0; i < buildingEvents.length; i++) {
      const event = buildingEvents[i];
      if (event.type === "BUILDING_DESTROYED" || event.type === "BUILDING_REMOVED") {
        this.logistics.onBuildingRemoved(event.buildingId);
      }
      this.events.push(event);
    }
    const objectEvents = this.objects.drainEvents();
    for (let i = 0; i < objectEvents.length; i++) this.events.push(objectEvents[i]);
    const roadEvents = this.roads.drainEvents();
    for (let i = 0; i < roadEvents.length; i++) this.events.push(roadEvents[i]);
    const enemyEvents = this.enemyManager.drainEvents();
    for (let i = 0; i < enemyEvents.length; i++) this.events.push(enemyEvents[i]);
  }

  private discardInitialChanges(): void {
    this.buildings.clearEvents();
    this.objects.clearEvents();
    this.roads.clearEvents();
    this.enemyManager.drainEvents();
  }

  /** Whether a unit stands in the cell or is stepping into it. */
  private isUnitInCell(x: number, z: number): boolean {
    if (this.walkerInCell(this.testUnit, x, z)) return true;
    for (let i = 0; i < this.logistics.carriers.length; i++) {
      const carrier = this.logistics.carriers[i];
      if (!carrier.isInside && carrier.cellX === x && carrier.cellZ === z) return true;
    }
    const squads = this.squadManager.getAll();
    for (let i = 0; i < squads.length; i++) {
      if (this.walkerInCell(squads[i], x, z)) return true;
    }
    const enemies = this.enemyManager.getAll();
    for (let i = 0; i < enemies.length; i++) {
      if (this.walkerInCell(enemies[i], x, z)) return true;
    }
    return false;
  }

  private walkerInCell(walker: Walker, x: number, z: number): boolean {
    return (
      (walker.x === x && walker.z === z) ||
      (walker.nextX === x && walker.nextZ === z)
    );
  }

  /** Removes a building from the island, its road access and its carriers. */
  public removeBuilding(buildingId: number): boolean {
    if (this.buildings.tryGet(buildingId) === null) return false;
    this.buildings.remove(buildingId);
    this.syncRoads();
    this.flushDomainEvents();
    return true;
  }

  private build(
    type: BuildingType, x: number, z: number, rotation: BuildingRotation
  ): void {
    const reason = this.canBuild(type, x, z, rotation);
    if (reason !== PlaceRejectReason.None) {
      this.events.push({ type: "BUILD_REJECTED", building: type, x, z, rotation, reason });
      return;
    }
    const building = this.buildings.place(type, x, z, rotation);
    if (building === null) {
      this.events.push({
        type: "BUILD_REJECTED", building: type, x, z, rotation,
        reason: PlaceRejectReason.NotBuildable
      });
      return;
    }
    this.logistics.ensureCarriers();
    this.syncRoads();
    this.flushDomainEvents();
  }

  private stepEconomy(): void {
    this.buildings.step();
    const deliveries = this.logistics.step(gridConfig.economyTickMs);
    for (let i = 0; i < deliveries.length; i++) this.events.push(deliveries[i]);
  }

  private moveTestUnit(x: number, z: number): void {
    const status = this.testUnit.moveTo(x, z);
    if (status === MoveStatus.Rejected) {
      this.events.push({ type: "TEST_UNIT_PATH_FAILED", x, z });
    } else if (status === MoveStatus.Arrived) {
      this.events.push({ type: "TEST_UNIT_ARRIVED", x, z });
    } else {
      this.events.push({ type: "TEST_UNIT_MOVE_STARTED", x, z });
    }
  }

  private stepTestUnit(): void {
    const unit = this.testUnit;
    const status = unit.step(gridConfig.economyTickMs);
    if (status === MoveStatus.Arrived) {
      this.events.push({ type: "TEST_UNIT_ARRIVED", x: unit.x, z: unit.z });
    } else if (status === MoveStatus.Blocked) {
      this.events.push({ type: "TEST_UNIT_PATH_FAILED", x: unit.goalX, z: unit.goalZ });
    }
  }

  private recruitSquad(squadType: SquadType): void {
    const result = this.squadManager.recruit(squadType);
    const squad = result.squad;
    if (squad === null) {
      this.events.push({ type: "SQUAD_RECRUIT_REJECTED", squadType, reason: result.reason });
      return;
    }
    this.events.push({
      type: "SQUAD_RECRUITED",
      squadId: squad.id,
      squadType: squad.type,
      x: squad.x,
      z: squad.z,
      facing: squad.facing
    });
  }

  private hireCarrier(buildingId: number): void {
    const result = this.logistics.hireExtraCarrier(buildingId);
    if (result.carrier === null) {
      this.events.push({
        type: "CARRIER_HIRE_REJECTED", building: buildingId, reason: result.reason
      });
      return;
    }
    this.events.push({
      type: "CARRIER_HIRED", building: buildingId, carrier: result.carrier.id
    });
  }

  private setTradeOffer(buildingId: number, offer: TradeOffer): void {
    const building = this.buildings.tryGet(buildingId);
    if (building === null) {
      this.events.push({
        type: "TRADE_OFFER_REJECTED", building: buildingId, offer,
        reason: TradeOfferRejectReason.UnknownBuilding
      });
      return;
    }
    if (!(building instanceof TradingPier)) {
      this.events.push({
        type: "TRADE_OFFER_REJECTED", building: buildingId, offer,
        reason: TradeOfferRejectReason.NotTradingPier
      });
      return;
    }
    const reason = building.setOffer(offer);
    if (reason === TradeOfferRejectReason.None) {
      this.events.push({ type: "TRADE_OFFER_SET", building: buildingId, offer });
    } else {
      this.events.push({ type: "TRADE_OFFER_REJECTED", building: buildingId, offer, reason });
    }
  }

  private moveSquad(squadId: number, x: number, z: number, facing?: SquadFacing): void {
    const fail = (reason: SquadMoveRejectReason): void => {
      this.events.push({ type: "SQUAD_PATH_FAILED", squadId, x, z, reason });
    };
    if (facing !== undefined && !isSquadFacing(facing)) {
      fail(SquadMoveRejectReason.InvalidFacing);
      return;
    }
    const status = this.squadManager.orderMove(squadId, x, z, facing);
    if (status === null) {
      fail(SquadMoveRejectReason.UnknownSquad);
      return;
    }
    if (status === MoveStatus.Rejected) {
      fail(SquadMoveRejectReason.NoPath);
      return;
    }
    if (status === MoveStatus.Arrived) {
      const squad = this.squadManager.get(squadId);
      if (squad === null) return;
      this.events.push({ type: "SQUAD_ARRIVED", squadId, x: squad.x, z: squad.z });
    } else if (status === MoveStatus.Started) {
      this.events.push({ type: "SQUAD_MOVE_STARTED", squadId, x, z });
    } else {
      fail(SquadMoveRejectReason.NoPath);
    }
  }
}
