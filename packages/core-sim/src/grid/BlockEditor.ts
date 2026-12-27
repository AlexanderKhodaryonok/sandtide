import { BlockType, isSlopeOrCliffBlock, isSolidBlock } from "./BlockType";
import { NO_BUILDING, VoxelGrid } from "./VoxelGrid";

export enum BlockDamageCause {
  Wave = 0,
  Explosion = 1
}

export interface BlockDestroyedEvent {
  readonly type: "BLOCK_DESTROYED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cause: BlockDamageCause;
}

export interface BlockCollapsedEvent {
  readonly type: "BLOCK_COLLAPSED";
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly cause: BlockDamageCause;
}

export type GridBlockEvent = BlockDestroyedEvent | BlockCollapsedEvent;

/**
 * Applies damage to blocks and turns whatever the grid's column gravity removes into
 * typed events. The simulation is the only caller that drains the queue.
 */
export class BlockEditor {
  private readonly events: GridBlockEvent[] = [];

  constructor(private readonly grid: VoxelGrid) {}

  /** Damages one block. Returns true when the hit destroyed it. */
  public damageBlock(x: number, y: number, z: number, amount: number, cause: BlockDamageCause): boolean {
    if (y < 1 || !this.grid.isInBounds(x, y, z) || amount <= 0) return false;
    const grid = this.grid;
    const idx = grid.getIndex(x, y, z);
    if (!isSolidBlock(grid.blockType[idx] as BlockType)) return false;
    if (isSlopeOrCliffBlock(grid.blockType[idx] as BlockType)) return false;
    if (this.protectsBlock(idx, y)) return false;
    if (grid.blockHp[idx] > amount) {
      grid.blockHp[idx] -= amount;
      return false;
    }

    const before = this.snapshotColumn(x, z);
    const destroyed = grid.damageBlock(x, y, z, amount);
    if (destroyed) this.collectChanges(x, z, before, new Set<number>([idx]), cause);
    return destroyed;
  }

  /** Destroys a block outright (used by the sluice wave for dry sand). */
  public destroyBlock(x: number, y: number, z: number, cause: BlockDamageCause): boolean {
    return this.damageBlock(x, y, z, 255, cause);
  }

  /**
   * Damages every solid block whose cell centre lies within radiusCells of (cx, cy, cz).
   * Columns are compared before and after so collapsed blocks are reported separately
   * from the ones the blast destroyed directly.
   */
  public applyExplosion(
    cx: number, cy: number, cz: number, radiusCells: number, damage: number,
    cause: BlockDamageCause = BlockDamageCause.Explosion
  ): void {
    const grid = this.grid;
    const r2 = radiusCells * radiusCells + 1e-9;
    const reach = Math.ceil(radiusCells);
    const targets: number[] = [];
    const columns = new Set<number>();

    for (let y = Math.max(1, cy - reach); y <= Math.min(grid.height - 1, cy + reach); y++) {
      for (let z = Math.max(0, cz - reach); z <= Math.min(grid.depth - 1, cz + reach); z++) {
        for (let x = Math.max(0, cx - reach); x <= Math.min(grid.width - 1, cx + reach); x++) {
          const dx = x - cx;
          const dy = y - cy;
          const dz = z - cz;
          if (dx * dx + dy * dy + dz * dz > r2) continue;
          const idx = grid.getIndex(x, y, z);
          if (!isSolidBlock(grid.blockType[idx] as BlockType)) continue;
          if (isSlopeOrCliffBlock(grid.blockType[idx] as BlockType)) continue;
          if (this.protectsBlock(idx, y)) continue;
          targets.push(idx);
          columns.add(grid.getFlatIndex(x, z));
        }
      }
    }
    if (targets.length === 0) return;

    const before = new Map<number, Uint8Array>();
    const sortedColumns = Array.from(columns).sort((a, b) => a - b);
    for (let i = 0; i < sortedColumns.length; i++) {
      const flat = sortedColumns[i];
      before.set(flat, this.snapshotColumn(flat % grid.width, (flat / grid.width) | 0));
    }

    const destroyedDirectly = new Set<number>();
    for (let i = 0; i < targets.length; i++) {
      const idx = targets[i];
      if (grid.blockHp[idx] <= damage) destroyedDirectly.add(idx);
    }
    for (let i = 0; i < targets.length; i++) {
      const idx = targets[i];
      grid.damageBlock(grid.getX(idx), grid.getY(idx), grid.getZ(idx), damage);
    }

    for (let i = 0; i < sortedColumns.length; i++) {
      const flat = sortedColumns[i];
      const columnBefore = before.get(flat);
      if (columnBefore !== undefined) {
        this.collectChanges(
          flat % grid.width, (flat / grid.width) | 0, columnBefore, destroyedDirectly, cause
        );
      }
    }
  }

  public drainEvents(): GridBlockEvent[] {
    const drained = this.events.slice();
    this.events.length = 0;
    return drained;
  }

  /** A block holding up a building stays put. */
  private protectsBlock(idx: number, _y: number): boolean {
    const grid = this.grid;
    if (grid.buildingId[idx] !== NO_BUILDING) return true;
    const above = idx + grid.width * grid.depth;
    if (above >= grid.totalCells) return false;
    return grid.buildingId[above] !== NO_BUILDING;
  }

  private snapshotColumn(x: number, z: number): Uint8Array {
    const snapshot = new Uint8Array(this.grid.height);
    for (let y = 0; y < this.grid.height; y++) {
      snapshot[y] = this.grid.blockType[this.grid.getIndex(x, y, z)];
    }
    return snapshot;
  }

  private collectChanges(
    x: number, z: number, before: Uint8Array, targeted: Set<number>, cause: BlockDamageCause
  ): void {
    const grid = this.grid;
    for (let y = 0; y < grid.height; y++) {
      if (!isSolidBlock(before[y] as BlockType)) continue;
      const idx = grid.getIndex(x, y, z);
      if (isSolidBlock(grid.blockType[idx] as BlockType)) continue;
      if (targeted.has(idx)) {
        this.events.push({ type: "BLOCK_DESTROYED", x, y, z, cause });
      } else {
        this.events.push({ type: "BLOCK_COLLAPSED", x, y, z, cause });
      }
    }
  }
}
