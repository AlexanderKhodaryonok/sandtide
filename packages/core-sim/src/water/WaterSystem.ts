import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import { BlockType, isSolidBlock } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";

export class WaterSystem {
  private readonly nextWater: Uint8Array;
  private readonly maxWater = gridConfig.maxWaterLevel;

  constructor(private readonly grid: VoxelGrid) {
    this.nextWater = new Uint8Array(grid.totalCells);
  }

  /** Water cannot pass through the cell: it holds a block or a building. */
  private isBlocked(idx: number): boolean {
    return isSolidBlock(this.grid.blockType[idx] as BlockType) || this.grid.buildingId[idx] !== NO_BUILDING;
  }

  public step(): void {
    const { width, depth, height, waterLevel, seaMask } = this.grid;
    this.nextWater.set(waterLevel);

    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        if (seaMask[this.grid.getFlatIndex(x, z)] === 1) {
          const seaIdx = this.grid.getIndex(x, 0, z);
          if (!this.isBlocked(seaIdx)) {
            this.nextWater[seaIdx] = this.maxWater;
          }
        }
      }
    }

    for (let y = height - 1; y >= 0; y--) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          const idx = this.grid.getIndex(x, y, z);
          const w = waterLevel[idx];
          if (w === 0 || this.isBlocked(idx)) continue;

          if (y > 0) {
            const downIdx = this.grid.getIndex(x, y - 1, z);
            if (!this.isBlocked(downIdx) && this.nextWater[downIdx] < this.maxWater) {
              const space = this.maxWater - this.nextWater[downIdx];
              const transfer = Math.min(w, space);
              this.nextWater[idx] -= transfer;
              this.nextWater[downIdx] += transfer;
              continue;
            }
          }

          if (this.nextWater[idx] > 1) {
            this.spreadHorizontally(x, y, z, idx);
          }
        }
      }
    }

    waterLevel.set(this.nextWater);
    this.grid.clearSubmergedTrails();
    this.processErosion();
  }

  private spreadHorizontally(x: number, y: number, z: number, idx: number): void {
    const dirs: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < dirs.length; i++) {
      if (this.nextWater[idx] <= 1) break;
      const nx = x + dirs[i][0];
      const nz = z + dirs[i][1];
      if (!this.grid.isInBounds(nx, y, nz)) continue;

      const nIdx = this.grid.getIndex(nx, y, nz);
      if (this.isBlocked(nIdx)) continue;

      if (this.nextWater[idx] - this.nextWater[nIdx] >= 2) {
        this.nextWater[idx] -= 1;
        this.nextWater[nIdx] += 1;
      }
    }
  }

  private processErosion(): void {
    const { width, depth, height, blockType, waterLevel, erosionProgress } = this.grid;
    const erosionLimit = materialsConfig["1"].erosionTicks;

    for (let y = 0; y < height; y++) {
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          const idx = this.grid.getIndex(x, y, z);
          if ((blockType[idx] as BlockType) !== BlockType.DrySand) continue;

          if (this.hasAdjacentWater(x, y, z, waterLevel)) {
            erosionProgress[idx] += 1;
            if (erosionProgress[idx] >= erosionLimit) {
              this.grid.setBlock(x, y, z, BlockType.Air);
            }
          }
        }
      }
    }
  }

  private hasAdjacentWater(x: number, y: number, z: number, waterLevel: Uint8Array): boolean {
    const dirs: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let i = 0; i < dirs.length; i++) {
      const nx = x + dirs[i][0];
      const nz = z + dirs[i][1];
      if (this.grid.isInBounds(nx, y, nz)) {
        if (waterLevel[this.grid.getIndex(nx, y, nz)] > 0) return true;
      }
    }
    return false;
  }
}
