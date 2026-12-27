import gridConfig from "../../shared-data/grid.json";
import unitsConfig from "../../shared-data/units.json";
import { BuildRejectReason, BuildingType } from "./economy/buildings/BuildingDef";
import { BuildingManager } from "./economy/buildings/BuildingManager";
import { DeliveryEvent } from "./economy/logistics/DeliveryEvent";
import { LogisticsManager } from "./economy/logistics/LogisticsManager";
import { SquadEvent, SquadMoveRejectReason } from "./combat/SquadEvents";
import { SquadManager } from "./combat/SquadManager";
import { isSquadFacing, SquadFacing, SquadType } from "./combat/SquadTypes";
import { BlockType } from "./grid/BlockType";
import { Pathfinder } from "./grid/Pathfinder";
import { VoxelGrid } from "./grid/VoxelGrid";
import { SeededRandom } from "./math/SeededRandom";
import { TestUnit } from "./units/TestUnit";
import { MoveStatus, Walker } from "./units/Walker";
import { WaterSystem } from "./water/WaterSystem";

export type SimCommand =
  | { type: "PLACE_BLOCK"; x: number; y: number; z: number; block: BlockType }
  | { type: "BUILD"; building: BuildingType; x: number; y: number; z: number }
  | { type: "TOGGLE_SLUICES" }
  | { type: "MOVE_TEST_UNIT"; x: number; y: number; z: number }
  | { type: "RECRUIT_SQUAD"; squadType: SquadType }
  | { type: "MOVE_SQUAD"; squadId: number; x: number; y: number; z: number; facing?: SquadFacing };

export type SimEvent =
  | { type: "TEST_UNIT_MOVE_STARTED"; x: number; y: number; z: number }
  | { type: "TEST_UNIT_ARRIVED"; x: number; y: number; z: number }
  | { type: "TEST_UNIT_PATH_FAILED"; x: number; y: number; z: number }
  | { type: "BUILDING_PLACED"; building: BuildingType; x: number; y: number; z: number }
  | { type: "BUILD_REJECTED"; building: BuildingType; x: number; y: number; z: number; reason: BuildRejectReason }
  | DeliveryEvent
  | SquadEvent;

export class SimulationEngine {
  public readonly grid: VoxelGrid;
  public readonly water: WaterSystem;
  public readonly rng: SeededRandom;
  public readonly buildings: BuildingManager;
  public readonly logistics: LogisticsManager;
  public readonly squadManager: SquadManager;
  public readonly testUnit: TestUnit;

  private readonly pathfinder: Pathfinder;
  private events: SimEvent[] = [];
  private tickCount = 0;
  private accumulatorMs = 0;
  private waterAccumulatorMs = 0;
  private combatTickCount = 0;
  private combatAccumulatorMs = 0;

  constructor(seed = 1337) {
    this.rng = new SeededRandom(seed);
    this.grid = new VoxelGrid();
    this.water = new WaterSystem(this.grid);
    this.initOrganicIsland();
    this.pathfinder = new Pathfinder(this.grid);
    this.buildings = new BuildingManager(this.grid);
    this.logistics = new LogisticsManager(this.grid, this.pathfinder, this.buildings);
    this.squadManager = new SquadManager(this.grid, this.pathfinder, this.buildings);
    this.testUnit = new TestUnit(this.grid, this.pathfinder, unitsConfig.testUnitSpawn);
  }

  private initOrganicIsland(): void {
    const cx = this.grid.width * 0.5 - 0.5;
    const cz = this.grid.depth * 0.5 - 0.5;

    for (let z = 0; z < this.grid.depth; z++) {
      for (let x = 0; x < this.grid.width; x++) {
        const dx = (x - cx) / 9.2;
        const dz = (z - cz) / 8.8;
        const angle = Math.atan2(dz, dx);
        const bayIndent = Math.cos(angle * 2.0 + 0.6) * 0.16 + Math.sin(angle * 3.0) * 0.1;
        const dist = Math.sqrt(dx * dx + dz * dz) + bayIndent;

        if (dist <= 1.0) {
          this.grid.seaMask[this.grid.getFlatIndex(x, z)] = 0;
          this.grid.setBlock(x, 0, z, BlockType.WetSand);
        } else {
          this.grid.seaMask[this.grid.getFlatIndex(x, z)] = 1;
          this.grid.waterLevel[this.grid.getIndex(x, 0, z)] = gridConfig.maxWaterLevel;
        }
      }
    }

    for (let z = 8; z <= 14; z++) {
      for (let x = 12; x <= 17; x++) {
        const isWall = z === 8 || z === 14 || x === 12 || x === 17;
        if (isWall) {
          this.grid.setBlock(x, 1, z, BlockType.WetSand);
          this.grid.setBlock(x, 2, z, BlockType.WetSand);
        } else {
          this.grid.waterLevel[this.grid.getIndex(x, 1, z)] = 4;
          this.grid.waterLevel[this.grid.getIndex(x, 2, z)] = 4;
        }
      }
    }

    this.grid.setBlock(12, 1, 11, BlockType.SluiceClosed);
    this.grid.setBlock(12, 2, 11, BlockType.SluiceClosed);

    for (let z = 9; z <= 13; z++) {
      this.grid.setBlock(9, 1, z, BlockType.DrySand);
      this.grid.setBlock(9, 2, z, BlockType.DrySand);
    }
  }

  public executeCommand(cmd: SimCommand): void {
    if (cmd.type === "PLACE_BLOCK") {
      this.grid.setBlock(cmd.x, cmd.y, cmd.z, cmd.block);
    } else if (cmd.type === "BUILD") {
      this.build(cmd.building, cmd.x, cmd.y, cmd.z);
    } else if (cmd.type === "TOGGLE_SLUICES") {
      for (let i = 0; i < this.grid.totalCells; i++) {
        if (this.grid.blockType[i] === BlockType.SluiceClosed) {
          this.grid.blockType[i] = BlockType.SluiceOpen;
        } else if (this.grid.blockType[i] === BlockType.SluiceOpen) {
          this.grid.blockType[i] = BlockType.SluiceClosed;
        }
      }
    } else if (cmd.type === "MOVE_TEST_UNIT") {
      this.moveTestUnit(cmd.x, cmd.y, cmd.z);
    } else if (cmd.type === "RECRUIT_SQUAD") {
      this.recruitSquad(cmd.squadType);
    } else if (cmd.type === "MOVE_SQUAD") {
      this.moveSquad(cmd.squadId, cmd.x, cmd.y, cmd.z, cmd.facing);
    }
  }

  /** Whether a building of the type can go with its corner on the cell, and if not, why. */
  public canBuild(type: BuildingType, x: number, y: number, z: number): BuildRejectReason {
    // Nothing may be built over a unit's feet: it would end up inside the walls.
    return this.buildings.canPlace(type, x, y, z, (cx, cy, cz) => this.isUnitInCell(cx, cy, cz));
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
    this.waterAccumulatorMs += gridConfig.economyTickMs;
    while (this.waterAccumulatorMs >= gridConfig.waterTickMs) {
      this.waterAccumulatorMs -= gridConfig.waterTickMs;
      this.water.step();
    }
    this.stepEconomy();
    this.stepTestUnit();
  }

  private stepCombat(): void {
    this.combatTickCount++;
    const events = this.squadManager.step(gridConfig.combatTickMs);
    for (let i = 0; i < events.length; i++) this.events.push(events[i]);
  }

  /** Whether a unit stands in the cell or is stepping into it. */
  private isUnitInCell(x: number, y: number, z: number): boolean {
    if (this.walkerInCell(this.testUnit, x, y, z)) return true;
    for (let i = 0; i < this.logistics.carriers.length; i++) {
      if (this.walkerInCell(this.logistics.carriers[i], x, y, z)) return true;
    }
    const squads = this.squadManager.getAll();
    for (let i = 0; i < squads.length; i++) {
      if (this.walkerInCell(squads[i], x, y, z)) return true;
    }
    return false;
  }

  private walkerInCell(walker: Walker, x: number, y: number, z: number): boolean {
    return (
      (walker.x === x && walker.y === y && walker.z === z) ||
      (walker.nextX === x && walker.nextY === y && walker.nextZ === z)
    );
  }

  private build(type: BuildingType, x: number, y: number, z: number): void {
    const reason = this.canBuild(type, x, y, z);
    const building = reason === BuildRejectReason.None ? this.buildings.place(type, x, y, z) : null;
    if (building !== null) {
      this.events.push({ type: "BUILDING_PLACED", building: type, x, y, z });
    } else {
      this.events.push({ type: "BUILD_REJECTED", building: type, x, y, z, reason });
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
