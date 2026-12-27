import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import { BlockType, isClimbableBlock, isSolidBlock } from "./BlockType";

/** Value of buildingId in a cell no building stands in. */
export const NO_BUILDING = -1;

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
  /** Id of the building that occupies the cell (the cell a unit would stand in), NO_BUILDING elsewhere. */
  public readonly buildingId: Int16Array;
  /** 1 where a sand trail is drawn in that standable cell, 0 elsewhere. */
  public readonly trailMask: Uint8Array;
  /** Bumped whenever the trail mask changes, for renderers that rebuild cached meshes. */
  private trailChanges: number = 0;
  /** Indices carrying a trail, so water only checks real trails. */
  private readonly trailCells: Set<number> = new Set<number>();
  private drySandCountValue: number = 0;

  public get trailCount(): number {
    return this.trailCells.size;
  }

  public get drySandCount(): number {
    return this.drySandCountValue;
  }

  constructor() {
    this.totalCells = this.width * this.depth * this.height;
    this.blockType = new Uint8Array(this.totalCells);
    this.blockHp = new Uint8Array(this.totalCells);
    this.waterLevel = new Uint8Array(this.totalCells);
    this.erosionProgress = new Uint8Array(this.totalCells);
    this.seaMask = new Uint8Array(this.width * this.depth);
    this.buildingId = new Int16Array(this.totalCells).fill(NO_BUILDING);
    this.trailMask = new Uint8Array(this.totalCells);
  }

  public get trailVersion(): number {
    return this.trailChanges;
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

  public getX(index: number): number {
    return index % this.width;
  }

  public getZ(index: number): number {
    return ((index / this.width) | 0) % this.depth;
  }

  public getY(index: number): number {
    return (index / (this.width * this.depth)) | 0;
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
    // A building keeps its ground: nothing goes into its cells and the block it stands on stays.
    if (this.buildingId[idx] !== NO_BUILDING) return false;
    if (type === BlockType.Air && y + 1 < this.height) {
      const aboveIdx = idx + this.width * this.depth;
      if (this.buildingId[aboveIdx] !== NO_BUILDING) return false;
    }

    const previousType = this.blockType[idx] as BlockType;
    if (previousType === BlockType.DrySand && type !== BlockType.DrySand) this.drySandCountValue--;
    if (previousType !== BlockType.DrySand && type === BlockType.DrySand) this.drySandCountValue++;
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
    this.sanitizeTrailColumn(x, z);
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
        const above = idx + this.width * this.depth;
        if (above < this.totalCells && this.buildingId[above] !== NO_BUILDING) {
          continue;
        }
        if (current === BlockType.DrySand) this.drySandCountValue--;
        this.blockType[idx] = BlockType.Air;
        this.blockHp[idx] = 0;
        this.erosionProgress[idx] = 0;
        collapsedCount++;
      }
    }
    this.sanitizeTrailColumn(x, z);
    return collapsedCount;
  }

  /** Solid block at (x, y, z); false outside the grid. */
  public hasSolidBlock(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return isSolidBlock(this.blockType[this.getIndex(x, y, z)] as BlockType);
  }

  /** Subtracts damage from a block's hit points; true when the block was destroyed and removed. */
  public damageBlock(x: number, y: number, z: number, amount: number): boolean {
    if (!this.isInBounds(x, y, z) || y < 1 || amount <= 0) return false;
    const idx = this.getIndex(x, y, z);
    if (!isSolidBlock(this.blockType[idx] as BlockType)) return false;
    if (this.buildingId[idx] !== NO_BUILDING) return false;
    const above = idx + this.width * this.depth;
    if (above < this.totalCells && this.buildingId[above] !== NO_BUILDING) {
      return false;
    }
    if (this.blockHp[idx] > amount) {
      this.blockHp[idx] -= amount;
      return false;
    }
    const removed = this.setBlock(x, y, z, BlockType.Air);
    return removed && !isSolidBlock(this.blockType[idx] as BlockType);
  }

  /** Whether a building may stand in the cell: inside the grid, and holding no block, water or building. */
  public isCellVacant(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    return (
      this.blockType[idx] === BlockType.Air &&
      this.waterLevel[idx] === 0 &&
      this.buildingId[idx] === NO_BUILDING
    );
  }

  public isStandable(x: number, y: number, z: number): boolean {
    if (y < 1 || !this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (isSolidBlock(this.blockType[idx] as BlockType)) return false;
    if (this.buildingId[idx] !== NO_BUILDING) return false;
    return isSolidBlock(this.blockType[this.getIndex(x, y - 1, z)] as BlockType);
  }

  /** Whether the cell carries a usable trail: marked, and not covered by water. */
  public isTrailIndex(index: number): boolean {
    return this.trailMask[index] === 1 && this.waterLevel[index] === 0;
  }

  /** Whether a usable trail lies in the cell at (x, y, z). */
  public hasTrailAt(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return this.isTrailIndex(this.getIndex(x, y, z));
  }

  /** A trail can be drawn in a free, unflooded cell on sand or a driftwood plank. */
  public canPlaceTrail(x: number, y: number, z: number): boolean {
    if (!this.isStandable(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.blockType[idx] !== BlockType.Air || this.waterLevel[idx] !== 0) return false;
    const support = this.blockType[this.getIndex(x, y - 1, z)] as BlockType;
    return support === BlockType.DrySand || support === BlockType.WetSand ||
      support === BlockType.DriftwoodPlank;
  }

  /** Draws or erases a trail. Returns true when the trail state actually changed. */
  public setTrail(x: number, y: number, z: number, on: boolean): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (on) {
      if (!this.canPlaceTrail(x, y, z) || this.trailMask[idx] === 1) return false;
      this.trailMask[idx] = 1;
      this.trailCells.add(idx);
    } else {
      if (this.trailMask[idx] === 0) return false;
      this.trailMask[idx] = 0;
      this.trailCells.delete(idx);
    }
    this.trailChanges++;
    return true;
  }

  /** Erases a trail in the cell, if there is one. */
  public clearTrailAt(x: number, y: number, z: number): boolean { return this.setTrail(x, y, z, false); }

  /** Washes away trails in cells that have just been flooded. */
  public clearSubmergedTrails(): void {
    if (this.trailCells.size === 0) return;
    const flooded: number[] = [];
    for (const idx of this.trailCells) {
      if (this.waterLevel[idx] !== 0) flooded.push(idx);
    }
    for (let i = 0; i < flooded.length; i++) {
      const idx = flooded[i];
      this.trailMask[idx] = 0;
      this.trailCells.delete(idx);
      this.trailChanges++;
    }
  }

  /** Drops trail flags made invalid by a terrain change in the column. */
  private sanitizeTrailColumn(x: number, z: number): void {
    for (let y = 0; y < this.height; y++) {
      const idx = this.getIndex(x, y, z);
      if (this.trailMask[idx] === 0) continue;
      if (this.canPlaceTrail(x, y, z)) continue;
      this.trailMask[idx] = 0;
      this.trailCells.delete(idx);
      this.trailChanges++;
    }
  }

  /** Same-level steps are free; climbing one level needs a climbable support block. */
  public canStep(
    fromX: number, fromY: number, fromZ: number,
    toX: number, toY: number, toZ: number
  ): boolean {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dz = toZ - fromZ;
    if (Math.abs(dx) + Math.abs(dz) !== 1 || Math.abs(dy) > 1) return false;
    if (!this.isStandable(fromX, fromY, fromZ) || !this.isStandable(toX, toY, toZ)) return false;
    if (dy === 0) return true;

    const upperX = dy > 0 ? toX : fromX;
    const upperY = dy > 0 ? toY : fromY;
    const upperZ = dy > 0 ? toZ : fromZ;
    const support = this.blockType[this.getIndex(upperX, upperY - 1, upperZ)] as BlockType;
    return isClimbableBlock(support);
  }
}
