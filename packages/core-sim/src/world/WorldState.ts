import { HeightmapGrid, SurfaceType } from "../terrain/HeightmapGrid";
import { TerrainQuery } from "../terrain/TerrainQuery";

export const NO_ENTITY = -1;

function fillIds(size: number): Int32Array {
  const result = new Int32Array(size);
  result.fill(NO_ENTITY);
  return result;
}

/**
 * Heightmap world state: owns the immutable relief plus flat 2D occupancy masks.
 * All cell arrays are indexed by x + z * width; no mask stores a vertical axis.
 */
export class WorldState {
  public readonly grid: HeightmapGrid;
  public readonly terrain: TerrainQuery;
  public readonly width: number;
  public readonly depth: number;
  public readonly totalCells: number;
  public readonly buildingId: Int32Array;
  public readonly objectId: Int32Array;
  public readonly fieldOwner: Int32Array;
  public readonly fieldMask: Uint8Array;
  public readonly roadMask: Uint8Array;
  public readonly accessOwner: Int32Array;
  private stateVersion = 0;

  constructor(grid: HeightmapGrid) {
    this.grid = grid;
    this.terrain = new TerrainQuery(grid);
    this.width = grid.width;
    this.depth = grid.depth;
    this.totalCells = grid.totalCells;
    this.buildingId = fillIds(grid.totalCells);
    this.objectId = fillIds(grid.totalCells);
    this.fieldOwner = fillIds(grid.totalCells);
    this.fieldMask = new Uint8Array(grid.totalCells);
    this.roadMask = new Uint8Array(grid.totalCells);
    this.accessOwner = fillIds(grid.totalCells);
  }

  public get version(): number {
    return this.stateVersion;
  }

  public inBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < this.width && z < this.depth;
  }

  public flatIndex(x: number, z: number): number {
    return x + z * this.width;
  }

  public xOf(flat: number): number {
    return flat % this.width;
  }

  public zOf(flat: number): number {
    return (flat / this.width) | 0;
  }

  public isSeaFlat(flat: number): boolean {
    return flat >= 0 && flat < this.totalCells && this.grid.seaMask[flat] === 1;
  }

  public isLandFlat(flat: number): boolean {
    return flat >= 0 && flat < this.totalCells && this.grid.seaMask[flat] === 0;
  }

  public surfaceFlat(flat: number): SurfaceType {
    return this.grid.surface[flat] as SurfaceType;
  }

  public elevationFlat(flat: number): number {
    return this.grid.elevation[flat];
  }

  public isFieldCell(flat: number): boolean {
    return flat >= 0 && flat < this.totalCells && this.fieldMask[flat] !== 0;
  }
  public isValidFlat(flat: number): boolean {
    return flat >= 0 && flat < this.totalCells;
  }

  private cellsValid(cells: readonly number[] | Int32Array): boolean {
    for (let i = 0; i < cells.length; i++) {
      if (!this.isValidFlat(cells[i])) return false;
    }
    return true;
  }

  public reserveBuildingCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.grid.seaMask[flat] !== 0) return false;
      if (
        this.buildingId[flat] !== NO_ENTITY ||
        this.objectId[flat] !== NO_ENTITY ||
        this.fieldMask[flat] !== 0 ||
        this.roadMask[flat] !== 0 ||
        this.accessOwner[flat] !== NO_ENTITY
      ) return false;
    }
    for (let i = 0; i < cells.length; i++) this.buildingId[cells[i]] = ownerId;
    this.stateVersion++;
    return true;
  }

  public releaseBuildingCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.buildingId[flat] !== ownerId) continue;
      this.buildingId[flat] = NO_ENTITY;
      changed = true;
    }
    if (changed) this.stateVersion++;
    return changed;
  }

  public reserveAccessCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.grid.seaMask[flat] !== 0) return false;
      if (
        this.buildingId[flat] !== NO_ENTITY ||
        this.fieldMask[flat] !== 0 ||
        this.accessOwner[flat] !== NO_ENTITY
      ) return false;
    }
    for (let i = 0; i < cells.length; i++) this.accessOwner[cells[i]] = ownerId;
    this.stateVersion++;
    return true;
  }

  public releaseAccessCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.accessOwner[flat] !== ownerId) continue;
      this.accessOwner[flat] = NO_ENTITY;
      changed = true;
    }
    if (changed) this.stateVersion++;
    return changed;
  }

  public reserveFieldCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.grid.seaMask[flat] !== 0) return false;
      if (
        this.buildingId[flat] !== NO_ENTITY ||
        this.objectId[flat] !== NO_ENTITY ||
        this.fieldMask[flat] !== 0 ||
        this.roadMask[flat] !== 0 ||
        this.accessOwner[flat] !== NO_ENTITY
      ) return false;
    }
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      this.fieldMask[flat] = 1;
      this.fieldOwner[flat] = ownerId;
    }
    this.stateVersion++;
    return true;
  }

  public releaseFieldCells(ownerId: number, cells: readonly number[] | Int32Array): boolean {
    if (ownerId < 0 || !this.cellsValid(cells)) return false;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.fieldOwner[flat] !== ownerId) continue;
      this.fieldMask[flat] = 0;
      this.fieldOwner[flat] = NO_ENTITY;
      changed = true;
    }
    if (changed) this.stateVersion++;
    return changed;
  }

  public reserveObjectCells(objectId: number, cells: readonly number[] | Int32Array): boolean {
    if (objectId < 0 || !this.cellsValid(cells)) return false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.grid.seaMask[flat] !== 0) return false;
      if (
        this.objectId[flat] !== NO_ENTITY ||
        this.buildingId[flat] !== NO_ENTITY ||
        this.fieldMask[flat] !== 0 ||
        this.roadMask[flat] !== 0 ||
        this.accessOwner[flat] !== NO_ENTITY
      ) return false;
    }
    for (let i = 0; i < cells.length; i++) this.objectId[cells[i]] = objectId;
    this.stateVersion++;
    return true;
  }

  public releaseObjectCells(objectId: number, cells: readonly number[] | Int32Array): boolean {
    if (objectId < 0 || !this.cellsValid(cells)) return false;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.objectId[flat] !== objectId) continue;
      this.objectId[flat] = NO_ENTITY;
      changed = true;
    }
    if (changed) this.stateVersion++;
    return changed;
  }

  public reserveRoadCells(cells: readonly number[] | Int32Array): boolean {
    if (!this.cellsValid(cells)) return false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.grid.seaMask[flat] !== 0) return false;
      if (
        this.buildingId[flat] !== NO_ENTITY ||
        this.objectId[flat] !== NO_ENTITY ||
        this.fieldMask[flat] !== 0
      ) return false;
    }
    for (let i = 0; i < cells.length; i++) this.roadMask[cells[i]] = 1;
    this.stateVersion++;
    return true;
  }

  public releaseRoadCells(cells: readonly number[] | Int32Array): boolean {
    if (!this.cellsValid(cells)) return false;
    let changed = false;
    for (let i = 0; i < cells.length; i++) {
      const flat = cells[i];
      if (this.roadMask[flat] === 0) continue;
      this.roadMask[flat] = 0;
      changed = true;
    }
    if (changed) this.stateVersion++;
    return changed;
  }
}
