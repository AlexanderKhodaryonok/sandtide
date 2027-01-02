// Shared 32 x 32 logical-cell chunk grid helpers for heightmap overlays.
// Chunks are aligned to the world grid: chunk (cx, cz) owns cells
// [cx * CHUNK_SIZE, (cx + 1) * CHUNK_SIZE - 1] on both horizontal axes.
// Currently exported for planned dirty-chunk updates; TerrainMesh is static.

export const CHUNK_SIZE = 32;
/**
 * Overlay changes near a chunk border can affect neighbouring chunk geometry
 * (borders/normals), so mark a band of neighbouring chunks as well.
 */
export const TERRAIN_CHUNK_MARGIN = 12;

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function parseChunkKey(key: string): [number, number] {
  const comma = key.indexOf(",");
  return [
    Number(key.slice(0, comma)),
    Number(key.slice(comma + 1))
  ];
}

export function chunkColumns(width: number): number {
  return Math.ceil(width / CHUNK_SIZE);
}

export function chunkRows(depth: number): number {
  return Math.ceil(depth / CHUNK_SIZE);
}

/** Adds every chunk that a change at cell (x, z) can affect within `margin` cells. */
export function markChunkForCell(
  dirty: Set<string>,
  x: number,
  z: number,
  width: number,
  depth: number,
  margin: number
): void {
  const cols = chunkColumns(width);
  const rows = chunkRows(depth);
  const cx0 = Math.max(0, Math.floor((x - margin) / CHUNK_SIZE));
  const cx1 = Math.min(cols - 1, Math.floor((x + margin) / CHUNK_SIZE));
  const cz0 = Math.max(0, Math.floor((z - margin) / CHUNK_SIZE));
  const cz1 = Math.min(rows - 1, Math.floor((z + margin) / CHUNK_SIZE));
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      dirty.add(chunkKey(cx, cz));
    }
  }
}

export interface CellRect {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

export function chunkCellRect(
  cx: number,
  cz: number,
  width: number,
  depth: number
): CellRect {
  return {
    x0: cx * CHUNK_SIZE,
    x1: Math.min(width - 1, (cx + 1) * CHUNK_SIZE - 1),
    z0: cz * CHUNK_SIZE,
    z1: Math.min(depth - 1, (cz + 1) * CHUNK_SIZE - 1)
  };
}

export function markChunkRect(
  dirty: Set<string>,
  rect: CellRect,
  width: number,
  depth: number
): void {
  markChunkForCell(dirty, rect.x0, rect.z0, width, depth, 0);
  markChunkForCell(dirty, rect.x1, rect.z1, width, depth, 0);
}
