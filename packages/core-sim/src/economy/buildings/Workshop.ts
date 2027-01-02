import {
  RESOURCE_CATEGORY_COUNT, RESOURCE_COUNT, ResourceCategory, ResourceType, getResourceDef
} from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * Universal production building. Every cycle is described entirely by its
 * BuildingDef: concrete inputs, category inputs (e.g. any Food), outputs,
 * cycleSec, buffers and an optional boostInput. Category nutrition is carried
 * over between cycles. A cycle starts as soon as its inputs are in and the
 * output buffer has room.
 */
export class Workshop extends Building {
  private readonly input: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  private readonly output: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  /** Remaining category-nutrition credits from already consumed concrete units. */
  private readonly categoryCredit: Uint16Array = new Uint16Array(RESOURCE_CATEGORY_COUNT);
  private cycleTicksDone: number = 0;
  private cycleTicksTotal: number = 0;

  constructor(
    id: number, type: BuildingType, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, type, x, z, elevation, rotation);
  }

  /** Whether a production cycle is running. */
  public get isWorking(): boolean {
    return this.cycleTicksDone > 0;
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.output[resource];
  }

  public getReceiveRoom(): number {
    return this.def.inputBufferMax - this.getTotal(this.input);
  }

  public getReceiveRoomFor(resource: ResourceType): number {
    if (this.def.inputs[resource] <= 0) return this.getReceiveRoom();
    let reserved = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      const need = this.def.inputs[r];
      if (r === resource || need <= 0) continue;
      const missing = need - this.input[r];
      if (missing > 0) reserved += missing;
    }
    return Math.max(0, this.getReceiveRoom() - reserved);
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0) return false;
    if (this.output[resource] < amount) return false;
    this.output[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (!this.def.acceptsInput(resource)) return false;
    if (this.getReceiveRoomFor(resource) < amount) return false;
    this.input[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0) return false;
    this.output[resource] += amount;
    return true;
  }

  /** Whether the output buffer can take amount more units of a produced resource. */
  protected canStoreOutput(resource: ResourceType, amount: number): boolean {
    if (amount < 1 || this.def.outputs[resource] <= 0) return false;
    return this.getTotal(this.output) + amount <= this.def.outputBufferMax;
  }

  /** Adds worker-produced goods to the output buffer; false when they would overflow it. */
  protected storeOutput(resource: ResourceType, amount: number): boolean {
    if (!this.canStoreOutput(resource, amount)) return false;
    this.output[resource] += amount;
    return true;
  }

  /** Subclasses may veto a cycle before any inputs are consumed (e.g. missing deposit). */
  protected canStartCycle(): boolean {
    return true;
  }

  /** Subclasses may consume world resources atomically with the recipe inputs. */
  protected onCycleStarted(): void {}

  /** The tick a cycle starts in counts as its first; on the last, the outputs come out. */
  public step(): void {
    if (this.def.cycleTicks <= 0) return;
    if (this.cycleTicksTotal === 0) {
      const ticks = this.tryStartCycle();
      if (ticks === 0) return;
      this.cycleTicksTotal = ticks;
    }
    this.cycleTicksDone++;
    if (this.cycleTicksDone < this.cycleTicksTotal) return;

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.output[r] += this.def.outputs[r];
    }
    this.cycleTicksDone = 0;
    this.cycleTicksTotal = 0;
  }

  private getTotal(buffer: Uint8Array): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += buffer[r];
    return total;
  }

  /** Consumes one recipe variant and returns its cycle length in ticks; 0 when it cannot run. */
  private tryStartCycle(): number {
    let outputTotal = this.getTotal(this.output);
    for (let r = 0; r < RESOURCE_COUNT; r++) outputTotal += this.def.outputs[r];
    if (outputTotal > this.def.outputBufferMax) return 0;
    if (!this.canStartCycle()) return 0;

    const boost = this.def.boostInput;
    if (boost !== null && this.input[boost.resource] >= boost.amount) {
      this.input[boost.resource] -= boost.amount;
      this.onCycleStarted();
      return this.def.getBoostedCycleTicks();
    }

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.input[r] < this.def.inputs[r]) return 0;
    }
    if (!this.hasCategoryInputs()) return 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.input[r] -= this.def.inputs[r];
    }
    this.consumeCategoryInputs();
    this.onCycleStarted();
    return this.def.cycleTicks;
  }

  /** Checks category needs against saved nutrition and unused concrete units. */
  private hasCategoryInputs(): boolean {
    for (let category = 1; category < RESOURCE_CATEGORY_COUNT; category++) {
      const need = this.def.inputCategories[category];
      if (need <= 0) continue;
      let available = this.categoryCredit[category];
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        if (this.input[r] <= 0) continue;
        const def = getResourceDef(r as ResourceType);
        if (def.category === category) available += this.input[r] * def.nutrition;
      }
      if (available < need) return false;
    }
    return true;
  }

  /**
   * Spends category needs. A consumed unit adds its nutrition to the category
   * credit; e.g. one CrabMeat (nutrition 2) feeds two consecutive mine cycles.
   */
  private consumeCategoryInputs(): void {
    for (let category = 1; category < RESOURCE_CATEGORY_COUNT; category++) {
      const need = this.def.inputCategories[category];
      if (need <= 0) continue;
      let credit = this.categoryCredit[category];
      while (credit < need) {
        const resource = this.findCategoryResource(category);
        if (resource === null) return;
        this.input[resource]--;
        credit += getResourceDef(resource).nutrition;
      }
      this.categoryCredit[category] = credit - need;
    }
  }

  private findCategoryResource(category: ResourceCategory): ResourceType | null {
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.input[r] <= 0) continue;
      const type = r as ResourceType;
      if (getResourceDef(type).category === category) return type;
    }
    return null;
  }
}
