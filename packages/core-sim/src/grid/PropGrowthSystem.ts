import gridConfig from "../../../shared-data/grid.json";
import { FORESTRY } from "./PropConfig";
import { PropType } from "./PropType";
import { VoxelGrid } from "./VoxelGrid";

interface Sapling {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly totalTicks: number;
  elapsedTicks: number;
  growth: number;
}

/** Grows planted saplings deterministically from saplingGrowth to matureGrowth. */
export class PropGrowthSystem {
  private readonly saplings: Sapling[] = [];

  constructor(private readonly grid: VoxelGrid) {}

  /** Registers a freshly planted sapling; growth lasts treeGrowSec seconds. */
  public track(x: number, y: number, z: number, treeGrowSec: number): void {
    for (let i = this.saplings.length - 1; i >= 0; i--) {
      const s = this.saplings[i];
      if (s.x === x && s.y === y && s.z === z) this.saplings.splice(i, 1);
    }
    const totalTicks = Math.max(1, Math.round((treeGrowSec * 1000) / gridConfig.economyTickMs));
    const growth = this.grid.getPropGrowth(x, y, z);
    this.saplings.push({ x, y, z, totalTicks, elapsedTicks: 0, growth });
  }

  public get count(): number {
    return this.saplings.length;
  }

  /** Picks up saplings placed directly through VoxelGrid.setProp as well. */
  private adoptNewSaplings(): void {
    const fresh = this.grid.takeNewSaplings();
    for (let i = 0; i < fresh.length; i++) {
      const idx = fresh[i];
      const x = this.grid.getX(idx);
      const y = this.grid.getY(idx);
      const z = this.grid.getZ(idx);
      const type = this.grid.propType[idx] as PropType;
      if (type !== PropType.PalmTree && type !== PropType.ForestTree) continue;
      const growth = this.grid.propGrowth[idx];
      if (growth <= 0 || growth >= FORESTRY.matureGrowth) continue;
      let tracked = false;
      for (let j = 0; j < this.saplings.length; j++) {
        const s = this.saplings[j];
        if (s.x === x && s.y === y && s.z === z) { tracked = true; break; }
      }
      if (tracked) continue;
      const totalTicks = Math.max(
        1, Math.round((FORESTRY.defaultTreeGrowSec * 1000) / gridConfig.economyTickMs)
      );
      this.saplings.push({ x, y, z, totalTicks, elapsedTicks: 0, growth });
    }
  }

  /** Advances all tracked saplings by one economy tick. */
  public step(): void {
    this.adoptNewSaplings();
    const mature = FORESTRY.matureGrowth;
    const span = mature - FORESTRY.saplingGrowth;
    for (let i = this.saplings.length - 1; i >= 0; i--) {
      const s = this.saplings[i];
      const type = this.grid.getPropType(s.x, s.y, s.z);
      if (type !== PropType.PalmTree && type !== PropType.ForestTree) {
        this.saplings.splice(i, 1);
        continue;
      }
      if (s.elapsedTicks < s.totalTicks) s.elapsedTicks++;
      const next = Math.min(
        mature,
        FORESTRY.saplingGrowth + Math.floor((span * s.elapsedTicks) / s.totalTicks)
      );
      if (next !== s.growth) {
        this.grid.setPropGrowth(s.x, s.y, s.z, next);
        s.growth = next;
      }
      if (s.growth >= mature) this.saplings.splice(i, 1);
    }
  }
}
