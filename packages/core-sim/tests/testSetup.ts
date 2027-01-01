import { BlockType, VoxelGrid } from "../src";

/**
 * Fails fast when a scenario precondition is not met. Not an assertion about the
 * behaviour under test, so it does not count towards the per-case assertion budget.
 */
export function ensure(condition: boolean, what: string): asserts condition {
  if (!condition) throw new Error(`Test setup failed: ${what}`);
}

/** Places a block for a scenario; the grid refusing it means the scenario is wrong. */
export function lay(grid: VoxelGrid, x: number, y: number, z: number, type: BlockType): void {
  ensure(grid.setBlock(x, y, z, type), `setBlock(${x}, ${y}, ${z}, ${BlockType[type]})`);
}
