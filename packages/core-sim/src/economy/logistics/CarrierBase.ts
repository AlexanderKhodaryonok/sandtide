import roadsConfig from "../../../../shared-data/roads.json";
import { RoadGraph } from "../../grid/RoadGraph";
import { RoadPoint } from "../../grid/RoadTypes";
import { BuildingManager } from "../buildings/BuildingManager";
import { ResourceType } from "../resources/Resources";
import { DeliveryRequest } from "./DeliveryRequest";
import { CARRIER_CONFIG } from "./LogisticsConfig";
import { WaypointMover } from "./WaypointMover";

const MS_PER_SECOND = 1000;

export enum CarrierState {
  Idle = 0,
  ToSource = 1,
  Loading = 2,
  ToTarget = 3,
  Unloading = 4
}

export const NO_RESOURCE = -1;

/**
 * A crab carrier's place on the road graph, its job slot and the read-only views that
 * logistics and the renderer use. The trip state machine lives in Carrier.
 */
export class CarrierBase {
  public state: CarrierState = CarrierState.Idle;

  protected job: DeliveryRequest | null = null;
  protected timerTicks = 0;
  protected readonly loadTicks: number = CARRIER_CONFIG.loadTicks;
  protected readonly speedDeciPerMs: number =
    CARRIER_CONFIG.walkSpeedCellsPerSec * roadsConfig.deciPerCell / MS_PER_SECOND;
  protected currentNodeId: number;
  protected deciX: number;
  protected deciZ: number;
  protected prevDeciX: number;
  protected prevDeciZ: number;
  protected mover: WaypointMover | null = null;
  protected inside: boolean;

  constructor(
    protected readonly roads: RoadGraph,
    protected readonly buildings: BuildingManager,
    doorNodeId: number,
    door: RoadPoint,
    public readonly id: number,
    public readonly homeBuildingId: number = -1
  ) {
    this.currentNodeId = doorNodeId;
    this.deciX = door.x;
    this.deciZ = door.z;
    this.prevDeciX = door.x;
    this.prevDeciZ = door.z;
    this.inside = homeBuildingId >= 0;
  }

  public get cargo(): number {
    if (this.job === null || (this.state !== CarrierState.ToTarget && this.state !== CarrierState.Unloading)) {
      return NO_RESOURCE;
    }
    return this.job.resource;
  }

  public bringsTo(buildingId: number): boolean {
    return this.job !== null && this.job.to === buildingId;
  }

  public bringsResourceTo(buildingId: number, resource: ResourceType): boolean {
    return this.job !== null && this.job.to === buildingId && this.job.resource === resource;
  }

  public reservesFrom(buildingId: number, resource: ResourceType): boolean {
    return (
      this.job !== null && this.job.from === buildingId && this.job.resource === resource &&
      (this.state === CarrierState.ToSource || this.state === CarrierState.Loading)
    );
  }

  public get isMoving(): boolean { return this.mover !== null; }
  public get isIdle(): boolean { return this.job === null; }
  /** True while the carrier waits inside the building that spawned it, before its first trip. */
  public get isInside(): boolean { return this.inside; }
  public get cellX(): number { return Math.round(this.deciX / roadsConfig.deciPerCell); }
  public get cellZ(): number { return Math.round(this.deciZ / roadsConfig.deciPerCell); }
  public renderDeciX(progress: number): number { return this.prevDeciX + (this.deciX - this.prevDeciX) * progress; }
  public renderDeciZ(progress: number): number { return this.prevDeciZ + (this.deciZ - this.prevDeciZ) * progress; }
  public get positionX(): number { return this.deciX / roadsConfig.deciPerCell; }
  public get positionZ(): number { return this.deciZ / roadsConfig.deciPerCell; }

  public usesBuilding(buildingId: number): boolean {
    return this.job !== null && (this.job.from === buildingId || this.job.to === buildingId);
  }
}
