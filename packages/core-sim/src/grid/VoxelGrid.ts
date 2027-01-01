import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import {
  BlockType, isClimbableBlock, isNaturalGround, isSlopeOrCliffBlock, isSolidBlock
} from "./BlockType";
import { getCropRules } from "./PropConfig";
import {
  PropType, isBlockingProp, isConstructionBlockingProp, isCropProp, isTreeProp
} from "./PropType";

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
  /** Surface prop (PropType): 0 none, 1 palm, 2 forest tree, 3 boulder, 4 ore vein, 5 cane crop, 6 granite deposit, 7 wheat crop. */
  public readonly propType: Uint8Array;
  /** Remaining hit points of the prop standing in the cell, 0 without a prop. */
  public readonly propHp: Uint8Array;
  /** Tree and crop growth, 0..100; 100 is mature, 0 for props that do not grow. */
  public readonly propGrowth: Uint8Array;
  /** Bumped whenever a prop is added, damaged or removed. */
  private propChanges: number = 0;
  /** Growing prop cells waiting for the growth system to pick them up. */
  private readonly newGrowingProps: number[] = [];
  /** Cells reserved by circular cane and wheat fields; passable for walkers, closed to construction. */
  public readonly fieldMask: Uint8Array;
  /** Bumped whenever any cell's block type changes, for renderers that rebuild cached meshes. */
  private terrainChanges: number = 0;
  /** Bumped whenever blocks, props, buildings or water may have changed road obstacles. */
  private obstacleChanges: number = 0;
  private drySandCountValue: number = 0;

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
    this.propType = new Uint8Array(this.totalCells);
    this.propHp = new Uint8Array(this.totalCells);
    this.propGrowth = new Uint8Array(this.totalCells);
    this.fieldMask = new Uint8Array(this.totalCells);
  }

  public get obstacleVersion(): number {
    return this.obstacleChanges;
  }

  /** Lets systems that edit walkability or water directly notify road validation. */
  public touchObstacles(): void {
    this.obstacleChanges++;
  }

  public get propVersion(): number {
    return this.propChanges;
  }

  public get terrainVersion(): number {
    return this.terrainChanges;
  }

  /** Lets systems that edit blockType directly (e.g. sluice toggles) notify renderers. */
  public touchTerrain(): void {
    this.terrainChanges++;
  }

  public isInBounds(x: number, y: number, z: number): boolean {
    return (
      x >= 0 && x < this.width &&
      y >= 0 && y < this.height &&
      z >= 0 && z < this.depth
    );
  }

  /**
   * Fast generator-only write: bypasses support checks, gravity and column
   * sanitisation. The generator rebuilds the whole grid from scratch and calls
   * touchTerrain() once when done.
   */
  public setGeneratedBlock(x: number, y: number, z: number, type: BlockType): void {
    if (!this.isInBounds(x, y, z)) return;
    const idx = this.getIndex(x, y, z);
    const previous = this.blockType[idx] as BlockType;
    if (previous === type) return;
    if (previous === BlockType.DrySand) this.drySandCountValue--;
    if (type === BlockType.DrySand) this.drySandCountValue++;
    this.blockType[idx] = type;
    const key = String(type) as keyof typeof materialsConfig;
    this.blockHp[idx] = materialsConfig[key]?.maxHp ?? 0;
    this.erosionProgress[idx] = 0;
    if (isSolidBlock(type)) this.waterLevel[idx] = 0;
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

    const key = String(type) as keyof typeof materialsConfig;
    this.blockHp[idx] = materialsConfig[key]?.maxHp ?? 0;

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

  /** Whether the cell belongs to a circular cane field. */
  public hasFieldCell(x: number, y: number, z: number): boolean {
    if (!this.isInBounds(x, y, z)) return false;
    return this.fieldMask[this.getIndex(x, y, z)] !== 0;
  }

  /** Reserves a free cell for a cane field; bumps obstacle version for roads. */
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
  private sanitizePropColumn(x: number, z: number): void {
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
