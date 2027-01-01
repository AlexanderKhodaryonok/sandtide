import terrainConfig from "../../../shared-data/terrain.json";
import unitsConfig from "../../../shared-data/units.json";
import { SeededRandom } from "../math/SeededRandom";
import { BlockType } from "./BlockType";
import { VoxelGrid } from "./VoxelGrid";

export interface GridPoint {
  readonly x: number;
  readonly z: number;
}

export interface Exclusion {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface GenerationContext {
  readonly grid: VoxelGrid;
  readonly rng: SeededRandom;
  readonly centerX: number;
  readonly centerZ: number;
  readonly radius: number;
  /** Flat cells already occupied by a prop, for spacing during placement. */
  readonly used: Uint8Array;
  /** Flat cells reserved for paths (canyons) where no props may grow. */
  readonly reserved: Uint8Array;
  /** Land cells next to mountain rock where tall vegetation must not grow. */
  readonly mountainBuffer: Uint8Array;
  /** Flat cells flattened to grove ground so units and squads always have a clear spawn. */
  readonly clearing: Uint8Array;
  readonly coastDistance: Int16Array;
  readonly exclusions: Exclusion[];
}

export const DEG_TO_RAD = Math.PI / 180;
export const FULL_TURN = Math.PI * 2;
export const GROUND_Y = 1;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function createGenerationContext(
  grid: VoxelGrid, rng: SeededRandom, centerX: number, centerZ: number, radius: number
): GenerationContext {
  const cfg = terrainConfig.exclusions;
  const exclusions: Exclusion[] = [
    { x: centerX, z: centerZ, radius: radius * cfg.centerRadiusRatio },
    {
      x: unitsConfig.testUnitSpawn.x, z: unitsConfig.testUnitSpawn.z,
      radius: cfg.spawnRadiusCells
    },
    { x: unitsConfig.squadRally.x, z: unitsConfig.squadRally.z, radius: cfg.spawnRadiusCells }
  ];
  return {
    grid,
    rng,
    centerX,
    centerZ,
    radius,
    used: new Uint8Array(grid.width * grid.depth),
    reserved: new Uint8Array(grid.width * grid.depth),
    mountainBuffer: new Uint8Array(grid.width * grid.depth),
    clearing: new Uint8Array(grid.width * grid.depth),
    coastDistance: computeCoastDistance(grid),
    exclusions
  };
}

export function isExcluded(ctx: GenerationContext, x: number, z: number): boolean {
  for (let i = 0; i < ctx.exclusions.length; i++) {
    const e = ctx.exclusions[i];
    const dx = x - e.x;
    const dz = z - e.z;
    if (dx * dx + dz * dz <= e.radius * e.radius) return true;
  }
  return false;
}

/** Top solid block of a column, or null when the column is empty. */
export function columnTopBlock(grid: VoxelGrid, x: number, z: number): BlockType | null {
  for (let y = grid.height - 1; y >= 0; y--) {
    const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
    if (type !== BlockType.Air) return type;
  }
  return null;
}

/** Manhattan distance in cells from every flat cell to the nearest sea cell (0 on sea). */
export function computeCoastDistance(grid: VoxelGrid): Int16Array {
  const flatSize = grid.width * grid.depth;
  const dist = new Int16Array(flatSize).fill(-1);
  const queue = new Int32Array(flatSize);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < flatSize; i++) {
    if (grid.seaMask[i] === 1) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const flat = queue[head++];
    const x = flat % grid.width;
    const z = (flat / grid.width) | 0;
    const next = dist[flat] + 1;
    if (x > 0) tail = enqueueCoast(dist, queue, tail, flat - 1, next);
    if (x + 1 < grid.width) tail = enqueueCoast(dist, queue, tail, flat + 1, next);
    if (z > 0) tail = enqueueCoast(dist, queue, tail, flat - grid.width, next);
    if (z + 1 < grid.depth) tail = enqueueCoast(dist, queue, tail, flat + grid.width, next);
  }
  return dist;
}

function enqueueCoast(
  dist: Int16Array, queue: Int32Array, tail: number, flat: number, value: number
): number {
  if (flat < 0 || flat >= dist.length || dist[flat] !== -1) return tail;
  dist[flat] = value;
  queue[tail] = flat;
  return tail + 1;
}
