import { findNearestProp } from "../../grid/GridQuery";
import { FORESTRY } from "../../grid/PropConfig";
import { PropType } from "../../grid/PropType";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";

/**
 * Woodcutter hut: every cycle fells the nearest mature tree within its work
 * radius and puts one Logs into its output buffer.
 */
export class WoodcutterHut extends Building {
  private readonly output = new Uint8Array(RESOURCE_COUNT);
  private timerTicks = 0;
  private working = false;

  constructor(
    id: number, x: number, y: number, z: number,
    private readonly world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.WoodcutterHut, x, y, z, rotation);
  }

  public get isWorking(): boolean {
    return this.working;
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.output[resource];
  }

  public getReceiveRoom(): number {
    return 0;
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0 || this.output[resource] < amount) return false;
    this.output[resource] -= amount;
    return true;
  }

  public receiveGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0) return false;
    this.output[resource] += amount;
    return true;
  }

  public step(): void {
    const cycle = this.def.cycleTicks;
    if (cycle <= 0) return;
    this.timerTicks++;
    if (this.timerTicks < cycle) return;
    this.timerTicks = 0;
    this.working = this.tryChop();
  }

  private tryChop(): boolean {
    const logs = this.def.outputs[ResourceType.Logs];
    if (logs <= 0) return false;
    if (this.output[ResourceType.Logs] + logs > this.def.outputBufferMax) return false;
    const target = findNearestProp(
      this.world.grid, this.x, this.z, this.def.size, this.def.workRadius,
      (type, hp, growth) =>
        hp > 0 &&
        growth >= FORESTRY.matureGrowth &&
        (type === PropType.ForestTree || type === PropType.PalmTree)
    );
    if (target === null) return false;
    if (!this.world.grid.clearProp(target.x, target.y, target.z)) return false;
    this.output[ResourceType.Logs] += logs;
    return true;
  }
}
