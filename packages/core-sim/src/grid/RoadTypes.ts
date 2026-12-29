/** Integer point in deci-cells: 10 units make one terrain cell. */
export interface RoadPoint {
  readonly x: number;
  readonly z: number;
}

export enum RoadNodeKind {
  Junction = 0,
  BuildingDoor = 1,
  BuildingLantern = 2
}

export interface RoadNode extends RoadPoint {
  readonly id: number;
  readonly kind: RoadNodeKind;
  /** Building that owns a door/lantern node, -1 for an ordinary junction. */
  readonly buildingId: number;
}

export interface RoadEdge {
  readonly id: number;
  readonly fromId: number;
  readonly toId: number;
  /** Dense smoothed centreline from fromId to toId, endpoints included. */
  readonly waypoints: readonly RoadPoint[];
  readonly isValid: boolean;
  readonly broken: boolean;
  /** Building that owns an entrance spur, -1 for a public road. */
  readonly ownerBuildingId: number;
}

export enum RoadPlanFailure {
  None = 0,
  StartBlocked = 1,
  EndBlocked = 2,
  NoRoute = 3,
  SurfaceBroken = 4
}

export interface RoadSnap {
  readonly kind: "node" | "edge";
  readonly targetId: number;
  readonly x: number;
  readonly z: number;
}

/** Result of planning one road. A failed plan never changes the graph. */
export interface RoadPlan {
  readonly from: RoadPoint;
  readonly to: RoadPoint;
  readonly waypoints: readonly RoadPoint[];
  readonly isValid: boolean;
  readonly failure: RoadPlanFailure;
  readonly startSnap: RoadSnap | null;
  readonly endSnap: RoadSnap | null;
}

export interface BuildingAccess {
  readonly buildingId: number;
  readonly doorNodeId: number;
  readonly lanternNodeId: number;
  readonly edgeId: number;
  readonly door: RoadPoint;
  readonly lantern: RoadPoint;
}

/** A carrier route: ordered graph edges and the continuous centreline through them. */
export interface RoadRoute {
  readonly edgeIds: readonly number[];
  readonly nodeIds: readonly number[];
  readonly points: readonly RoadPoint[];
}
