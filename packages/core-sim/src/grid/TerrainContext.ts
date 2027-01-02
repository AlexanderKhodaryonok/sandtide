import terrainConfig from "../../../shared-data/terrain.json";
import unitsConfig from "../../../shared-data/units.json";
import { SeededRandom } from "../math/SeededRandom";
import { computeCoastDistance as computeSeaDistance } from "../utils/CoastDistance";
import { BlockType } from "./BlockType";
import { VoxelGrid } from "./VoxelGrid";

export { DEG_TO_RAD, FULL_TURN, clamp } from "../utils/TerrainMath";
export type { GridPoint } from "../utils/TerrainMath";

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

export const GROUND_Y = 1;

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
  return computeSeaDistance(grid.width, grid.depth, grid.seaMask);
}
