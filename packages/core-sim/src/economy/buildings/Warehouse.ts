import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * The island's hub. It keeps the player's stock: everything the island makes is carried
 * here, everything the island consumes is carried out, and buildings are paid for from it.
 */
export class Warehouse extends Building {
  private readonly storage: Uint16Array = new Uint16Array(RESOURCE_COUNT);
  private readonly storageCapacity: number;

  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None,
    storageCapacity = -1
  ) {
    super(id, BuildingType.Warehouse, x, z, elevation, rotation, new Int32Array(0));
    this.storageCapacity = storageCapacity >= 0 ? storageCapacity : this.def.outputBufferMax;
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.storage[resource];
  }

  public getReceiveRoom(): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.storage[r];
    return this.storageCapacity - total;
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (this.storage[resource] < amount) return false;
    this.storage[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (this.getReceiveRoom() < amount) return false;
    this.storage[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    this.storage[resource] += amount;
    return true;
  }
}
