import roadsConfig from "../../../../shared-data/roads.json";
import { HeightmapRoadGraph } from "../../world/HeightmapRoadGraph";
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
 * A crab carrier's place on the road graph, its job slot and the read-only views
 * that logistics and the renderer use. Positions stay in 2D deci-cells; height is
 * derived from the heightmap by the renderer.
 */
export class CarrierBase {
  public state: CarrierState = CarrierState.Idle;

  protected job: DeliveryRequest | null = null;
  protected timerTicks = 0;
  protected readonly loadTicks: number = CARRIER_CONFIG.loadTicks;
  protected readonly speedDeciPerMs: number =
    CARRIER_CONFIG.walkSpeedCellsPerSec * roadsConfig.deciPerCell / MS_PER_SECOND;
  protected currentFlat: number;
  protected deciX: number;
  protected deciZ: number;
  protected prevDeciX: number;
  protected prevDeciZ: number;
  protected mover: WaypointMover | null = null;
  protected inside: boolean;

  constructor(
    protected readonly roads: HeightmapRoadGraph,
    protected readonly buildings: BuildingManager,
    startFlat: number,
    public readonly id: number,
    public readonly homeBuildingId: number = -1
  ) {
    this.currentFlat = startFlat;
    const start = roads.cellCenterDeci(startFlat);
    this.deciX = start.x;
    this.deciZ = start.z;
    this.prevDeciX = start.x;
    this.prevDeciZ = start.z;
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
  public get cellFlat(): number { return this.currentFlat; }
  public renderDeciX(progress: number): number { return this.prevDeciX + (this.deciX - this.prevDeciX) * progress; }
  public renderDeciZ(progress: number): number { return this.prevDeciZ + (this.deciZ - this.prevDeciZ) * progress; }
  public get positionX(): number { return this.deciX / roadsConfig.deciPerCell; }
  public get positionZ(): number { return this.deciZ / roadsConfig.deciPerCell; }

  public usesBuilding(buildingId: number): boolean {
    return this.job !== null && (this.job.from === buildingId || this.job.to === buildingId);
  }
}
