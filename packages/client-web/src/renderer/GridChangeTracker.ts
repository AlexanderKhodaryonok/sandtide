import { VoxelGrid } from "@sandtide/core-sim";

export type ChangedCellCallback = (x: number, z: number) => void;

/**
 * Detects the cells whose block, prop or trail data changed since the previous
 * sync. core-sim does not emit events for every mutation (water erosion, gravity,
 * player placement), so the renderer keeps a compact byte snapshot and diffs it
 * word-wise whenever the corresponding grid version is bumped.
 */
export class GridChangeTracker {
  private readonly blockSnapshot: Uint8Array;
  private readonly propSnapshot: Uint8Array;
  private readonly trailSnapshot: Uint8Array;
  private readonly blockWords: BigUint64Array | null;
  private readonly blockSnapshotWords: BigUint64Array | null;
  private readonly propWords: BigUint64Array | null;
  private readonly propSnapshotWords: BigUint64Array | null;
  private readonly trailWords: BigUint64Array | null;
  private readonly trailSnapshotWords: BigUint64Array | null;
  private lastTerrainVersion: number;
  private lastPropVersion: number;
  private lastTrailVersion: number;
  private readonly width: number;
  private readonly plane: number;

  constructor(private readonly grid: VoxelGrid) {
    const total = grid.totalCells;
    this.width = grid.width;
    this.plane = grid.width * grid.depth;
    this.blockSnapshot = new Uint8Array(total);
    this.propSnapshot = new Uint8Array(total);
    this.trailSnapshot = new Uint8Array(total);
    this.blockSnapshot.set(grid.blockType);
    this.propSnapshot.set(grid.propType);
    this.trailSnapshot.set(grid.trailMask);
    const words = total >>> 3;
    const aligned = (view: Uint8Array): boolean =>
      (view.byteOffset & 7) === 0 && (view.byteLength & 7) === 0 && words > 0;
    this.blockWords = aligned(grid.blockType)
      ? new BigUint64Array(grid.blockType.buffer, grid.blockType.byteOffset, words) : null;
    this.blockSnapshotWords = aligned(this.blockSnapshot)
      ? new BigUint64Array(this.blockSnapshot.buffer, this.blockSnapshot.byteOffset, words) : null;
    this.propWords = aligned(grid.propType)
      ? new BigUint64Array(grid.propType.buffer, grid.propType.byteOffset, words) : null;
    this.propSnapshotWords = aligned(this.propSnapshot)
      ? new BigUint64Array(this.propSnapshot.buffer, this.propSnapshot.byteOffset, words) : null;
    this.trailWords = aligned(grid.trailMask)
      ? new BigUint64Array(grid.trailMask.buffer, grid.trailMask.byteOffset, words) : null;
    this.trailSnapshotWords = aligned(this.trailSnapshot)
      ? new BigUint64Array(this.trailSnapshot.buffer, this.trailSnapshot.byteOffset, words) : null;
    this.lastTerrainVersion = grid.terrainVersion;
    this.lastPropVersion = grid.propVersion;
    this.lastTrailVersion = grid.trailVersion;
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

  public syncProps(onChange: ChangedCellCallback): boolean {
    if (this.grid.propVersion === this.lastPropVersion) return false;
    this.lastPropVersion = this.grid.propVersion;
    return this.diff(
      this.grid.propType, this.propSnapshot,
      this.propWords, this.propSnapshotWords, onChange
    );
  }

  public syncTrails(onChange: ChangedCellCallback): boolean {
    if (this.grid.trailVersion === this.lastTrailVersion) return false;
    this.lastTrailVersion = this.grid.trailVersion;
    return this.diff(
      this.grid.trailMask, this.trailSnapshot,
      this.trailWords, this.trailSnapshotWords, onChange
    );
  }

  /** Fast path for a single SET_TRAIL cell during a brush stroke. */
  public syncTrailCell(
    grid: VoxelGrid, x: number, y: number, z: number, onChange: ChangedCellCallback
  ): boolean {
    this.lastTrailVersion = grid.trailVersion;
    if (!grid.isInBounds(x, y, z)) return false;
    const idx = grid.getIndex(x, y, z);
    const current = grid.trailMask[idx];
    if (this.trailSnapshot[idx] === current) return false;
    this.trailSnapshot[idx] = current;
    onChange(x, z);
    return true;
  }

  /** Diffs current against snapshot, reports changed cell x/z, then updates the snapshot. */
  private diff(
    current: Uint8Array,
    snapshot: Uint8Array,
    currentWords: BigUint64Array | null,
    snapshotWords: BigUint64Array | null,
    onChange: ChangedCellCallback
  ): boolean {
    let changed = false;
    const len = current.length;
    const width = this.width;
    const plane = this.plane;
    const report = (idx: number): void => {
      changed = true;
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
            snapshot[idx] = current[idx];
            report(idx);
          }
        }
      }
      for (let idx = wordCount << 3; idx < len; idx++) {
        if (current[idx] !== snapshot[idx]) {
          snapshot[idx] = current[idx];
          report(idx);
        }
      }
    } else {
      for (let idx = 0; idx < len; idx++) {
        if (current[idx] !== snapshot[idx]) {
          snapshot[idx] = current[idx];
          report(idx);
        }
      }
    }
    return changed;
  }
}
