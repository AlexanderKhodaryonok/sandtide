import gridConfig from "../../../../shared-data/grid.json";
import { ResourceType } from "../resources/Resources";
import { getAccessCells } from "./BuildingAccess";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { FarmCropDef } from "./FarmCrop";
import {
  FarmField, clearFarmFields, findFarmFieldSites, findFreeFieldCell,
  findMatureCrop, isFieldCellPlantable, isMatureCrop, reserveFarmFields
} from "./FarmField";
import { FarmHome } from "./FarmHome";
import { FarmWorker, FarmWorkerState } from "./FarmWorker";
import { Workshop } from "./Workshop";

/**
 * Living field farm: a worker lives in the farm building, tends several circular
 * crop fields around it and carries each harvest to the entrance crate.
 */
export class FieldFarm extends Workshop {
  public readonly fields: readonly FarmField[];
  public readonly home: FarmHome;
  protected readonly workerValue: FarmWorker;
  private targetIndex = -1;
  private timerTicks = 0;

  constructor(
    id: number, type: BuildingType, x: number, y: number, z: number,
    protected readonly world: BuildingWorld,
    rotation: BuildingRotation,
    protected readonly crop: FarmCropDef
  ) {
    super(id, type, x, y, z, rotation);
    const sites = findFarmFieldSites(
      this.world.grid, this.def, x, y, z, rotation,
      this.world.roads, this.world.buildings.getAll()
    );
    this.fields = sites ?? [];
    const door = getAccessCells(this.def, x, z, rotation)[0];
    this.home = new FarmHome(this.world, door.x, y, door.z);
    this.workerValue = new FarmWorker(
      this.world.grid, this.def.workerWalkSpeedCellsPerSec, gridConfig.economyTickMs,
      this.home.x, this.home.y, this.home.z
    );
    this.workerValue.state = FarmWorkerState.Inside;
  }

  public get worker(): FarmWorker { return this.workerValue; }

  public override get isWorking(): boolean {
    return this.workerValue.state !== FarmWorkerState.Idle &&
      this.workerValue.state !== FarmWorkerState.Inside;
  }

  public override onPlaced(): void {
    reserveFarmFields(this.world.grid, this.fields);
  }

  public override onRemoved(): void {
    clearFarmFields(this.world.grid, this.fields);
  }

  public override step(): void {
    this.workerValue.beginTick();
    switch (this.workerValue.state) {
      case FarmWorkerState.Idle:
      case FarmWorkerState.Inside:
        this.chooseTask();
        break;
      case FarmWorkerState.MovingToHarvest:
        this.workerValue.advance();
        if (!this.workerValue.hasArrivedPath) break;
        if (isMatureCrop(this.world.grid, this.targetIndex, this.crop)) {
          this.workerValue.state = FarmWorkerState.Harvesting;
          this.timerTicks = this.def.harvestTicks;
        } else {
          this.abortToIdle();
        }
        break;
      case FarmWorkerState.Harvesting:
        if (!isMatureCrop(this.world.grid, this.targetIndex, this.crop)) {
          this.abortToIdle();
        } else if (--this.timerTicks <= 0) {
          this.finishHarvest();
        }
        break;
      case FarmWorkerState.MovingToPlant:
        this.workerValue.advance();
        if (!this.workerValue.hasArrivedPath) break;
        if (this.isPlantCellFree(this.targetIndex)) {
          this.workerValue.state = FarmWorkerState.Planting;
          this.timerTicks = this.def.plantTicks;
        } else {
          this.abortToIdle();
        }
        break;
      case FarmWorkerState.Planting:
        if (!this.isPlantCellFree(this.targetIndex)) {
          this.abortToIdle();
        } else if (--this.timerTicks <= 0) {
          this.finishPlant();
        }
        break;
      case FarmWorkerState.ReturningCrop:
        this.stepReturning();
        break;
      case FarmWorkerState.ReturningHome:
        this.stepReturningHome();
        break;
    }
  }

  private get outputResource(): ResourceType {
    return this.def.outputResource as ResourceType;
  }

  private get outputAmount(): number {
    return this.def.outputs[this.outputResource];
  }

  private chooseTask(): void {
    this.timerTicks = 0;
    if (this.workerValue.carryingCrop) {
      this.startReturn();
      return;
    }
    const grid = this.world.grid;
    const mature = findMatureCrop(
      grid, this.fields, this.crop, this.workerValue.x, this.workerValue.z
    );
    if (mature >= 0) {
      if (this.canStoreOutput(this.outputResource, this.outputAmount) &&
        this.startTrip(FarmWorkerState.MovingToHarvest, mature)) return;
      this.goHome();
      return;
    }
    const spot = findFreeFieldCell(grid, this.fields, this.workerValue.x, this.workerValue.z);
    if (spot >= 0 && this.startTrip(FarmWorkerState.MovingToPlant, spot)) return;
    this.goHome();
  }

  private goHome(): void {
    this.targetIndex = -1;
    this.timerTicks = 0;
    this.home.sendHome(this.workerValue);
  }

  private startTrip(state: FarmWorkerState, targetIndex: number): boolean {
    const grid = this.world.grid;
    const path = this.world.pathfinder.findPath(
      { x: this.workerValue.x, y: this.workerValue.y, z: this.workerValue.z },
      { x: grid.getX(targetIndex), y: grid.getY(targetIndex), z: grid.getZ(targetIndex) }
    );
    if (path === null) {
      this.abortToIdle();
      return false;
    }
    this.targetIndex = targetIndex;
    this.workerValue.state = state;
    this.workerValue.setPath(path);
    return true;
  }

  private finishHarvest(): void {
    const grid = this.world.grid;
    const x = grid.getX(this.targetIndex);
    const y = grid.getY(this.targetIndex);
    const z = grid.getZ(this.targetIndex);
    if (!grid.setPropGrowth(x, y, z, this.crop.rules.minGrowth)) {
      this.abortToIdle();
      return;
    }
    this.world.growth.trackCrop(x, y, z);
    this.workerValue.carryingCrop = true;
    this.targetIndex = -1;
    this.startReturn();
  }

  private finishPlant(): void {
    const grid = this.world.grid;
    const x = grid.getX(this.targetIndex);
    const y = grid.getY(this.targetIndex);
    const z = grid.getZ(this.targetIndex);
    const planted = grid.setProp(
      x, y, z, this.crop.propType, this.crop.rules.maxHp, this.crop.rules.minGrowth
    );
    if (!planted) {
      this.abortToIdle();
      return;
    }
    this.world.growth.trackCrop(x, y, z);
    this.abortToIdle();
  }

  /** Sends the worker with a crop toward the farm door. */
  private startReturn(): void {
    this.workerValue.state = FarmWorkerState.ReturningCrop;
    this.workerValue.clearPath();
    this.home.ensureReturnPath(this.workerValue);
  }

  /** Advances a worker carrying a crop to the farm door and deposits it. */
  private stepReturning(): void {
    if (this.home.isAt(this.workerValue)) {
      this.tryDeposit();
      return;
    }
    this.home.ensureReturnPath(this.workerValue);
    if (!this.workerValue.hasPath()) return;
    this.workerValue.advance();
    if (this.workerValue.hasArrivedPath && this.home.isAt(this.workerValue)) this.tryDeposit();
  }

  private stepReturningHome(): void {
    if (this.home.advanceHome(this.workerValue)) {
      this.home.enter(this.workerValue);
      this.targetIndex = -1;
      this.timerTicks = 0;
    }
  }

  private tryDeposit(): void {
    if (!this.storeOutput(this.outputResource, this.outputAmount)) return;
    this.workerValue.carryingCrop = false;
    this.abortToIdle();
  }

  private abortToIdle(): void {
    this.workerValue.state = FarmWorkerState.Idle;
    this.workerValue.clearPath();
    this.targetIndex = -1;
    this.timerTicks = 0;
  }

  private isPlantCellFree(index: number): boolean {
    return isFieldCellPlantable(this.world.grid, index, this.y);
  }
}
