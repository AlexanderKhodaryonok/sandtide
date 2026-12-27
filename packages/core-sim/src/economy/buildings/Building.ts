import { VoxelGrid } from "../../grid/VoxelGrid";
import { RESOURCE_COUNT, ResourceType } from "../resources/Resources";
import { BuildingDef, BuildingType, getBuildingDef } from "./BuildingDef";

/**
 * A building on the island: a size×size footprint of cells on one level, with buffers
 * of goods. Its stats come from shared-data/economy.json (see BuildingDef).
 */
export abstract class Building {
  public readonly def: BuildingDef;

  constructor(
    public readonly id: number,
    public readonly type: BuildingType,
    /** Corner of the footprint nearest the grid origin. */
    public readonly x: number,
    /** Level of the cells the building occupies: the ones a unit would stand in. */
    public readonly y: number,
    public readonly z: number
  ) {
    this.def = getBuildingDef(type);
  }

  /** Units of the resource the building gives up: what it has made, or what a warehouse holds. */
  public abstract getGoodsCount(resource: ResourceType): number;
  /** Room left in the buffer goods are brought into, in units. */
  public abstract getReceiveRoom(): number;
  public abstract takeGoods(resource: ResourceType, amount: number): boolean;
  public abstract receiveGoods(resource: ResourceType, amount: number): boolean;
  /**
   * Takes back goods that were taken from the building but not delivered, into the
   * buffer they came from. Never refuses valid goods: a temporary overflow is carried
   * off by the next trips.
   */
  public abstract returnGoods(resource: ResourceType, amount: number): boolean;

  /** Fill of the buffer goods are brought into, 0..1. Zero for a building without one. */
  public getInputFill(): number {
    return this.def.inputStorage > 0 ? 1 - this.getReceiveRoom() / this.def.inputStorage : 0;
  }

  /** Fill of the buffer goods are taken from, 0..1: for a warehouse, how full its storage is. */
  public getOutputFill(): number {
    if (this.def.outputStorage <= 0) return 0;
    let total = 0;
    for (let r = 0; r < RESOURCE_COUNT; r++) total += this.getGoodsCount(r as ResourceType);
    return total / this.def.outputStorage;
  }

  /** Whether a unit standing in the cell is at the building: right beside the footprint, on its level. */
  public isAccessCell(x: number, y: number, z: number): boolean {
    if (y !== this.y) return false;
    const dx = x - this.x;
    const dz = z - this.z;
    const size = this.def.size;
    if (dx < -1 || dx > size || dz < -1 || dz > size) return false;
    return dx < 0 || dx >= size || dz < 0 || dz >= size;
  }

  /** The cells beside the footprint that a unit can stand in, as cell indices in row-major order. */
  public getAccessCells(grid: VoxelGrid): Int32Array {
    const size = this.def.size;
    const cells: number[] = [];
    for (let dz = -1; dz <= size; dz++) {
      for (let dx = -1; dx <= size; dx++) {
        if (dx >= 0 && dx < size && dz >= 0 && dz < size) continue;
        const cx = this.x + dx;
        const cz = this.z + dz;
        if (grid.isStandable(cx, this.y, cz)) cells.push(grid.getIndex(cx, this.y, cz));
      }
    }
    return Int32Array.from(cells);
  }

  /** Advances the building by one tick. */
  public step(): void {}
}
