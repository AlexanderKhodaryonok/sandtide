import { ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * The island's main building and siege objective: a size×size hall whose roof
 * carries the pirate flag. It holds no goods; enemies damage the hall itself.
 */
export class TownHall extends Building {
  private hpValue: number;

  constructor(
    id: number, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.TownHall, x, y, z, rotation);
    this.hpValue = this.def.maxHp;
  }

  public get hp(): number {
    return this.hpValue;
  }

  public get maxHp(): number {
    return this.def.maxHp;
  }

  public get isAlive(): boolean {
    return this.hpValue > 0;
  }

  /** Applies damage and returns the hit points actually removed. */
  public takeDamage(amount: number): number {
    if (amount <= 0 || this.hpValue <= 0) return 0;
    const dealt = Math.min(this.hpValue, Math.floor(amount));
    this.hpValue -= dealt;
    return dealt;
  }

  public getGoodsCount(_resource: ResourceType): number {
    return 0;
  }

  public getReceiveRoom(): number {
    return 0;
  }

  public takeGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public receiveGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public returnGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }
}
