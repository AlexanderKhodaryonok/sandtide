/** Squared distance from a cell to a rectangular footprint. */
export function distanceSqToRect(
  x: number, z: number, bx: number, bz: number, width: number, depth: number
): number {
  const maxX = bx + width - 1;
  const maxZ = bz + depth - 1;
  const dx = x < bx ? bx - x : x > maxX ? x - maxX : 0;
  const dz = z < bz ? bz - z : z > maxZ ? z - maxZ : 0;
  return dx * dx + dz * dz;
}

/** Squared distance between two rectangular footprints. */
export function distanceSqBetweenFootprints(
  ax: number, az: number, aw: number, ad: number,
  bx: number, bz: number, bw: number, bd: number
): number {
  const aMaxX = ax + aw - 1;
  const aMaxZ = az + ad - 1;
  const bMaxX = bx + bw - 1;
  const bMaxZ = bz + bd - 1;
  const dx = aMaxX < bx ? bx - aMaxX : bMaxX < ax ? ax - bMaxX : 0;
  const dz = aMaxZ < bz ? bz - aMaxZ : bMaxZ < az ? az - bMaxZ : 0;
  return dx * dx + dz * dz;
}

/** Visits every cell within radius of a footprint in deterministic z/x order. */
export function forEachRectCell(
  gridWidth: number, gridDepth: number,
  bx: number, bz: number, width: number, depth: number, radius: number,
  visit: (x: number, z: number, distanceSq: number) => void
): void {
  const minX = Math.max(0, bx - radius);
  const maxX = Math.min(gridWidth - 1, bx + width - 1 + radius);
  const minZ = Math.max(0, bz - radius);
  const maxZ = Math.min(gridDepth - 1, bz + depth - 1 + radius);
  const radiusSq = radius * radius;
  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      const distanceSq = distanceSqToRect(x, z, bx, bz, width, depth);
      if (distanceSq <= radiusSq) visit(x, z, distanceSq);
    }
  }
}

/** Clamps a cell list to a grid-sized array of flat indices. */
export function footprintCells(
  width: number, depth: number, x: number, z: number, fw: number, fd: number
): number[] {
  const cells: number[] = [];
  for (let dz = 0; dz < fd; dz++) {
    for (let dx = 0; dx < fw; dx++) {
      const cx = x + dx;
      const cz = z + dz;
      if (cx < 0 || cz < 0 || cx >= width || cz >= depth) continue;
      cells.push(cx + cz * width);
    }
  }
  return cells;
}

/** Unique flat indices of a cell list, dropping out-of-bounds duplicates. */
export function cellsToFlatIndices(
  world: { inBounds(x: number, z: number): boolean; flatIndex(x: number, z: number): number },
  cells: readonly { x: number; z: number }[]
): number[] {
  const flats: number[] = [];
  for (let i = 0; i < cells.length; i++) {
    if (!world.inBounds(cells[i].x, cells[i].z)) continue;
    const flat = world.flatIndex(cells[i].x, cells[i].z);
    if (flats.indexOf(flat) < 0) flats.push(flat);
  }
  return flats;
}
