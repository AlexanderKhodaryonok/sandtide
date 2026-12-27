import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import { BlockType, isSolidBlock } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";

export class WaterSystem {
  private readonly nextWater: Uint8Array;
  private readonly maxWater = gridConfig.maxWaterLevel;
  private seaFloor: Int32Array | null = null;
  /** 1 on sea-floor cells that touch land, the only sea cells that can ever pour water somewhere. */
  private coastalSea: Uint8Array | null = null;
  /** Deep-sea floor words (4 cells each) whose every cell stays full and never moves. */
  private staticSeaWords: Uint8Array | null = null;
  private readonly waterWords: Uint32Array;
  /** Highest layer that currently holds any water; renderers skip empty layers above it. */
  private highestWaterYValue: number = 0;

  constructor(private readonly grid: VoxelGrid) {
    this.nextWater = new Uint8Array(grid.totalCells);
    const level = grid.waterLevel;
    this.waterWords = (level.byteOffset & 3) === 0
      ? new Uint32Array(level.buffer, level.byteOffset, level.length >>> 2)
      : new Uint32Array(0);
  }

  public get highestWaterY(): number {
    return this.highestWaterYValue;
  }

  /** Deep-sea floor cells at Y = 0, the endless water sources. */
  private getSeaFloor(): Int32Array {
    if (this.seaFloor === null) {
      const { width, depth, seaMask } = this.grid;
      let count = 0;
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          if (seaMask[this.grid.getFlatIndex(x, z)] === 1) count++;
        }
      }
      const indices = new Int32Array(count);
      const coastal = new Uint8Array(width * depth);
      let k = 0;
      for (let z = 0; z < depth; z++) {
        for (let x = 0; x < width; x++) {
          const flat = this.grid.getFlatIndex(x, z);
          if (seaMask[flat] !== 1) continue;
          indices[k++] = this.grid.getIndex(x, 0, z);
          const touchesLand =
            (x > 0 && seaMask[flat - 1] === 0) ||
            (x + 1 < width && seaMask[flat + 1] === 0) ||
            (z > 0 && seaMask[flat - width] === 0) ||
            (z + 1 < depth && seaMask[flat + width] === 0);
          if (touchesLand) coastal[flat] = 1;
        }
      }
      const staticWords = new Uint8Array((width * depth) >>> 2);
      for (let w = 0; w < staticWords.length; w++) {
        let allStatic = true;
        for (let k = 0; k < 4; k++) {
          const flat = (w << 2) + k;
          if (seaMask[flat] !== 1 || coastal[flat] !== 0) {
            allStatic = false;
            break;
          }
        }
        if (allStatic) staticWords[w] = 1;
      }
      this.seaFloor = indices;
      this.coastalSea = coastal;
      this.staticSeaWords = staticWords;
    }
    return this.seaFloor;
  }

  /** Water cannot pass through the cell: it holds a block or a building. */
  private isBlocked(idx: number): boolean {
    return isSolidBlock(this.grid.blockType[idx] as BlockType) || this.grid.buildingId[idx] !== NO_BUILDING;
  }

  public step(): void {
    const { width, depth, height, waterLevel, seaMask } = this.grid;
    this.nextWater.set(waterLevel);

    const seaFloor = this.getSeaFloor();
    for (let i = 0; i < seaFloor.length; i++) {
      const seaIdx = seaFloor[i];
      if (this.nextWater[seaIdx] !== this.maxWater && !this.isBlocked(seaIdx)) {
        this.nextWater[seaIdx] = this.maxWater;
      }
    }

    const plane = width * depth;
    const words = this.waterWords;
    const staticSeaWords = this.staticSeaWords!;
    const coastalSea = this.coastalSea!;
    for (let y = height - 1; y >= 0; y--) {
      const layerStart = y * plane;
      const layerEnd = layerStart + plane;
      let idx = layerStart;
      while (idx < layerEnd && (idx & 3) !== 0) {
        idx = this.processWaterCell(idx, y, layerStart, plane, waterLevel, coastalSea, seaMask);
      }
      const firstWord = idx >>> 2;
      const lastWord = layerEnd >>> 2;
      if (words.length > 0) {
        for (let w = firstWord; w < lastWord; w++) {
          if (words[w] === 0) {
            idx += 4;
            continue;
          }
          if (y === 0 && staticSeaWords[w] === 1) {
            idx += 4;
            continue;
          }
          const wordStart = w << 2;
          for (let k = 0; k < 4; k++) {
            this.processWaterCell(
              wordStart + k, y, layerStart, plane, waterLevel, coastalSea, seaMask
            );
          }
          idx += 4;
        }
      }
      while (idx < layerEnd) {
        idx = this.processWaterCell(idx, y, layerStart, plane, waterLevel, coastalSea, seaMask);
      }
    }

    waterLevel.set(this.nextWater);
    this.updateHighestWaterY();
    if (this.grid.trailCount > 0) this.grid.clearSubmergedTrails();
    this.processErosion();
  }

  private updateHighestWaterY(): void {
    const words = this.waterWords;
    const layerWords = (this.grid.width * this.grid.depth) >>> 2;
    if (words.length === 0 || layerWords === 0) {
      this.highestWaterYValue = this.grid.height - 1;
      return;
    }
    let y = this.grid.height - 1;
    for (; y >= 1; y--) {
      const start = y * layerWords;
      const end = start + layerWords;
      let found = false;
      for (let w = start; w < end; w++) {
        if (words[w] !== 0) { found = true; break; }
      }
      if (found) break;
    }
    this.highestWaterYValue = y < 0 ? 0 : y;
  }

  /** Flows one water-bearing cell down or sideways; returns the next cell index. */
  private processWaterCell(
    idx: number, y: number, layerStart: number, plane: number,
    waterLevel: Uint8Array, coastalSea: Uint8Array, seaMask: Uint8Array
  ): number {
    const w = waterLevel[idx];
    if (w === 0) return idx + 1;
    // Deep-sea floor cells stay full and only coastal ones can pour onto land.
    if (y === 0 && seaMask[idx] === 1 && coastalSea[idx] === 0) return idx + 1;
    if (this.isBlocked(idx)) return idx + 1;
    const offset = idx - layerStart;
    const x = offset % this.grid.width;
    const z = (offset / this.grid.width) | 0;

    if (y > 0) {
      const downIdx = idx - plane;
      if (!this.isBlocked(downIdx) && this.nextWater[downIdx] < this.maxWater) {
        const space = this.maxWater - this.nextWater[downIdx];
        const transfer = Math.min(w, space);
        this.nextWater[idx] -= transfer;
        this.nextWater[downIdx] += transfer;
        return idx + 1;
      }
    }

    if (this.nextWater[idx] > 1) {
      this.spreadHorizontally(x, y, z, idx);
    }
    return idx + 1;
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
    if (this.grid.drySandCount === 0) return;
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
