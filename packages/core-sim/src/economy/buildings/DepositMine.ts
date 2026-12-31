import { findNearestProp, PropMatch } from "../../grid/GridQuery";
import { PropType } from "../../grid/PropType";
import { VoxelGrid } from "../../grid/VoxelGrid";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { Workshop } from "./Workshop";

/** Workshop that mines a finite deposit prop (granite outcrop or ore vein) within workRadius. */
export class DepositMine extends Workshop {
  private readonly grid: VoxelGrid | null;

  constructor(
    id: number, type: BuildingType, x: number, y: number, z: number,
    source?: BuildingWorld | VoxelGrid,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, type, x, y, z, rotation);
    this.grid = source === undefined ? null : source instanceof VoxelGrid ? source : source.grid;
  }

  protected canStartCycle(): boolean {
    if (this.def.requiresDeposit === PropType.None) return true;
    return this.findDeposit() !== null;
  }

  protected onCycleStarted(): void {
    const grid = this.grid;
    const damage = this.def.depositDamage;
    if (grid === null || damage <= 0) return;
    const deposit = this.findDeposit();
    if (deposit === null) return;
    grid.damageProp(deposit.x, deposit.y, deposit.z, damage);
  }

  private findDeposit(): PropMatch | null {
    const grid = this.grid;
    const required = this.def.requiresDeposit;
    if (grid === null || required === PropType.None || this.def.workRadius <= 0) return null;
    return findNearestProp(
      grid, this.x, this.z, this.def.size, this.def.workRadius,
      (type, hp) => type === required && hp > 0
    );
  }
}
