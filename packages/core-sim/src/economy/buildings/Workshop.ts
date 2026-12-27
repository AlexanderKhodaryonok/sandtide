import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";

/**
 * A building that runs production cycles: every cycleTicks ticks it turns its inputs
 * into its outputs. A cycle starts as soon as the inputs are in the input buffer and
 * the output buffer has room for what the cycle makes; output stays there until carried off.
 */
export abstract class Workshop extends Building {
  private readonly input: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  private readonly output: Uint8Array = new Uint8Array(RESOURCE_COUNT);
  private cycleTicksDone: number = 0;

  /** Whether a production cycle is running. */
  public get isWorking(): boolean {
    return this.cycleTicksDone > 0;
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.output[resource];
  }

  public getReceiveRoom(): number {
    return this.def.inputStorage - this.getTotal(this.input);
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0) return false;
    if (this.output[resource] < amount) return false;
    this.output[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.inputs[resource] <= 0) return false;
    if (this.getReceiveRoom() < amount) return false;
    this.input[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.outputs[resource] <= 0) return false;
    this.output[resource] += amount;
    return true;
  }

  /** The tick a cycle starts in counts as its first; on the last, the outputs come out. */
  public step(): void {
    if (!this.isWorking && !this.tryStartCycle()) return;
    this.cycleTicksDone++;
    if (this.cycleTicksDone < this.def.cycleTicks) return;

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.output[r] += this.def.outputs[r];
    }
    this.cycleTicksDone = 0;
  }

  private getTotal(buffer: Uint8Array): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += buffer[r];
    return total;
  }

  /** Takes the inputs for a cycle; false (and takes nothing) when it cannot run. */
  private tryStartCycle(): boolean {
    let outputTotal = this.getTotal(this.output);
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.input[r] < this.def.inputs[r]) return false;
      outputTotal += this.def.outputs[r];
    }
    if (outputTotal > this.def.outputStorage) return false;

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.input[r] -= this.def.inputs[r];
    }
    return true;
  }
}
