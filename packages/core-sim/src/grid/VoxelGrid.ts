import { BlockType, isNaturalGround, isSolidBlock } from "./BlockType";
import { getCropRules } from "./PropConfig";
import { PropType, isBlockingProp, isCropProp, isTreeProp } from "./PropType";
import { NO_BUILDING } from "./VoxelGridBase";
import { VoxelGridBlocks } from "./VoxelGridBlocks";

export { NO_BUILDING } from "./VoxelGridBase";

/**
 * The island's voxel grid: blocks with their physics (VoxelGridBlocks) plus the surface
 * layer of props and the fields that farms reserve around them.
 */
export class VoxelGrid extends VoxelGridBlocks {
  /** Bumped whenever a prop is added, damaged or removed. */
  private propChanges: number = 0;
  /** Growing prop cells waiting for the growth system to pick them up. */
  private readonly newGrowingProps: number[] = [];

  public get propVersion(): number {
    return this.propChanges;
  }

  /** Removes all tree props in a column (used when roads or buildings take the cells). */
  public clearTreeColumn(x: number, z: number): boolean {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return false;
    let cleared = false;
    for (let y = 1; y < this.height; y++) {
      const idx = this.getIndex(x, y, z);
      if (isTreeProp(this.propType[idx] as PropType)) {
        if (this.clearPropIndex(idx)) cleared = true;
      }
    }
    return cleared;
  }

  /** Prop standing in the cell, PropType.None when there is none or the cell is out of bounds. */
  public getPropType(x: number, y: number, z: number): PropType {
    if (!this.isInBounds(x, y, z)) return PropType.None;
    return this.propType[this.getIndex(x, y, z)] as PropType;
  }

  public hasProp(x: number, y: number, z: number): boolean {
    return this.getPropType(x, y, z) !== PropType.None;
  }

  /** Whether the cell belongs to a circular farm field. */
  public hasFieldCell(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return this.fieldMask[this.getIndex(x, y, z)] !== 0;
  }

  /** Reserves a free cell for a farm field; bumps obstacle version for roads. */
  public reserveFieldCell(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.fieldMask[idx] !== 0) return false;
    this.fieldMask[idx] = 1;
    this.obstacleChanges++;
    return true;
  }

  /** Releases a field cell on farm demolition. */
  public clearFieldCell(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.fieldMask[idx] === 0) return false;
    this.fieldMask[idx] = 0;
    this.obstacleChanges++;
    return true;
  }

  /** Whether a prop blocks walkers (tree or boulder); crops and markers do not. */
  public hasBlockingProp(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return isBlockingProp(this.propType[this.getIndex(x, y, z)] as PropType);
  }

  /** Current growth 0..100 of the prop in the cell, 0 when absent. */
  public getPropGrowth(x: number, y: number, z: number): number {
    if (!this.isInBounds(x, y, z)) return 0;
    return this.propGrowth[this.getIndex(x, y, z)];
  }

  /** Updates tree growth without touching hit points or blocking; bumps propVersion on change. */
  public setPropGrowth(x: number, y: number, z: number, growth: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.propType[idx] === PropType.None) return false;
    const next = Math.max(0, Math.min(100, Math.floor(growth)));
    if (this.propGrowth[idx] === next) return false;
    this.propGrowth[idx] = next;
    this.propChanges++;
    return true;
  }

  /** Places a prop in a free standable cell; false when the cell cannot hold one. */
  public setProp(
    x: number, y: number, z: number, type: PropType, hp: number, growth?: number
  ): boolean {
    if (type === PropType.None) return this.clearProp(x, y, z);
    if (hp < 1 || !this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.propType[idx] !== PropType.None) return false;
    if (!this.isStandable(x, y, z)) return false;
    if (this.waterLevel[idx] !== 0 || this.blockType[idx] !== BlockType.Air) return false;
    const support = this.blockType[this.getIndex(x, y - 1, z)] as BlockType;
    if (type === PropType.OreVein && support !== BlockType.SlopeRock) return false;
    if (type === PropType.GraniteDeposit && !isNaturalGround(support)) return false;
    const cropRules = getCropRules(type);
    if (cropRules !== null && support !== BlockType.GrassSoil) return false;
    this.propType[idx] = type;
    this.propHp[idx] = Math.max(1, Math.min(255, Math.floor(hp)));
    const defaultGrowth =
      type === PropType.PalmTree || type === PropType.ForestTree ? 100 :
      cropRules !== null ? cropRules.minGrowth : 0;
    const value = growth === undefined ? defaultGrowth : growth;
    this.propGrowth[idx] = Math.max(0, Math.min(100, Math.floor(value)));
    const growing = type === PropType.PalmTree || type === PropType.ForestTree ||
      cropRules !== null;
    if (growing && this.propGrowth[idx] > 0 && this.propGrowth[idx] < 100) {
      this.newGrowingProps.push(idx);
    }
    this.propChanges++;
    this.obstacleChanges++;
    return true;
  }

  /** Hands newly placed growing props to the growth system once. */
  public takeNewGrowingProps(): number[] {
    if (this.newGrowingProps.length === 0) return [];
    const fresh = this.newGrowingProps.slice();
    this.newGrowingProps.length = 0;
    return fresh;
  }

  /** Removes the prop in the cell, leaving the cell free to walk through. */
  public clearProp(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return this.clearPropIndex(this.getIndex(x, y, z));
  }

  /** Damages a prop; true when its hit points ran out and the cell was cleared. */
  public damageProp(x: number, y: number, z: number, amount: number): boolean {
    if (amount <= 0 || !this.isInBounds(x, y, z)) return false;
    const idx = this.getIndex(x, y, z);
    if (this.propType[idx] === PropType.None) return false;
    if (this.propHp[idx] > amount) {
      this.propHp[idx] -= amount;
      this.propChanges++;
      return false;
    }
    this.clearPropIndex(idx);
    return true;
  }

  private clearPropIndex(idx: number): boolean {
    if (this.propType[idx] === PropType.None) return false;
    this.propType[idx] = PropType.None;
    this.propHp[idx] = 0;
    this.propGrowth[idx] = 0;
    this.propChanges++;
    this.obstacleChanges++;
    return true;
  }

  /** Drops props whose supporting block or free cell disappeared. */
  protected sanitizePropColumn(x: number, z: number): void {
    for (let y = 1; y < this.height; y++) {
      const idx = this.getIndex(x, y, z);
      const prop = this.propType[idx] as PropType;
      if (prop === PropType.None) continue;
      const support = this.blockType[this.getIndex(x, y - 1, z)] as BlockType;
      const specialSupport =
        prop === PropType.OreVein ? support === BlockType.SlopeRock :
        prop === PropType.GraniteDeposit ? isNaturalGround(support) :
        isCropProp(prop) ? support === BlockType.GrassSoil : true;
      const supported =
        this.blockType[idx] === BlockType.Air &&
        this.buildingId[idx] === NO_BUILDING &&
        this.waterLevel[idx] === 0 &&
        support !== BlockType.CliffRock &&
        isSolidBlock(support) &&
        specialSupport;
      if (!supported) this.clearPropIndex(idx);
    }
  }
}
