import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingType } from "./BuildingDef";

/**
 * A fixed gun on a 1×1 cell. It holds a buffer of cannonballs brought in by
 * carriers; shots take from that buffer, so every round spent has to be carried
 * back in. Firing itself is not modelled yet.
 */
export class FalconetTurret extends Building {
  private readonly ammo: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  constructor(id: number, x: number, y: number, z: number) {
    super(id, BuildingType.FalconetTurret, x, y, z);
  }

  /** Cannonballs in the gun's buffer. */
  public getAmmoCount(): number {
    return this.ammo[ResourceType.Cannonballs];
  }

  public getGoodsCount(resource: ResourceType): number {
    // The gun gives nothing up: it only receives cannonballs to fire later.
    return 0;
  }

  public getReceiveRoom(): number {
    return Math.max(0, this.def.inputStorage - this.getAmmoCount());
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (resource !== ResourceType.Cannonballs || this.ammo[resource] < amount) return false;
    this.ammo[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (resource !== ResourceType.Cannonballs) return false;
    if (this.getReceiveRoom() < amount) return false;
    this.ammo[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (resource !== ResourceType.Cannonballs) return false;
    this.ammo[resource] += amount;
    return true;
  }
}
