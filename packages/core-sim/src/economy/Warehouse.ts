import { RESOURCE_COUNT, BuildingType, ResourceType } from "./EconomyConfig";
import { Building } from "./Building";

/**
 * The island's hub. It keeps the player's stock: everything the island makes is carried
 * here, everything the island consumes is carried out, and buildings are paid for from it.
 */
export class Warehouse extends Building {
  private readonly storage: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  constructor(id: number, x: number, y: number, z: number) {
    super(id, BuildingType.Warehouse, x, y, z);
  }

  public getGoodsCount(resource: ResourceType): number {
    return this.storage[resource];
  }

  public getReceiveRoom(): number {
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.storage[r];
    return this.def.outputStorage - total;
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
}
