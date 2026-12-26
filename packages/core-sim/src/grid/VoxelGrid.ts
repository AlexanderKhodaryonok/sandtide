import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import { BlockType, isSolidBlock } from "./BlockType";

export class VoxelGrid {
  public readonly width: number = gridConfig.width;
  public readonly depth: number = gridConfig.depth;
  public readonly height: number = gridConfig.height;
  public readonly totalCells: number;

  public readonly blockType: Uint8Array;
  public readonly blockHp: Uint8Array;
  public readonly waterLevel: Uint8Array;
  public readonly erosionProgress: Uint8Array;
  public readonly seaMask: Uint8Array;

  constructor() {
    this.totalCells = this.width * this.depth * this.height;
    this.blockType = new Uint8Array(this.totalCells);
    this.blockHp = new Uint8Array(this.totalCells);
    this.waterLevel = new Uint8Array(this.totalCells);
    this.erosionProgress = new Uint8Array(this.totalCells);
    this.seaMask = new Uint8Array(this.width * this.depth);
  }

  public isInBounds(x: number, y: number, z: number): boolean {
    return (
      x >= 0 && x < this.width &&
      y >= 0 && y < this.height &&
      z >= 0 && z < this.depth
    );
  }

  public getIndex(x: number, y: number, z: number): number {
    return x + z * this.width + y * (this.width * this.depth);
  }

  public getFlatIndex(x: number, z: number): number {
    return x + z * this.width;
  }

  public setBlock(x: number, y: number, z: number, type: BlockType): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    if (type !== BlockType.Air && this.seaMask[this.getFlatIndex(x, z)] === 1 && y === 0) {
      return false;
    }
    if (type !== BlockType.Air && y > 0) {
      const belowIdx = this.getIndex(x, y - 1, z);
      if (!isSolidBlock(this.blockType[belowIdx] as BlockType)) {
        return false;
      }
    }

    const idx = this.getIndex(x, y, z);
    this.blockType[idx] = type;
    this.erosionProgress[idx] = 0;

    if (isSolidBlock(type)) {
      this.waterLevel[idx] = 0;
    }

    const key = String(type) as keyof typeof materialsConfig;
    this.blockHp[idx] = materialsConfig[key]?.maxHp ?? 0;

    if (type === BlockType.Air) {
      this.applyColumnGravity(x, y + 1, z);
    }
    return true;
  }

  public applyColumnGravity(x: number, startY: number, z: number): number {
    let collapsedCount = 0;
    for (let y = startY; y < this.height; y++) {
      const idx = this.getIndex(x, y, z);
      const current = this.blockType[idx] as BlockType;
      if (current === BlockType.Air) continue;

      const belowIdx = this.getIndex(x, y - 1, z);
      if (!isSolidBlock(this.blockType[belowIdx] as BlockType)) {
        this.blockType[idx] = BlockType.Air;
        this.blockHp[idx] = 0;
        this.erosionProgress[idx] = 0;
        collapsedCount++;
      }
    }
    return collapsedCount;
  }
}
