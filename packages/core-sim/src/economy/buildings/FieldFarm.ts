import gridConfig from "../../../../shared-data/grid.json";
import { ResourceType } from "../resources/Resources";
import { getAccessCells } from "./BuildingAccess";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { FarmCropDef } from "./FarmCrop";
import {
  FarmField, cropGrowTicks, cropGrowthAt, findFreeFieldCell, findMatureCrop,
  isFieldCellPlantable, isMatureCrop
} from "./FarmField";
import { FarmHome } from "./FarmHome";
import { FarmWorker, FarmWorkerState } from "./FarmWorker";
import { Workshop } from "./Workshop";
import { releaseHeightmapFarmFields, reserveHeightmapFarmFields } from "../../world/FarmFields";
import { FarmFieldPlan } from "../../world/PlacementTypes";

/**
 * Living field farm: a worker lives in the farm building, tends several circular
 * crop fields around it and carries each harvest to the entrance crate.
 */
export class FieldFarm extends Workshop {
  public readonly fields: readonly FarmField[];
  public readonly home: FarmHome;
  protected readonly workerValue: FarmWorker;
  private readonly fieldPlans: readonly FarmFieldPlan[];
  private readonly cropBeds: Map<number, number> = new Map<number, number>();
  private readonly totalGrowTicks: number;
  private targetIndex = -1;
  private timerTicks = 0;

  constructor(
    id: number, type: BuildingType, x: number, z: number, elevation: number,
    rotation: BuildingRotation,
    protected readonly world: BuildingWorld,
    protected readonly crop: FarmCropDef,
    fieldPlans: readonly FarmFieldPlan[]
  ) {
    super(id, type, x, z, elevation, rotation);
    this.fieldPlans = fieldPlans;
    this.fields = fieldPlans.map((plan) =>
      new FarmField(plan.x, plan.z, elevation, plan.radius, plan.cells)
    );
    this.totalGrowTicks = cropGrowTicks(crop);
    const access = getAccessCells(this.def, x, z, rotation);
    const door = access.length > 0 ? access[0] : { x, z };
    this.home = new FarmHome(this.world, door.x, door.z);
    this.workerValue = new FarmWorker(
      this.world.state, this.def.workerWalkSpeedCellsPerSec, gridConfig.economyTickMs,
      door.x, door.z
    );
    this.workerValue.state = FarmWorkerState.Inside;
  }

  public get worker(): FarmWorker { return this.workerValue; }

  /** Elapsed and current growth of a planted bed; 0 when the cell has no crop. */
  public getCropGrowth(flat: number): number {
    const elapsed = this.cropBeds.get(flat);
    if (elapsed === undefined) return 0;
    return cropGrowthAt(this.crop, elapsed, this.totalGrowTicks);
  }

  public get plantedBedCount(): number { return this.cropBeds.size; }

  public override get isWorking(): boolean {
    return this.workerValue.state !== FarmWorkerState.Idle &&
      this.workerValue.state !== FarmWorkerState.Inside;
  }

  public override onPlaced(): void { reserveHeightmapFarmFields(this.world.state, this.id, this.fieldPlans); }
  public override onRemoved(): void {
    this.cropBeds.clear(); releaseHeightmapFarmFields(this.world.state, this.id, this.fieldPlans);
  }

  public override step(): void {
    this.advanceCrops();
    this.workerValue.beginTick();
    switch (this.workerValue.state) {
      case FarmWorkerState.Idle:
      case FarmWorkerState.Inside:
        this.chooseTask();
        break;
      case FarmWorkerState.MovingToHarvest:
        this.workerValue.advance();
        if (!this.workerValue.hasArrivedPath) break;
        if (isMatureCrop(this.cropBeds, this.targetIndex, this.crop, this.totalGrowTicks)) {
          this.workerValue.state = FarmWorkerState.Harvesting;
          this.timerTicks = this.def.harvestTicks;
        } else {
          this.abortToIdle();
        }
        break;
      case FarmWorkerState.Harvesting:
        if (!isMatureCrop(this.cropBeds, this.targetIndex, this.crop, this.totalGrowTicks)) {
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

  private advanceCrops(): void {
    for (const [flat, elapsed] of this.cropBeds) {
      if (elapsed < this.totalGrowTicks) this.cropBeds.set(flat, elapsed + 1);
    }
  }

  private get outputResource(): ResourceType {
    return this.def.outputResource as ResourceType;
  }

  private get outputAmount(): number { return this.def.outputs[this.outputResource]; }

  private chooseTask(): void {
    this.timerTicks = 0;
    if (this.workerValue.carryingCrop) {
      this.startReturn();
      return;
    }
    const state = this.world.state;
    const mature = findMatureCrop(
      state, this.fields, this.cropBeds, this.crop, this.totalGrowTicks,
      this.workerValue.x, this.workerValue.z
    );
    if (mature >= 0) {
      if (this.canStoreOutput(this.outputResource, this.outputAmount) &&
        this.startTrip(FarmWorkerState.MovingToHarvest, mature)) return;
      this.goHome();
      return;
    }
    const spot = findFreeFieldCell(
      state, this.fields, this.cropBeds, this.id, this.elevation,
      this.workerValue.x, this.workerValue.z
    );
    if (spot >= 0 && this.startTrip(FarmWorkerState.MovingToPlant, spot)) return;
    this.goHome();
  }

  private goHome(): void {
    this.targetIndex = -1;
    this.timerTicks = 0;
    this.home.sendHome(this.workerValue);
  }

  private startTrip(state: FarmWorkerState, targetIndex: number): boolean {
    const worldState = this.world.state;
    const path = this.world.pathfinder.findPath(
      this.workerValue.x, this.workerValue.z,
      worldState.xOf(targetIndex), worldState.zOf(targetIndex)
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
    if (!isMatureCrop(this.cropBeds, this.targetIndex, this.crop, this.totalGrowTicks)) {
      this.abortToIdle();
      return;
    }
    this.cropBeds.set(this.targetIndex, 0);
    this.workerValue.carryingCrop = true;
    this.targetIndex = -1;
    this.startReturn();
  }

  private finishPlant(): void {
    if (!this.isPlantCellFree(this.targetIndex)) {
      this.abortToIdle();
      return;
    }
    this.cropBeds.set(this.targetIndex, 0);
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
    return !this.cropBeds.has(index) &&
      isFieldCellPlantable(this.world.state, index, this.id, this.elevation);
  }
}
