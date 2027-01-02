import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * The tavern: a service building that stores Rum and Fish delivered by carriers
 * (its `inputs` are the hire cost, e.g. 2 Rum + 1 Fish), has no production cycle
 * and no goods output. One complete hire set fills one unit of the output buffer:
 * `getOutputFill()` is the share of ready hires in the recruitment queue.
 */
export class Tavern extends Building {
  private readonly input: Uint16Array = new Uint16Array(RESOURCE_COUNT);
  private readonly inputCaps: Uint16Array = new Uint16Array(RESOURCE_COUNT);

  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.Tavern, x, z, elevation, rotation, new Int32Array(0));
    let need = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) need += this.def.inputs[r];
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      // Reserve buffer space in the recipe ratio: 18 slots of Rum 2 : Fish 1 -> 12 Rum, 6 Fish.
      this.inputCaps[r] = need > 0
        ? Math.floor((this.def.inputBufferMax * this.def.inputs[r]) / need)
        : 0;
    }
  }

  public getGoodsCount(_resource: ResourceType): number {
    return 0;
  }

  public getReceiveRoom(): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.input[r];
    return Math.max(0, this.def.inputBufferMax - total);
  }

  public getReceiveRoomFor(resource: ResourceType): number {
    if (this.def.inputs[resource] <= 0) return 0;
    return Math.min(
      this.getReceiveRoom(),
      Math.max(0, this.inputCaps[resource] - this.input[resource])
    );
  }

  public takeGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.inputs[resource] <= 0) return false;
    if (amount < 1 || this.getReceiveRoomFor(resource) < amount) return false;
    this.input[resource] += amount;
    return true;
  }

  public returnGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  /** Complete hire sets waiting in the input buffer (one squad or extra carrier each). */
  public getAvailableHires(): number {
    let hires = this.def.outputBufferMax;
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      const need = this.def.inputs[r];
      if (need <= 0) continue;
      const canMake = Math.floor(this.input[r] / need);
      if (canMake < hires) hires = canMake;
    }
    return Math.max(0, Math.min(hires, this.def.outputBufferMax));
  }

  public getOutputFill(): number {
    if (this.def.outputBufferMax <= 0) return 0;
    return this.getAvailableHires() / this.def.outputBufferMax;
  }

  /** The tavern is open and lively while at least one hire set is in stock. */
  public get isWorking(): boolean {
    return this.getAvailableHires() > 0;
  }

  /** Takes one hire set (e.g. 2 Rum + 1 Fish) from the input buffer. */
  public consumeHire(): boolean {
    if (!this.isWorking) return false;
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.input[r] -= this.def.inputs[r];
    }
    return true;
  }
}
