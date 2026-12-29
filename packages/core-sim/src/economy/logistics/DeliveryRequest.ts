import { BuildingManager } from "../buildings/BuildingManager";
import { ResourceType } from "../resources/Resources";

/** One carrier trip: amount units of a resource, from the building that gives them up to the one that takes them. */
export class DeliveryRequest {
  constructor(
    /** Id of the building the goods are taken from. */
    public readonly from: number,
    /** Id of the building the goods are brought to. */
    public readonly to: number,
    public readonly resource: ResourceType,
    public readonly amount: number
  ) {}

  /** Whether the trip still makes sense: both buildings exist, the goods are there and there is room. */
  public isValid(buildings: BuildingManager): boolean {
    const from = buildings.tryGet(this.from);
    const to = buildings.tryGet(this.to);
    if (from === null || to === null) return false;
    return (
      from.getGoodsCount(this.resource) >= this.amount &&
      to.getReceiveRoom() >= this.amount &&
      to.getReceiveRoomFor(this.resource) >= this.amount
    );
  }
}
