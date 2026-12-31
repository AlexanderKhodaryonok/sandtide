import gridConfig from "../../../shared-data/grid.json";
import { FORESTRY, getCropRules } from "./PropConfig";
import { PropType } from "./PropType";
import { VoxelGrid } from "./VoxelGrid";

interface GrowingProp {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly type: PropType;
  readonly startGrowth: number;
  readonly matureGrowth: number;
  readonly totalTicks: number;
  elapsedTicks: number;
  growth: number;
}

function isGrowingProp(type: PropType): boolean {
  return (
    type === PropType.PalmTree ||
    type === PropType.ForestTree ||
    getCropRules(type) !== null
  );
}

function matureGrowthOf(type: PropType): number {
  const crop = getCropRules(type);
  return crop !== null ? crop.matureGrowth : FORESTRY.matureGrowth;
}

function defaultGrowSecOf(type: PropType): number {
  const crop = getCropRules(type);
  return crop !== null ? crop.growSec : FORESTRY.defaultTreeGrowSec;
}

/** Grows planted trees and field crops deterministically toward mature growth. */
export class PropGrowthSystem {
  private readonly tracked: GrowingProp[] = [];

  constructor(private readonly grid: VoxelGrid) {}

  /** Registers a freshly planted sapling; growth lasts treeGrowSec seconds. */
  public track(x: number, y: number, z: number, treeGrowSec: number): void {
    this.register(x, y, z, treeGrowSec);
  }

  /** Registers a planted or harvested crop bed using its terrain.json growth time. */
  public trackCrop(x: number, y: number, z: number): void {
    const crop = getCropRules(this.grid.getPropType(x, y, z));
    if (crop !== null) this.register(x, y, z, crop.growSec);
  }

  public get count(): number {
    return this.tracked.length;
  }

  private ticksFor(seconds: number): number {
    return Math.max(1, Math.round((seconds * 1000) / gridConfig.economyTickMs));
  }

  private isTracked(x: number, y: number, z: number): boolean {
    for (let i = 0; i < this.tracked.length; i++) {
      const t = this.tracked[i];
      if (t.x === x && t.y === y && t.z === z) return true;
    }
    return false;
  }

  private register(x: number, y: number, z: number, growSec: number): void {
    for (let i = this.tracked.length - 1; i >= 0; i--) {
      const t = this.tracked[i];
      if (t.x === x && t.y === y && t.z === z) this.tracked.splice(i, 1);
    }
    const type = this.grid.getPropType(x, y, z);
    if (!isGrowingProp(type)) return;
    const growth = this.grid.getPropGrowth(x, y, z);
    const mature = matureGrowthOf(type);
    if (growth <= 0 || growth >= mature) return;
    this.tracked.push({
      x, y, z, type,
      startGrowth: growth,
      matureGrowth: mature,
      totalTicks: this.ticksFor(growSec),
      elapsedTicks: 0,
      growth
    });
  }

  /** Picks up growing props placed directly through VoxelGrid.setProp as well. */
  private adoptNewProps(): void {
    const fresh = this.grid.takeNewGrowingProps();
    for (let i = 0; i < fresh.length; i++) {
      const idx = fresh[i];
      const x = this.grid.getX(idx);
      const y = this.grid.getY(idx);
      const z = this.grid.getZ(idx);
      const type = this.grid.propType[idx] as PropType;
      if (!isGrowingProp(type) || this.isTracked(x, y, z)) continue;
      this.register(x, y, z, defaultGrowSecOf(type));
    }
  }

  /** Advances every tracked plant by one economy tick. */
  public step(): void {
    this.adoptNewProps();
    for (let i = this.tracked.length - 1; i >= 0; i--) {
      const t = this.tracked[i];
      if (this.grid.getPropType(t.x, t.y, t.z) !== t.type) {
        this.tracked.splice(i, 1);
        continue;
      }
      if (t.elapsedTicks < t.totalTicks) t.elapsedTicks++;
      const span = t.matureGrowth - t.startGrowth;
      const next = Math.min(
        t.matureGrowth,
        t.startGrowth + Math.floor((span * t.elapsedTicks) / t.totalTicks)
      );
      if (next !== t.growth) {
        this.grid.setPropGrowth(t.x, t.y, t.z, next);
        t.growth = next;
      }
      if (t.growth >= t.matureGrowth) this.tracked.splice(i, 1);
    }
  }
}
