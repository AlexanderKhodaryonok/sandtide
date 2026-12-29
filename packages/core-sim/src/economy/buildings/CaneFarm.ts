import gridConfig from "../../../../shared-data/grid.json";
import { getPropMaxHp, SUGAR_CANE_CROP } from "../../grid/PropConfig";
import { PropType } from "../../grid/PropType";
import { ResourceType } from "../resources/Resources";
import { getAccessCells } from "./BuildingAccess";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { CaneFarmer, CaneFarmerState } from "./CaneFarmer";
import { CaneHome } from "./CaneHome";
import {
  CaneField, clearCaneFields, findCaneFieldSites, findFreeFieldCell,
  findMatureCane, isFieldCellPlantable, isMatureCane, reserveCaneFields
} from "./CaneField";
import { Workshop } from "./Workshop";

/**
 * Living sugar cane plantation: a planter lives in the farm hut, tends several
 * circular fields around it and carries each harvest to the entrance crate.
 */
export class CaneFarm extends Workshop {
  public readonly fields: readonly CaneField[];
  private readonly farmer: CaneFarmer;
  private readonly home: CaneHome;
  private targetIndex = -1;
  private timerTicks = 0;

  constructor(
    id: number, x: number, y: number, z: number,
    private readonly world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.CaneFarm, x, y, z, rotation);
    const sites = findCaneFieldSites(
      this.world.grid, this.def, x, y, z, rotation,
      this.world.roads, this.world.buildings.getAll()
    );
    this.fields = sites ?? [];
    const door = getAccessCells(this.def, x, z, rotation)[0];
    this.home = new CaneHome(this.world, door.x, y, door.z);
    this.farmer = new CaneFarmer(
      this.world.grid, this.def.workerWalkSpeedCellsPerSec, gridConfig.economyTickMs,
      this.home.x, this.home.y, this.home.z
    );
    this.farmer.state = CaneFarmerState.Inside;
  }

  public get worker(): CaneFarmer { return this.farmer; }

  public override get isWorking(): boolean {
    return this.farmer.state !== CaneFarmerState.Idle &&
      this.farmer.state !== CaneFarmerState.Inside;
  }

  public override onPlaced(): void {
    reserveCaneFields(this.world.grid, this.fields);
  }

  public override onRemoved(): void {
    clearCaneFields(this.world.grid, this.fields);
  }

  public override step(): void {
    this.farmer.beginTick();
    switch (this.farmer.state) {
      case CaneFarmerState.Idle:
      case CaneFarmerState.Inside:
        this.chooseTask();
        break;
      case CaneFarmerState.MovingToHarvest:
        this.farmer.advance();
        if (!this.farmer.hasArrivedPath) break;
        if (isMatureCane(this.world.grid, this.targetIndex)) {
          this.farmer.state = CaneFarmerState.Harvesting;
          this.timerTicks = this.def.harvestTicks;
        } else {
          this.abortToIdle();
        }
        break;
      case CaneFarmerState.Harvesting:
        if (!isMatureCane(this.world.grid, this.targetIndex)) {
          this.abortToIdle();
        } else if (--this.timerTicks <= 0) {
          this.finishHarvest();
        }
        break;
      case CaneFarmerState.MovingToPlant:
        this.farmer.advance();
        if (!this.farmer.hasArrivedPath) break;
        if (this.isPlantCellFree(this.targetIndex)) {
          this.farmer.state = CaneFarmerState.Planting;
          this.timerTicks = this.def.plantTicks;
        } else {
          this.abortToIdle();
        }
        break;
      case CaneFarmerState.Planting:
        if (!this.isPlantCellFree(this.targetIndex)) {
          this.abortToIdle();
        } else if (--this.timerTicks <= 0) {
          this.finishPlant();
        }
        break;
      case CaneFarmerState.ReturningCrop:
        this.stepReturning();
        break;
      case CaneFarmerState.ReturningHome:
        this.stepReturningHome();
        break;
    }
  }

  private chooseTask(): void {
    this.timerTicks = 0;
    if (this.farmer.carryingCrop) {
      this.startReturn();
      return;
    }
    const grid = this.world.grid;
    const mature = findMatureCane(grid, this.fields, this.farmer.x, this.farmer.z);
    if (mature >= 0) {
      const amount = this.def.outputs[ResourceType.SugarCane];
      if (this.canStoreOutput(ResourceType.SugarCane, amount) &&
        this.startTrip(CaneFarmerState.MovingToHarvest, mature)) return;
      this.goHome();
      return;
    }
    const spot = findFreeFieldCell(grid, this.fields, this.farmer.x, this.farmer.z);
    if (spot >= 0 && this.startTrip(CaneFarmerState.MovingToPlant, spot)) return;
    this.goHome();
  }

  private goHome(): void {
    this.targetIndex = -1;
    this.timerTicks = 0;
    this.home.sendHome(this.farmer);
  }

  private startTrip(state: CaneFarmerState, targetIndex: number): boolean {
    const grid = this.world.grid;
    const path = this.world.pathfinder.findPath(
      { x: this.farmer.x, y: this.farmer.y, z: this.farmer.z },
      { x: grid.getX(targetIndex), y: grid.getY(targetIndex), z: grid.getZ(targetIndex) }
    );
    if (path === null) {
      this.abortToIdle();
      return false;
    }
    this.targetIndex = targetIndex;
    this.farmer.state = state;
    this.farmer.setPath(path);
    return true;
  }

  private finishHarvest(): void {
    const grid = this.world.grid;
    const x = grid.getX(this.targetIndex);
    const y = grid.getY(this.targetIndex);
    const z = grid.getZ(this.targetIndex);
    if (!grid.setPropGrowth(x, y, z, SUGAR_CANE_CROP.minGrowth)) {
      this.abortToIdle();
      return;
    }
    this.world.growth.trackCrop(x, y, z);
    this.farmer.carryingCrop = true;
    this.targetIndex = -1;
    this.startReturn();
  }

  private finishPlant(): void {
    const grid = this.world.grid;
    const x = grid.getX(this.targetIndex);
    const y = grid.getY(this.targetIndex);
    const z = grid.getZ(this.targetIndex);
    const planted = grid.setProp(
      x, y, z, PropType.SugarCaneCrop, getPropMaxHp(PropType.SugarCaneCrop),
      SUGAR_CANE_CROP.minGrowth
    );
    if (!planted) {
      this.abortToIdle();
      return;
    }
    this.world.growth.trackCrop(x, y, z);
    this.abortToIdle();
  }

  private startReturn(): void {
    this.farmer.state = CaneFarmerState.ReturningCrop;
    this.farmer.clearPath();
    this.home.ensureReturnPath(this.farmer);
  }

  private stepReturning(): void {
    if (this.home.isAt(this.farmer)) {
      this.tryDeposit();
      return;
    }
    this.home.ensureReturnPath(this.farmer);
    if (!this.farmer.hasPath()) return;
    this.farmer.advance();
    if (this.farmer.hasArrivedPath && this.home.isAt(this.farmer)) this.tryDeposit();
  }

  private stepReturningHome(): void {
    if (this.home.advanceHome(this.farmer)) {
      this.home.enter(this.farmer);
      this.targetIndex = -1;
      this.timerTicks = 0;
    }
  }

  private tryDeposit(): void {
    const amount = this.def.outputs[ResourceType.SugarCane];
    if (!this.storeOutput(ResourceType.SugarCane, amount)) return;
    this.farmer.carryingCrop = false;
    this.abortToIdle();
  }

  private abortToIdle(): void {
    this.farmer.state = CaneFarmerState.Idle;
    this.farmer.clearPath();
    this.targetIndex = -1;
    this.timerTicks = 0;
  }

  private isPlantCellFree(index: number): boolean {
    return isFieldCellPlantable(this.world.grid, index, this.y);
  }
}
