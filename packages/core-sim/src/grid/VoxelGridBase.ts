import gridConfig from "../../../shared-data/grid.json";
import materialsConfig from "../../../shared-data/materials.json";
import { BlockType, isSolidBlock } from "./BlockType";

/** Value of buildingId in a cell no building stands in. */
export const NO_BUILDING = -1;

/**
 * Geometry, typed-array storage and change counters of the voxel grid. The layers above
 * add block physics (VoxelGridBlocks) and the surface layer of props and farm fields
 * (VoxelGrid); callers only ever use the concrete VoxelGrid, so the split stays invisible.
 */
export class VoxelGridBase {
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
  /** Cells reserved by circular cane and wheat fields; passable for walkers, closed to construction. */
  public readonly fieldMask: Uint8Array;
  /** Bumped whenever any cell's block type changes, for renderers that rebuild cached meshes. */
  protected terrainChanges: number = 0;
  /** Bumped whenever blocks, props, buildings or water may have changed road obstacles. */
  protected obstacleChanges: number = 0;
  protected drySandCountValue: number = 0;

  public get drySandCount(): number {
    return this.drySandCountValue;
  }

  public get obstacleVersion(): number {
    return this.obstacleChanges;
  }

  /** Lets systems that edit walkability or water directly notify road validation. */
  public touchObstacles(): void {
    this.obstacleChanges++;
  }

  public get terrainVersion(): number {
    return this.terrainChanges;
  }

  /** Lets systems that edit blockType directly (e.g. sluice toggles) notify renderers. */
  public touchTerrain(): void {
    this.terrainChanges++;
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

  public isInBounds(x: number, y: number, z: number): boolean {
    return (
      x >= 0 && x < this.width &&
      y >= 0 && y < this.height &&
      z >= 0 && z < this.depth
    );
  }

  /** Hit points a block of this type starts with, from materials.json. */
  protected maxHpOf(type: BlockType): number {
    const key = String(type) as keyof typeof materialsConfig;
    return materialsConfig[key]?.maxHp ?? 0;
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
    this.blockHp[idx] = this.maxHpOf(type);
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
}
