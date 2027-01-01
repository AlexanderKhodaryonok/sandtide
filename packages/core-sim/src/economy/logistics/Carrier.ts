import { RoadRoute } from "../../grid/RoadTypes";
import { Building } from "../buildings/Building";
import { DeliveryEvent } from "./DeliveryEvent";
import { DeliveryRequest } from "./DeliveryRequest";
import { CarrierBase, CarrierState } from "./CarrierBase";
import { WaypointMover } from "./WaypointMover";

export { CarrierState, NO_RESOURCE } from "./CarrierBase";

/**
 * A crab carrier that travels only on the RoadGraph. It leaves a building by its
 * fixed door, follows its own spur to the lantern, then follows edge waypoints to
 * the destination door. Positions are kept in deci-cells.
 */
export class Carrier extends CarrierBase {
  /** Drops the current trip, returning any carried goods so nothing is lost; yields the trip for requeueing. */
  public releaseJob(): DeliveryRequest | null {
    const job = this.job;
    if (job === null) return null;
    const carrying = this.state === CarrierState.ToTarget || this.state === CarrierState.Unloading;
    this.finish();
    if (!carrying) return job;
    const source = this.buildings.tryGet(job.from);
    if (source !== null) {
      source.returnGoods(job.resource, job.amount);
    } else {
      const hub = this.buildings.hub;
      if (hub !== null) hub.returnGoods(job.resource, job.amount);
    }
    return job;
  }

  public take(request: DeliveryRequest): boolean {
    if (this.job !== null) return false;
    const source = this.buildings.tryGet(request.from);
    if (source === null) return false;
    const wasInside = this.inside;
    if (this.inside) this.exitHome();
    this.job = request;
    this.state = CarrierState.ToSource;
    if (this.isAt(source) || this.approach(source)) return true;
    this.finish();
    if (wasInside) this.inside = true;
    return false;
  }

  /** Steps out of the home building onto its road access door before starting a trip. */
  private exitHome(): void {
    if (!this.inside) return;
    const access = this.roads.getAccess(this.homeBuildingId);
    if (access !== null) {
      this.currentNodeId = access.doorNodeId;
      this.deciX = access.door.x;
      this.deciZ = access.door.z;
      this.prevDeciX = access.door.x;
      this.prevDeciZ = access.door.z;
    }
    this.inside = false;
  }

  public advance(tickMs: number): DeliveryEvent | null {
    this.prevDeciX = this.deciX;
    this.prevDeciZ = this.deciZ;
    const job = this.job;
    if (job === null) return null;

    if (this.mover !== null) {
      if (!this.mover.routeValid(this.roads)) {
        this.returnToLastNode();
      } else {
        this.mover.advance(tickMs * this.speedDeciPerMs);
        this.deciX = this.mover.x;
        this.deciZ = this.mover.z;
        if (this.mover.isFinished) {
          this.currentNodeId = this.mover.destinationNodeId;
          this.mover = null;
        }
      }
    }

    if (this.state === CarrierState.Loading) {
      if (--this.timerTicks > 0) return null;
      this.load(job);
      return null;
    }
    if (this.state === CarrierState.Unloading) {
      if (--this.timerTicks > 0) return null;
      return this.unload(job);
    }

    if (this.mover !== null) return null;
    const toSource = this.state === CarrierState.ToSource;
    const target = this.buildings.tryGet(toSource ? job.from : job.to);
    if (target === null) {
      this.releaseJob();
      return null;
    }
    if (this.isAt(target)) {
      this.state = toSource ? CarrierState.Loading : CarrierState.Unloading;
      this.timerTicks = this.loadTicks;
    } else if (toSource && !job.isValid(this.buildings)) {
      this.finish();
    } else {
      this.approach(target);
    }
    return null;
  }

  private returnToLastNode(): void {
    const mover = this.mover;
    if (mover === null) return;
    const node = this.roads.getNode(mover.lastCompletedNodeId);
    if (node !== null) {
      this.currentNodeId = node.id;
      this.deciX = node.x;
      this.deciZ = node.z;
    }
    this.mover = null;
  }

  private isAt(building: Building): boolean {
    const access = this.roads.getAccess(building.id);
    return access !== null && this.mover === null && this.currentNodeId === access.doorNodeId;
  }

  /** Finds a graph route from the current node to the building's fixed door. */
  private approach(building: Building): boolean {
    const access = this.roads.getAccess(building.id);
    if (access === null) return false;
    if (this.currentNodeId === access.doorNodeId) {
      this.mover = null;
      return true;
    }
    const route: RoadRoute | null = this.roads.findRoute(this.currentNodeId, access.doorNodeId);
    if (route === null) return false;
    this.mover = new WaypointMover(route, this.roads);
    this.deciX = this.mover.x;
    this.deciZ = this.mover.z;
    if (this.mover.isFinished) {
      this.currentNodeId = this.mover.destinationNodeId;
      this.mover = null;
    }
    return true;
  }

  private load(job: DeliveryRequest): void {
    const source = this.buildings.tryGet(job.from);
    const target = this.buildings.tryGet(job.to);
    if (source === null || target === null || !source.takeGoods(job.resource, job.amount)) {
      this.finish();
      return;
    }
    this.state = CarrierState.ToTarget;
    this.approach(target);
  }

  private unload(job: DeliveryRequest): DeliveryEvent | null {
    const target = this.buildings.tryGet(job.to);
    if (target === null || !target.receiveGoods(job.resource, job.amount)) {
      const source = this.buildings.tryGet(job.from);
      if (source !== null) {
        source.returnGoods(job.resource, job.amount);
      } else if (this.buildings.hub !== null) {
        this.buildings.hub.returnGoods(job.resource, job.amount);
      }
      this.finish();
      return null;
    }
    const event: DeliveryEvent = {
      type: "RESOURCE_DELIVERED", carrier: this.id, building: job.to,
      resource: job.resource, amount: job.amount
    };
    this.finish();
    return event;
  }

  private finish(): void {
    this.job = null;
    this.state = CarrierState.Idle;
    this.timerTicks = 0;
    this.mover = null;
  }
}
