/**
 * Manhattan distance in cells from every cell to the nearest sea cell (0 on sea).
 * Works directly on flat 2D arrays for both the legacy voxel grid and the heightmap.
 */
export function computeCoastDistance(
  width: number, depth: number, seaMask: Uint8Array
): Int16Array {
  const flatSize = width * depth;
  const dist = new Int16Array(flatSize).fill(-1);
  const queue = new Int32Array(flatSize);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < flatSize; i++) {
    if (seaMask[i] === 1) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const flat = queue[head++];
    const x = flat % width;
    const z = (flat / width) | 0;
    const next = dist[flat] + 1;
    if (x > 0) tail = enqueue(dist, queue, tail, flat - 1, next);
    if (x + 1 < width) tail = enqueue(dist, queue, tail, flat + 1, next);
    if (z > 0) tail = enqueue(dist, queue, tail, flat - width, next);
    if (z + 1 < depth) tail = enqueue(dist, queue, tail, flat + width, next);
  }
  return dist;
}

function enqueue(
  dist: Int16Array, queue: Int32Array, tail: number, flat: number, value: number
): number {
  if (flat < 0 || flat >= dist.length || dist[flat] !== -1) return tail;
  dist[flat] = value;
  queue[tail] = flat;
  return tail + 1;
}
