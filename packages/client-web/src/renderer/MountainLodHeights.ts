import type { MountainHeightField } from "./MountainHeightField";

// 17-tap binomial low-pass (radius 8 full-res nodes = 2 logical cells). Every LOD
// samples this same surface, so terraces are wide enough for the 1-cell LOD grid
// to follow their contours without sawtooth facets while all distances match.
const KERNEL = new Float32Array([
  1 / 65536, 16 / 65536, 120 / 65536, 560 / 65536,
  1820 / 65536, 4368 / 65536, 8008 / 65536, 11440 / 65536,
  12870 / 65536, 11440 / 65536, 8008 / 65536, 4368 / 65536,
  1820 / 65536, 560 / 65536, 120 / 65536, 16 / 65536, 1 / 65536
]);
const KERNEL_RADIUS = 8;

function clampIndex(value: number, max: number): number {
  return value < 0 ? 0 : value > max ? max : value;
}

/**
 * Smoothed render height field shared by every mountain LOD and by surface
 * sampling (props, camera, roads). Geometry switches LOD on top of this same
 * surface, so visible teeth/shape changes between distances disappear without
 * changing triangle budgets.
 */
export class MountainLodHeights {
  private cols = 0;
  private rows = 0;
  /** Full-resolution low-passed heights used as the rendered mountain surface. */
  public surfaceHeights = new Float32Array(0);
  private temp = new Float32Array(0);

  public rebuild(field: MountainHeightField): void {
    this.cols = field.cols;
    this.rows = field.rows;
    const count = field.cols * field.rows;
    this.surfaceHeights = new Float32Array(count);
    this.temp = new Float32Array(count);
    this.horizontalRect(field, 0, field.cols - 1, 0, field.rows - 1);
    this.verticalRect(0, field.cols - 1, 0, field.rows - 1);
  }

  public updateRect(
    field: MountainHeightField,
    ix0: number,
    ix1: number,
    iz0: number,
    iz1: number
  ): void {
    if (field.cols !== this.cols || field.rows !== this.rows) {
      this.rebuild(field);
      return;
    }
    const cols = field.cols;
    const rows = field.rows;
    const x0 = Math.max(0, ix0);
    const x1 = Math.min(cols - 1, ix1);
    const z0 = Math.max(0, iz0);
    const z1 = Math.min(rows - 1, iz1);
    if (x0 > x1 || z0 > z1) return;
    // Horizontal pass changes where the filter footprint reaches the edit;
    // vertical pass then spreads that change by another KERNEL_RADIUS.
    const tx0 = Math.max(0, x0 - KERNEL_RADIUS);
    const tx1 = Math.min(cols - 1, x1 + KERNEL_RADIUS);
    this.horizontalRect(field, tx0, tx1, z0, z1);
    const rz0 = Math.max(0, z0 - KERNEL_RADIUS);
    const rz1 = Math.min(rows - 1, z1 + KERNEL_RADIUS);
    this.verticalRect(tx0, tx1, rz0, rz1);
  }

  /** Height of the shared rendered surface at a full-field node. */
  public getHeight(
    field: MountainHeightField,
    fieldIx: number,
    fieldIz: number
  ): number {
    if (field.cols !== this.cols || field.rows !== this.rows) {
      return field.heights[fieldIz * field.cols + fieldIx];
    }
    return this.surfaceHeights[fieldIz * this.cols + fieldIx];
  }

  private horizontalRect(
    field: MountainHeightField,
    x0: number,
    x1: number,
    z0: number,
    z1: number
  ): void {
    const cols = field.cols;
    const heights = field.heights;
    const temp = this.temp;
    for (let z = z0; z <= z1; z++) {
      const row = z * cols;
      for (let x = x0; x <= x1; x++) {
        let sum = 0;
        for (let d = -KERNEL_RADIUS; d <= KERNEL_RADIUS; d++) {
          sum += heights[row + clampIndex(x + d, cols - 1)] * KERNEL[d + KERNEL_RADIUS];
        }
        temp[row + x] = sum;
      }
    }
  }

  private verticalRect(
    x0: number,
    x1: number,
    z0: number,
    z1: number
  ): void {
    const cols = this.cols;
    const rows = this.rows;
    const temp = this.temp;
    const surface = this.surfaceHeights;
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        let sum = 0;
        for (let d = -KERNEL_RADIUS; d <= KERNEL_RADIUS; d++) {
          const row = clampIndex(z + d, rows - 1) * cols;
          sum += temp[row + x] * KERNEL[d + KERNEL_RADIUS];
        }
        surface[z * cols + x] = sum;
      }
    }
  }
}
