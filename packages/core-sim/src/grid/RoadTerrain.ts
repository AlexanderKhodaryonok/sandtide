import roadsConfig from "../../../shared-data/roads.json";
import { BlockType, isSolidBlock } from "./BlockType";
import { PropType, isBlockingProp, isCropProp, isTreeProp } from "./PropType";
import { RoadPoint } from "./RoadTypes";
import { VoxelGrid, NO_BUILDING } from "./VoxelGrid";

export enum RoadCellKind {
  Free = 0,
  Building = 1,
  Water = 2,
  Prop = 3,
  Cliff = 4,
  Void = 5
}

interface RoadCellInfo {
  readonly kind: RoadCellKind;
  readonly y: number;
  readonly buildingId: number;
}

/**
 * Terrain and obstacle queries for road planning. Results are cached per instance
 * for one planning/revalidation pass; coordinates in the public methods are deci-cells.
 */
export class RoadTerrain {
  private readonly cells: Map<number, RoadCellInfo> = new Map<number, RoadCellInfo>();
  private readonly grid: VoxelGrid;

  constructor(grid: VoxelGrid) {
    this.grid = grid;
  }

  public getCell(cx: number, cz: number): RoadCellInfo {
    if (cx < 0 || cz < 0 || cx >= this.grid.width || cz >= this.grid.depth) {
      return { kind: RoadCellKind.Void, y: -1, buildingId: NO_BUILDING };
    }
    const key = this.grid.getFlatIndex(cx, cz);
    const cached = this.cells.get(key);
    if (cached !== undefined) return cached;
    const info = this.classify(cx, cz);
    this.cells.set(key, info);
    return info;
  }

  private classify(cx: number, cz: number): RoadCellInfo {
    const grid = this.grid;
    let buildingId = NO_BUILDING;
    let hasCliff = false;
    let hasProp = false;
    let hasCrop = false;
    let hasField = false;
    let surfaceY = -1;
    for (let y = grid.height - 1; y >= 1; y--) {
      const idx = grid.getIndex(cx, y, cz);
      if (grid.buildingId[idx] !== NO_BUILDING) buildingId = grid.buildingId[idx];
      if (grid.fieldMask[idx] !== 0) hasField = true;
      const prop = grid.propType[idx] as PropType;
      if (isCropProp(prop)) hasCrop = true;
      if (isBlockingProp(prop) && !isTreeProp(prop)) hasProp = true;
      const support = grid.blockType[grid.getIndex(cx, y - 1, cz)] as BlockType;
      if (support === BlockType.CliffRock) hasCliff = true;
      if (surfaceY < 0 && grid.isStandable(cx, y, cz, true)) surfaceY = y;
    }
    if (buildingId !== NO_BUILDING) {
      return { kind: RoadCellKind.Building, y: -1, buildingId };
    }
    if (surfaceY >= 0) {
      // Cane fields and crops are walkable but must not be taken over by a new road.
      if (hasCrop || hasField) return { kind: RoadCellKind.Prop, y: -1, buildingId: NO_BUILDING };
      const idx = grid.getIndex(cx, surfaceY, cz);
      if (grid.waterLevel[idx] === 0) {
        return { kind: RoadCellKind.Free, y: surfaceY, buildingId: NO_BUILDING };
      }
      return { kind: RoadCellKind.Water, y: -1, buildingId: NO_BUILDING };
    }
    if (hasProp) return { kind: RoadCellKind.Prop, y: -1, buildingId: NO_BUILDING };
    if (hasCliff) return { kind: RoadCellKind.Cliff, y: -1, buildingId: NO_BUILDING };
    for (let y = 0; y < grid.height; y++) {
      if (grid.waterLevel[grid.getIndex(cx, y, cz)] > 0) {
        return { kind: RoadCellKind.Water, y: -1, buildingId: NO_BUILDING };
      }
    }
    return { kind: RoadCellKind.Void, y: -1, buildingId: NO_BUILDING };
  }

  public cellOfPoint(x: number, z: number): RoadPoint {
    return { x: Math.round(x / roadsConfig.deciPerCell), z: Math.round(z / roadsConfig.deciPerCell) };
  }

  public surfaceY(x: number, z: number): number {
    const c = this.cellOfPoint(x, z);
    return this.getCell(c.x, c.z).y;
  }

  private clearanceFor(info: RoadCellInfo): number {
    if (info.kind === RoadCellKind.Building) return roadsConfig.buildingBufferDeci;
    if (info.kind === RoadCellKind.Free) return -1;
    return roadsConfig.obstacleClearanceDeci;
  }

  /** Whether a deci-point has enough clearance from obstacles (and is on free terrain). */
  public pointClear(x: number, z: number, ownerBuildingId: number = -1): boolean {
    const deci = roadsConfig.deciPerCell;
    const half = deci / 2;
    const maxR = Math.max(roadsConfig.buildingBufferDeci, roadsConfig.obstacleClearanceDeci);
    const minCx = Math.floor((x - half - maxR) / deci);
    const maxCx = Math.floor((x + half + maxR) / deci);
    const minCz = Math.floor((z - half - maxR) / deci);
    const maxCz = Math.floor((z + half + maxR) / deci);
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const info = this.getCell(cx, cz);
        if (info.kind === RoadCellKind.Free) continue;
        let radius = this.clearanceFor(info);
        if (radius < 0) continue;
        if (info.kind === RoadCellKind.Building && info.buildingId === ownerBuildingId) radius = 0;
        const dx = Math.max(Math.abs(x - cx * deci) - half, 0);
        const dz = Math.max(Math.abs(z - cz * deci) - half, 0);
        const d2 = dx * dx + dz * dz;
        if (d2 <= radius * radius) return false;
      }
    }
    return true;
  }

  private cellPoint(cx: number, cz: number): RoadPoint {
    return { x: cx * roadsConfig.deciPerCell, z: cz * roadsConfig.deciPerCell };
  }

  private transitionOk(ax: number, az: number, bx: number, bz: number): boolean {
    if (ax === bx && az === bz) return true;
    const a = this.getCell(ax, az);
    const b = this.getCell(bx, bz);
    if (a.kind !== RoadCellKind.Free || b.kind !== RoadCellKind.Free) return false;
    const grid = this.grid;
    if (Math.abs(ax - bx) + Math.abs(az - bz) === 1) {
      return grid.canStep(ax, a.y, az, bx, b.y, bz);
    }
    if (Math.abs(ax - bx) !== 1 || Math.abs(az - bz) !== 1) return false;
    const m1 = this.getCell(bx, az);
    const m2 = this.getCell(ax, bz);
    const via1 = m1.kind === RoadCellKind.Free &&
      grid.canStep(ax, a.y, az, bx, m1.y, az) &&
      grid.canStep(bx, m1.y, az, bx, b.y, bz);
    const via2 = m2.kind === RoadCellKind.Free &&
      grid.canStep(ax, a.y, az, ax, m2.y, bz) &&
      grid.canStep(ax, m2.y, bz, bx, b.y, bz);
    return via1 || via2;
  }

  /** Checks clearance and walkable surface continuity along a segment. */
  public segmentClear(a: RoadPoint, b: RoadPoint, ownerBuildingId: number = -1): boolean {
    const step = roadsConfig.validationStepDeci;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const count = Math.max(1, Math.ceil(length / step * 2));
    let prev = this.cellOfPoint(a.x, a.z);
    if (!this.pointClear(a.x, a.z, ownerBuildingId)) return false;
    if (this.getCell(prev.x, prev.z).kind !== RoadCellKind.Free) return false;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const x = Math.round(a.x + dx * t);
      const z = Math.round(a.z + dz * t);
      if (!this.pointClear(x, z, ownerBuildingId)) return false;
      const c = this.cellOfPoint(x, z);
      if (!this.transitionOk(prev.x, prev.z, c.x, c.z)) return false;
      prev = c;
    }
    return true;
  }

  public polylineClear(points: readonly RoadPoint[], ownerBuildingId: number = -1): boolean {
    if (points.length === 0) return false;
    for (let i = 0; i + 1 < points.length; i++) {
      if (!this.segmentClear(points[i], points[i + 1], ownerBuildingId)) return false;
    }
    return true;
  }

  /** True when a stair-step of 0.5 cells stays on free, connected terrain. */
  public stepAllowed(from: RoadPoint, to: RoadPoint): boolean {
    const a = this.cellOfPoint(from.x, from.z);
    const b = this.cellOfPoint(to.x, to.z);
    return this.transitionOk(a.x, a.z, b.x, b.z);
  }

  public samplePoint(cx: number, cz: number): RoadPoint {
    return this.cellPoint(cx, cz);
  }

  public hasSolidBelow(x: number, y: number, z: number): boolean {
    return isSolidBlock(this.grid.blockType[this.grid.getIndex(x, y - 1, z)] as BlockType);
  }
}
