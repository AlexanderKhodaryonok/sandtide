import { ResourceType } from "../resources/Resources";

/** Raised by a carrier in the tick it puts goods down at the building they were brought to. */
export interface DeliveryEvent {
  readonly type: "RESOURCE_DELIVERED";
  readonly carrier: number;
  readonly building: number;
  readonly resource: ResourceType;
  readonly amount: number;
}
