import { PropType, VoxelGrid } from "@sandtide/core-sim";

export type ChangedCellCallback = (x: number, z: number) => void;
export type TreePlantedCallback = (x: number, y: number, z: number, type: PropType) => void;
export type TreeRemovedCallback = (
  x: number, y: number, z: number, type: PropType, growth: number
) => void;

/**
 * Detects the cells whose block or prop data changed since the previous
 * sync. core-sim does not emit events for every mutation (water erosion, gravity,
 * player placement, prop growth/damage), so the renderer keeps compact byte
 * snapshots and diffs them word-wise whenever the grid version is bumped.
 */
export class GridChangeTracker {
  private readonly blockSnapshot: Uint8Array;
  private readonly propSnapshot: Uint8Array;
  private readonly propHpSnapshot: Uint8Array;
  private readonly propGrowthSnapshot: Uint8Array;
  private readonly blockWords: BigUint64Array | null;
  private readonly blockSnapshotWords: BigUint64Array | null;
  private readonly propWords: BigUint64Array | null;
  private readonly propSnapshotWords: BigUint64Array | null;
  private readonly propHpWords: BigUint64Array | null;
  private readonly propHpSnapshotWords: BigUint64Array | null;
  private readonly propGrowthWords: BigUint64Array | null;
  private readonly propGrowthSnapshotWords: BigUint64Array | null;
  private lastTerrainVersion: number;
  private lastPropVersion: number;
  private readonly width: number;
  private readonly plane: number;

  constructor(private readonly grid: VoxelGrid) {
    const total = grid.totalCells;
    this.width = grid.width;
    this.plane = grid.width * grid.depth;
    this.blockSnapshot = new Uint8Array(total);
    this.propSnapshot = new Uint8Array(total);
    this.propHpSnapshot = new Uint8Array(total);
    this.propGrowthSnapshot = new Uint8Array(total);
    this.blockSnapshot.set(grid.blockType);
    this.propSnapshot.set(grid.propType);
    this.propHpSnapshot.set(grid.propHp);
    this.propGrowthSnapshot.set(grid.propGrowth);
    const words = total >>> 3;
    const aligned = (view: Uint8Array): boolean =>
      (view.byteOffset & 7) === 0 && (view.byteLength & 7) === 0 && words > 0;
    const view = (array: Uint8Array): BigUint64Array | null =>
      aligned(array) ? new BigUint64Array(array.buffer, array.byteOffset, words) : null;
    this.blockWords = view(grid.blockType);
    this.blockSnapshotWords = view(this.blockSnapshot);
    this.propWords = view(grid.propType);
    this.propSnapshotWords = view(this.propSnapshot);
    this.propHpWords = view(grid.propHp);
    this.propHpSnapshotWords = view(this.propHpSnapshot);
    this.propGrowthWords = view(grid.propGrowth);
    this.propGrowthSnapshotWords = view(this.propGrowthSnapshot);
    this.lastTerrainVersion = grid.terrainVersion;
    this.lastPropVersion = grid.propVersion;
  }

  public syncTerrain(onChange: ChangedCellCallback): boolean {
    if (this.grid.terrainVersion === this.lastTerrainVersion) return false;
    this.lastTerrainVersion = this.grid.terrainVersion;
    return this.diff(
      this.grid.blockType, this.blockSnapshot,
      this.blockWords, this.blockSnapshotWords, onChange
    );
  }

  /**
   * Fast path for a player block command: gravity only affects the same column,
   * so comparing that single column avoids scanning the whole island snapshot.
   */
  public syncTerrainColumn(
    grid: VoxelGrid, x: number, z: number, onChange: ChangedCellCallback
  ): boolean {
    this.lastTerrainVersion = grid.terrainVersion;
    if (x < 0 || z < 0 || x >= grid.width || z >= grid.depth) return false;
    let changed = false;
    for (let y = 0; y < grid.height; y++) {
      const idx = grid.getIndex(x, y, z);
      const current = grid.blockType[idx];
      if (this.blockSnapshot[idx] !== current) {
        this.blockSnapshot[idx] = current;
        changed = true;
      }
    }
    if (changed) onChange(x, z);
    return changed;
  }

  public syncProps(
    onChange: ChangedCellCallback,
    onTreePlanted?: TreePlantedCallback,
    onTreeRemoved?: TreeRemovedCallback
  ): boolean {
    if (this.grid.propVersion === this.lastPropVersion) return false;
    this.lastPropVersion = this.grid.propVersion;
    let changed = this.diff(
      this.grid.propType, this.propSnapshot,
      this.propWords, this.propSnapshotWords, onChange,
      (idx, previous, next) => {
        const previousTree = previous === PropType.ForestTree || previous === PropType.PalmTree;
        const nextTree = next === PropType.ForestTree || next === PropType.PalmTree;
        if (!previousTree && !nextTree) return;
        const rem = idx % this.plane;
        const z = (rem / this.width) | 0;
        const x = rem - z * this.width;
        const y = (idx / this.plane) | 0;
        if (
          onTreePlanted !== undefined && previous === PropType.None && nextTree
        ) {
          onTreePlanted(x, y, z, next as PropType);
        } else if (
          onTreeRemoved !== undefined && previousTree && next === PropType.None
        ) {
          onTreeRemoved(x, y, z, previous as PropType, this.propGrowthSnapshot[idx]);
        }
      }
    );
    if (this.diff(
      this.grid.propHp, this.propHpSnapshot,
      this.propHpWords, this.propHpSnapshotWords, onChange
    )) changed = true;
    if (this.diff(
      this.grid.propGrowth, this.propGrowthSnapshot,
      this.propGrowthWords, this.propGrowthSnapshotWords, onChange
    )) changed = true;
    return changed;
  }

  /** Diffs current against snapshot, reports changed cell x/z, then updates the snapshot. */
  private diff(
    current: Uint8Array,
    snapshot: Uint8Array,
    currentWords: BigUint64Array | null,
    snapshotWords: BigUint64Array | null,
    onChange: ChangedCellCallback,
    onValueChanged?: (idx: number, previous: number, next: number) => void
  ): boolean {
    let changed = false;
    const len = current.length;
    const width = this.width;
    const plane = this.plane;
    const report = (idx: number, previous: number, next: number): void => {
      changed = true;
      snapshot[idx] = next;
      if (onValueChanged !== undefined) onValueChanged(idx, previous, next);
      const rem = idx % plane;
      const z = (rem / width) | 0;
      const x = rem - z * width;
      onChange(x, z);
    };

    if (currentWords !== null && snapshotWords !== null) {
      const wordCount = currentWords.length;
      for (let w = 0; w < wordCount; w++) {
        if (currentWords[w] === snapshotWords[w]) continue;
        const base = w << 3;
        for (let k = 0; k < 8; k++) {
          const idx = base + k;
          if (current[idx] !== snapshot[idx]) {
            report(idx, snapshot[idx], current[idx]);
          }
        }
      }
      for (let idx = wordCount << 3; idx < len; idx++) {
        if (current[idx] !== snapshot[idx]) {
          report(idx, snapshot[idx], current[idx]);
        }
      }
    } else {
      for (let idx = 0; idx < len; idx++) {
        if (current[idx] !== snapshot[idx]) {
          report(idx, snapshot[idx], current[idx]);
        }
      }
    }
    return changed;
  }
}
