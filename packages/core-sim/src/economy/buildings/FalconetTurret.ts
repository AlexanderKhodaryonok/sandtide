import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * A fixed gun whose footprint comes from economy.json. It holds a buffer of
 * cannonballs brought in by carriers; shots take from that buffer, so every round
 * spent has to be carried back in. Firing itself is resolved by ArtillerySystem.
 */
export class FalconetTurret extends Building {
  private readonly ammo: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.FalconetTurret, x, z, elevation, rotation, new Int32Array(0));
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
    return Math.max(0, this.def.inputBufferMax - this.getAmmoCount());
  }

  public takeGoods(resource: ResourceType, amount: number): boolean {
    if (this.def.inputs[resource] <= 0 || this.ammo[resource] < amount) return false;
    this.ammo[resource] -= amount;
    return true;
  }

  public receiveGoods(resource: ResourceType, amount: number): boolean {
    if (!this.def.acceptsInput(resource)) return false;
    if (this.getReceiveRoom() < amount) return false;
    this.ammo[resource] += amount;
    return true;
  }

  public returnGoods(resource: ResourceType, amount: number): boolean {
    if (!this.def.acceptsInput(resource)) return false;
    this.ammo[resource] += amount;
    return true;
  }
}
