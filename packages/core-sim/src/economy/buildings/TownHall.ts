import { ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";

/**
 * The island's main building and siege objective: a size×size hall whose roof
 * carries the pirate flag. It holds no goods; enemies damage the hall itself.
 */
export class TownHall extends Building {
  constructor(
    id: number, x: number, z: number, elevation: number,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.TownHall, x, z, elevation, rotation, new Int32Array(0));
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
