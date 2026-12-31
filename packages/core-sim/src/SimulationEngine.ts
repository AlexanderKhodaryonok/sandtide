import gridConfig from "../../shared-data/grid.json";
import unitsConfig from "../../shared-data/units.json";
import { BuildRejectReason, BuildingRotation, BuildingType } from "./economy/buildings/BuildingDef";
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
import { DoubloonTrapSystem } from "./combat/DoubloonTrapSystem";
import { EnemyAI } from "./combat/EnemyAI";
import { EnemyManager } from "./combat/EnemyManager";
import { SIEGE_CONFIG } from "./combat/SiegeConfig";
import { SiegeDirector } from "./combat/SiegeDirector";
import { SquadCombat } from "./combat/SquadCombat";
import { TrapEvent } from "./combat/TrapEvents";
import { ResourceType } from "./economy/resources/Resources";
import { BlockDamageCause, BlockEditor, GridBlockEvent } from "./grid/BlockEditor";
import { BlockType } from "./grid/BlockType";
import { IslandGenerator } from "./grid/IslandGenerator";
import { Pathfinder } from "./grid/Pathfinder";
import { RoadGraph } from "./grid/RoadGraph";
import { applyRoadPlan, revalidateRoads } from "./grid/RoadGraphOps";
import { RoadPlanner } from "./grid/RoadPlanner";
import { RoadPlan, RoadPoint } from "./grid/RoadTypes";
import { VoxelGrid } from "./grid/VoxelGrid";
import { SeededRandom } from "./math/SeededRandom";
import { TestUnit } from "./units/TestUnit";
import { MoveStatus, Walker } from "./units/Walker";
import { WaterSystem } from "./water/WaterSystem";
import { WaveSystem } from "./water/WaveSystem";

export type SimCommand =
  | { type: "PLACE_BLOCK"; x: number; y: number; z: number; block: BlockType }
  | { type: "BUILD_ROAD"; fromX: number; fromZ: number; toX: number; toZ: number }
  | { type: "REMOVE_ROAD"; edgeId: number }
  | { type: "BUILD"; building: BuildingType; x: number; y: number; z: number; rotation?: BuildingRotation }
  | { type: "TOGGLE_SLUICES" }
  | { type: "START_ASSAULT" }
  | { type: "MOVE_TEST_UNIT"; x: number; y: number; z: number }
  | { type: "RECRUIT_SQUAD"; squadType: SquadType }
  | { type: "HIRE_CARRIER"; buildingId: number }
  | { type: "SET_TRADE_OFFER"; buildingId: number; offer: TradeOffer }
  | { type: "MOVE_SQUAD"; squadId: number; x: number; y: number; z: number; facing?: SquadFacing }
  | {
    type: "LINK_DOUBLOON";
    x: number; y: number; z: number;
    sluiceX: number; sluiceY: number; sluiceZ: number;
  };

export type SimEvent =
  | { type: "TEST_UNIT_MOVE_STARTED"; x: number; y: number; z: number }
  | { type: "TEST_UNIT_ARRIVED"; x: number; y: number; z: number }
  | { type: "TEST_UNIT_PATH_FAILED"; x: number; y: number; z: number }
  | {
    type: "BUILDING_PLACED"; building: BuildingType; x: number; y: number; z: number;
    rotation: BuildingRotation;
  }
  | {
    type: "BUILD_REJECTED"; building: BuildingType; x: number; y: number; z: number;
    rotation: BuildingRotation; reason: BuildRejectReason;
  }
  | DeliveryEvent
  | CarrierHireEvent
  | TradeOfferEvent
  | SquadEvent
  | CombatEvent
  | TrapEvent
  | GridBlockEvent;

export class SimulationEngine {
  public readonly grid: VoxelGrid;
  public readonly water: WaterSystem;
  public readonly rng: SeededRandom;
  public readonly buildings: BuildingManager;
  public readonly roads: RoadGraph;
  public readonly logistics: LogisticsManager;
  public readonly squadManager: SquadManager;
  public readonly testUnit: TestUnit;
  public readonly blockEditor: BlockEditor;
  public readonly enemyManager: EnemyManager;
  public readonly doubloons: DoubloonTrapSystem;
  public readonly squadCombat: SquadCombat;
  public readonly enemyAI: EnemyAI;
  public readonly artillery: ArtillerySystem;
  public readonly waves: WaveSystem;
  public readonly siege: SiegeDirector;

  private readonly pathfinder: Pathfinder;
  private readonly roadPlanner: RoadPlanner;
  private lastRoadObstacleVersion = -1;
  private townHallDestructionHandled = false;
  private events: SimEvent[] = [];
  private tickCount = 0;
  private accumulatorMs = 0;
  private waterAccumulatorMs = 0;
  private combatTickCount = 0;
  private combatAccumulatorMs = 0;

  constructor(seed = 1337, devStock = false) {
    this.rng = new SeededRandom(seed);
    this.grid = new VoxelGrid();
    this.water = new WaterSystem(this.grid);
    this.initOrganicIsland();
    this.pathfinder = new Pathfinder(this.grid);
    const siege = SIEGE_CONFIG;
    this.roads = new RoadGraph();
    this.roadPlanner = new RoadPlanner();
    this.buildings = new BuildingManager(
      this.grid, this.rng, this.roads, devStock, this.pathfinder
    );
    this.logistics = new LogisticsManager(this.buildings, this.roads);
    this.squadManager = new SquadManager(this.grid, this.pathfinder, this.buildings);
    this.testUnit = new TestUnit(this.grid, this.pathfinder, unitsConfig.testUnitSpawn);

    this.blockEditor = new BlockEditor(this.grid);
    this.enemyManager = new EnemyManager(
      this.grid, this.pathfinder, siege, (x, y, z) => this.isUnitInCell(x, y, z)
    );
    this.doubloons = new DoubloonTrapSystem(
      this.grid, this.buildings, this.enemyManager, siege.doubloon,
      (x, y, z) => this.isUnitInCell(x, y, z)
    );
    this.squadCombat = new SquadCombat(
      this.grid, this.squadManager, this.enemyManager, this.buildings, siege
    );
    this.enemyAI = new EnemyAI(
      this.grid, this.pathfinder, this.enemyManager, this.squadManager, this.buildings, siege,
      this.blockEditor, this.squadCombat
    );
    this.artillery = new ArtillerySystem(this.buildings, this.grid, this.enemyManager, siege);
    this.waves = new WaveSystem(this.grid, this.blockEditor, this.squadCombat, siege);
    this.siege = new SiegeDirector(this.buildings, this.enemyManager, siege);
  }

  /** The town hall the player has built, or null on the still-empty island. */
  public get townHall(): TownHall | null {
    return this.buildings.townHall;
  }

  private initOrganicIsland(): void {
    IslandGenerator.generate(this.grid, this.rng);
  }

  /** Plans a road without mutating the graph; used for the drag preview. */
  public planRoad(fromX: number, fromZ: number, toX: number, toZ: number): RoadPlan {
    const from: RoadPoint = { x: fromX, z: fromZ };
    const to: RoadPoint = { x: toX, z: toZ };
    return this.roadPlanner.plan(this.grid, this.roads, from, to);
  }

  public executeCommand(cmd: SimCommand): void {
    if (cmd.type === "PLACE_BLOCK") {
      if (cmd.block === BlockType.Doubloon) {
        this.pushEvents(this.doubloons.place(cmd.x, cmd.y, cmd.z));
        this.syncRoads();
        return;
      }
      // Replacing or digging out a plate removes its trigger and refunds half its cost.
      this.doubloons.removeAt(cmd.x, cmd.y, cmd.z);
      const previous = this.grid.isInBounds(cmd.x, cmd.y, cmd.z)
        ? this.grid.blockType[this.grid.getIndex(cmd.x, cmd.y, cmd.z)]
        : BlockType.Air;
      const placed = this.grid.setBlock(cmd.x, cmd.y, cmd.z, cmd.block);
      if (placed && previous === BlockType.SluiceClosed && cmd.block === BlockType.SluiceOpen) {
        this.openSluiceAt(cmd.x, cmd.y, cmd.z);
      }
    } else if (cmd.type === "BUILD_ROAD") {
      const plan = this.roadPlanner.plan(
        this.grid, this.roads, { x: cmd.fromX, z: cmd.fromZ }, { x: cmd.toX, z: cmd.toZ }
      );
      applyRoadPlan(this.roads, plan, this.grid);
    } else if (cmd.type === "REMOVE_ROAD") {
      this.roads.removePublicEdge(cmd.edgeId);
    } else if (cmd.type === "BUILD") {
      this.build(cmd.building, cmd.x, cmd.y, cmd.z, cmd.rotation ?? BuildingRotation.None);
    } else if (cmd.type === "TOGGLE_SLUICES") {
      for (let i = 0; i < this.grid.totalCells; i++) {
        if (this.grid.blockType[i] === BlockType.SluiceClosed) {
          this.grid.blockType[i] = BlockType.SluiceOpen;
          this.openSluiceAt(this.grid.getX(i), this.grid.getY(i), this.grid.getZ(i));
        } else if (this.grid.blockType[i] === BlockType.SluiceOpen) {
          this.grid.blockType[i] = BlockType.SluiceClosed;
        }
      }
      this.grid.touchTerrain();
      this.grid.touchObstacles();
    } else if (cmd.type === "START_ASSAULT") {
      this.pushEvents(this.siege.startAssault());
    } else if (cmd.type === "MOVE_TEST_UNIT") {
      this.moveTestUnit(cmd.x, cmd.y, cmd.z);
    } else if (cmd.type === "RECRUIT_SQUAD") {
      this.recruitSquad(cmd.squadType);
    } else if (cmd.type === "HIRE_CARRIER") {
      this.hireCarrier(cmd.buildingId);
    } else if (cmd.type === "SET_TRADE_OFFER") {
      this.setTradeOffer(cmd.buildingId, cmd.offer);
    } else if (cmd.type === "MOVE_SQUAD") {
      this.moveSquad(cmd.squadId, cmd.x, cmd.y, cmd.z, cmd.facing);
    } else if (cmd.type === "LINK_DOUBLOON") {
      this.pushEvents(
        this.doubloons.link(cmd.x, cmd.y, cmd.z, cmd.sluiceX, cmd.sluiceY, cmd.sluiceZ)
      );
    }
    this.syncRoads();
  }

  /** Re-checks road corridors only after something that can block them changed. */
  private syncRoads(): void {
    if (this.grid.obstacleVersion === this.lastRoadObstacleVersion) return;
    this.lastRoadObstacleVersion = this.grid.obstacleVersion;
    revalidateRoads(this.roads, this.grid);
  }

  private openSluiceAt(x: number, y: number, z: number): void {
    const events = this.waves.onSluiceOpened(x, y, z);
    if (events.length > 0) this.pushEvents(events);
  }

  /** Whether a building of the type can go with its corner on the cell, and if not, why. */
  public canBuild(
    type: BuildingType, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ): BuildRejectReason {
    // Nothing may be built over a unit's feet: it would end up inside the walls.
    return this.buildings.canPlace(
      type, x, y, z, (cx, cy, cz) => this.isUnitInCell(cx, cy, cz), rotation
    );
  }

  /** Events raised since the last call, oldest first. */
  public drainEvents(): SimEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  /** Number of the current tick: counts up by one with every step(). */
  public get tick(): number {
    return this.tickCount;
  }

  /** Share of the current economy tick that has already elapsed, 0..1: for renders that interpolate between ticks. */
  public get tickProgress(): number {
    return this.accumulatorMs / gridConfig.economyTickMs;
  }

  /** Combat tick counter (20 Hz), used by the squad renderer alongside combatTickProgress. */
  public get combatTick(): number {
    return this.combatTickCount;
  }

  /** Share of the current combat tick that has already elapsed, 0..1. */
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
    this.pushEvents(this.siege.stepWorld());
    this.waterAccumulatorMs += gridConfig.economyTickMs;
    while (this.waterAccumulatorMs >= gridConfig.waterTickMs) {
      this.waterAccumulatorMs -= gridConfig.waterTickMs;
      this.water.step();
      this.pushEvents(this.waves.step());
      this.flushBlockEvents();
      this.syncRoads();
    }
    this.stepEconomy();
    this.stepTestUnit();
    this.syncRoads();
    this.notifyTownHallDestroyed();
  }

  private stepCombat(): void {
    this.combatTickCount++;
    const tickMs = gridConfig.combatTickMs;
    if (this.siege.isCombatOngoing) {
      this.pushEvents(this.enemyAI.step(tickMs, this.combatTickCount));
      this.stepDoubloons();
      const squadEvents = this.squadManager.step(
        tickMs, (squad) => this.squadCombat.playerIsEngaged(squad)
      );
      for (let i = 0; i < squadEvents.length; i++) this.events.push(squadEvents[i]);
      this.pushEvents(this.squadCombat.step(tickMs));
      this.flushBlockEvents();
      this.pushEvents(this.artillery.stepCombat(true));
      const siegeEvents = this.siege.afterCombatTick();
      this.pushEvents(siegeEvents);
      this.grantWaveRewards(siegeEvents);
    } else {
      const squadEvents = this.squadManager.step(tickMs);
      for (let i = 0; i < squadEvents.length; i++) this.events.push(squadEvents[i]);
      this.pushEvents(this.artillery.stepCombat(false));
      this.stepDoubloons();
    }
    this.flushBlockEvents();
    this.syncRoads();
    this.notifyTownHallDestroyed();
  }

  /** Ticks the doubloon fuses and cooldowns; a fired plate opens its linked sluice into a wave. */
  private stepDoubloons(): void {
    const trapEvents = this.doubloons.step();
    for (let i = 0; i < trapEvents.length; i++) {
      const event = trapEvents[i];
      this.events.push(event);
      if (event.type !== "DOUBLOON_FIRED" || !event.opened) continue;
      const idx = this.grid.getIndex(event.sluiceX, event.sluiceY, event.sluiceZ);
      this.grid.blockType[idx] = BlockType.SluiceOpen;
      this.grid.touchTerrain();
      this.pushEvents(this.waves.onSluiceOpened(event.sluiceX, event.sluiceY, event.sluiceZ));
    }
  }

  /** Credits the wave-clear reward to the warehouse for every cleared wave. */
  private grantWaveRewards(events: readonly CombatEvent[]): void {
    const reward = SIEGE_CONFIG.waveClearReward;
    const hub = this.buildings.hub;
    if (hub === null) return;
    for (let i = 0; i < events.length; i++) {
      const event = events[i];
      if (event.type !== "WAVE_CLEARED") continue;
      hub.returnGoods(ResourceType.Planks, reward.planks);
      hub.returnGoods(ResourceType.Rum, reward.rum);
      this.events.push({
        type: "WAVE_REWARD_GRANTED",
        waveNumber: event.waveNumber,
        planks: reward.planks,
        rum: reward.rum
      });
    }
  }

  private pushEvents(events: readonly (CombatEvent | TrapEvent | GridBlockEvent)[]): void {
    for (let i = 0; i < events.length; i++) this.events.push(events[i]);
  }

  private flushBlockEvents(): void {
    const blockEvents = this.blockEditor.drainEvents();
    for (let i = 0; i < blockEvents.length; i++) this.events.push(blockEvents[i]);
  }

  /** Whether a unit stands in the cell or is stepping into it. */
  private isUnitInCell(x: number, y: number, z: number): boolean {
    if (this.walkerInCell(this.testUnit, x, y, z)) return true;
    for (let i = 0; i < this.logistics.carriers.length; i++) {
      const carrier = this.logistics.carriers[i];
      if (!carrier.isInside && carrier.cellX === x && carrier.cellZ === z) return true;
    }
    const squads = this.squadManager.getAll();
    for (let i = 0; i < squads.length; i++) {
      if (this.walkerInCell(squads[i], x, y, z)) return true;
    }
    const enemies = this.enemyManager.getAll();
    for (let i = 0; i < enemies.length; i++) {
      if (this.walkerInCell(enemies[i], x, y, z)) return true;
    }
    return false;
  }

  private walkerInCell(walker: Walker, x: number, y: number, z: number): boolean {
    return (
      (walker.x === x && walker.y === y && walker.z === z) ||
      (walker.nextX === x && walker.nextY === y && walker.nextZ === z)
    );
  }

  /** Removes a building from the island, its road access and its carriers; internal API for demolition. */
  public removeBuilding(buildingId: number): boolean {
    const building = this.buildings.tryGet(buildingId);
    if (building === null) return false;
    this.buildings.remove(buildingId);
    this.roads.detachBuilding(buildingId);
    this.logistics.onBuildingRemoved(buildingId);
    this.syncRoads();
    return true;
  }

  private notifyTownHallDestroyed(): void {
    const hall = this.buildings.townHall;
    if (hall === null || hall.isAlive || this.townHallDestructionHandled) return;
    this.townHallDestructionHandled = true;
    this.logistics.onBuildingRemoved(hall.id);
  }

  private build(
    type: BuildingType, x: number, y: number, z: number, rotation: BuildingRotation
  ): void {
    const reason = this.canBuild(type, x, y, z, rotation);
    const building = reason === BuildRejectReason.None
      ? this.buildings.place(type, x, y, z, rotation)
      : null;
    if (building !== null) {
      this.roads.attachBuilding(building.id, building.getDoorPoint(), building.getLanternPoint());
      this.syncRoads();
      this.logistics.ensureCarriers();
      this.events.push({ type: "BUILDING_PLACED", building: type, x, y, z, rotation });
    } else {
      this.events.push({ type: "BUILD_REJECTED", building: type, x, y, z, rotation, reason });
    }
  }

  private stepEconomy(): void {
    this.buildings.step();
    const deliveries = this.logistics.step(gridConfig.economyTickMs);
    for (let i = 0; i < deliveries.length; i++) {
      this.events.push(deliveries[i]);
    }
  }

  private moveTestUnit(x: number, y: number, z: number): void {
    const status = this.testUnit.moveTo(x, y, z);
    if (status === MoveStatus.Rejected) {
      this.events.push({ type: "TEST_UNIT_PATH_FAILED", x, y, z });
    } else if (status === MoveStatus.Arrived) {
      this.events.push({ type: "TEST_UNIT_ARRIVED", x, y, z });
    } else {
      this.events.push({ type: "TEST_UNIT_MOVE_STARTED", x, y, z });
    }
  }

  private stepTestUnit(): void {
    const unit = this.testUnit;
    const status = unit.step(gridConfig.economyTickMs);
    if (status === MoveStatus.Arrived) {
      this.events.push({ type: "TEST_UNIT_ARRIVED", x: unit.x, y: unit.y, z: unit.z });
    } else if (status === MoveStatus.Blocked) {
      this.events.push({ type: "TEST_UNIT_PATH_FAILED", x: unit.goalX, y: unit.goalY, z: unit.goalZ });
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
      y: squad.y,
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

  private moveSquad(squadId: number, x: number, y: number, z: number, facing?: SquadFacing): void {
    const fail = (reason: SquadMoveRejectReason): void => {
      this.events.push({ type: "SQUAD_PATH_FAILED", squadId, x, y, z, reason });
    };
    if (facing !== undefined && !isSquadFacing(facing)) {
      fail(SquadMoveRejectReason.InvalidFacing);
      return;
    }

    const status = this.squadManager.orderMove(squadId, x, y, z, facing);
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
      this.events.push({ type: "SQUAD_ARRIVED", squadId, x: squad.x, y: squad.y, z: squad.z });
    } else if (status === MoveStatus.Started) {
      this.events.push({ type: "SQUAD_MOVE_STARTED", squadId, x, y, z });
    } else {
      fail(SquadMoveRejectReason.NoPath);
    }
  }
}
