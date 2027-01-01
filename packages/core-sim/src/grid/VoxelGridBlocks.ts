import { BlockType, isClimbableBlock, isSlopeOrCliffBlock, isSolidBlock } from "./BlockType";
import { PropType, isBlockingProp, isConstructionBlockingProp, isTreeProp } from "./PropType";
import { NO_BUILDING, VoxelGridBase } from "./VoxelGridBase";

/** Block physics over the stored grid: placement rules, damage, column gravity and walkability. */
export class VoxelGridBlocks extends VoxelGridBase {
  public setBlock(x: number, y: number, z: number, type: BlockType): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    if (this.fieldMask[this.getIndex(x, y, z)] !== 0) return false;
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
    // Mountain rock is permanent island terrain: it cannot be dug out or replaced.
    if (isSlopeOrCliffBlock(previousType) && type !== previousType) return false;
    if (this.propType[idx] !== 0 && type !== BlockType.Air) return false;
    if (previousType === BlockType.DrySand && type !== BlockType.DrySand) this.drySandCountValue--;
    if (previousType !== BlockType.DrySand && type === BlockType.DrySand) this.drySandCountValue++;
    if (previousType !== type) this.terrainChanges++;
    this.blockType[idx] = type;
    this.erosionProgress[idx] = 0;

    if (isSolidBlock(type)) {
      this.waterLevel[idx] = 0;
    }
    this.obstacleChanges++;

    this.blockHp[idx] = this.maxHpOf(type);

    if (type === BlockType.Air) {
      this.applyColumnGravity(x, y + 1, z);
    }
    this.sanitizePropColumn(x, z);
    return true;
  }

  public applyColumnGravity(x: number, startY: number, z: number): number {
    let collapsedCount = 0;
    for (let y = startY; y < this.height; y++) {
      const idx = this.getIndex(x, y, z);
      const current = this.blockType[idx] as BlockType;
      if (current === BlockType.Air || isSlopeOrCliffBlock(current)) continue;

      const belowIdx = this.getIndex(x, y - 1, z);
      if (!isSolidBlock(this.blockType[belowIdx] as BlockType)) {
        const above = idx + this.width * this.depth;
        if (above < this.totalCells && this.buildingId[above] !== NO_BUILDING) {
          continue;
        }
        if (current === BlockType.DrySand) this.drySandCountValue--;
        this.blockType[idx] = BlockType.Air;
        this.terrainChanges++;
        this.blockHp[idx] = 0;
        this.erosionProgress[idx] = 0;
        collapsedCount++;
      }
    }
    if (collapsedCount > 0) this.obstacleChanges++;
    this.sanitizePropColumn(x, z);
    return collapsedCount;
  }

  /** Hook for the surface layer: drops props whose supporting block or free cell disappeared. */
  protected sanitizePropColumn(_x: number, _z: number): void {
    // Blocks alone carry no props; VoxelGrid overrides this.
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
    if (isSlopeOrCliffBlock(this.blockType[idx] as BlockType)) return false;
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
  public isCellVacant(x: number, y: number, z: number, ignoreTrees = false): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    const prop = this.propType[idx] as PropType;
    const propBlocked =
      isConstructionBlockingProp(prop) && !(ignoreTrees && isTreeProp(prop));
    return (
      this.blockType[idx] === BlockType.Air &&
      this.waterLevel[idx] === 0 &&
      this.buildingId[idx] === NO_BUILDING &&
      this.fieldMask[idx] === 0 &&
      !propBlocked
    );
  }

  public isStandable(x: number, y: number, z: number, ignoreTrees = false): boolean {
    if (y < 1 || !this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (isSolidBlock(this.blockType[idx] as BlockType)) return false;
    if (this.buildingId[idx] !== NO_BUILDING) return false;
    const prop = this.propType[idx] as PropType;
    if (isBlockingProp(prop) && !(ignoreTrees && isTreeProp(prop))) return false;
    const support = this.blockType[this.getIndex(x, y - 1, z)] as BlockType;
    return support !== BlockType.CliffRock && isSolidBlock(support);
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
    if (
      this.blockType[this.getIndex(fromX, fromY - 1, fromZ)] === BlockType.CliffRock ||
      this.blockType[this.getIndex(toX, toY - 1, toZ)] === BlockType.CliffRock
    ) {
      return false;
    }
    if (dy === 0) return true;

    const upperX = dy > 0 ? toX : fromX;
    const upperY = dy > 0 ? toY : fromY;
    const upperZ = dy > 0 ? toZ : fromZ;
    const support = this.blockType[this.getIndex(upperX, upperY - 1, upperZ)] as BlockType;
    return isClimbableBlock(support);
  }
}
