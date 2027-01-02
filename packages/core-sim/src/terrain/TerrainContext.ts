import terrainConfig from "../../../shared-data/terrain.json";
import unitsConfig from "../../../shared-data/units.json";
import { SeededRandom } from "../math/SeededRandom";
import { computeCoastDistance } from "../utils/CoastDistance";
import type { StartPad } from "./TerrainSpecs";

export interface TerrainExclusion {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Mutable generation context; only the generator sees it, the result is immutable. */
export interface TerrainContext {
  readonly width: number;
  readonly depth: number;
  readonly seaLevel: number;
  readonly elevation: Uint8Array;
  readonly surface: Uint8Array;
  readonly seaMask: Uint8Array;
  readonly rng: SeededRandom;
  readonly centerX: number;
  readonly centerZ: number;
  readonly radius: number;
  readonly used: Uint8Array;
  readonly reserved: Uint8Array;
  readonly mountainBuffer: Uint8Array;
  readonly clearing: Uint8Array;
  readonly coastDistance: Int16Array;
  readonly exclusions: readonly TerrainExclusion[];
  readonly startPads: readonly StartPad[];
}

export function createTerrainContext(
  width: number,
  depth: number,
  seaLevel: number,
  elevation: Uint8Array,
  surface: Uint8Array,
  seaMask: Uint8Array,
  rng: SeededRandom,
  centerX: number,
  centerZ: number,
  radius: number
): TerrainContext {
  const cfg = terrainConfig.exclusions;
  const exclusions: TerrainExclusion[] = [
    { x: centerX, z: centerZ, radius: radius * cfg.centerRadiusRatio },
    {
      x: unitsConfig.testUnitSpawn.x, z: unitsConfig.testUnitSpawn.z,
      radius: cfg.spawnRadiusCells
    },
    { x: unitsConfig.squadRally.x, z: unitsConfig.squadRally.z, radius: cfg.spawnRadiusCells }
  ];
  const startPads: StartPad[] = [];
  for (let i = 0; i < exclusions.length; i++) {
    startPads.push({
      x: exclusions[i].x, z: exclusions[i].z, radius: exclusions[i].radius
    });
  }
  const flatSize = width * depth;
  return {
    width,
    depth,
    seaLevel,
    elevation,
    surface,
    seaMask,
    rng,
    centerX,
    centerZ,
    radius,
    used: new Uint8Array(flatSize),
    reserved: new Uint8Array(flatSize),
    mountainBuffer: new Uint8Array(flatSize),
    clearing: new Uint8Array(flatSize),
    coastDistance: computeCoastDistance(width, depth, seaMask),
    exclusions,
    startPads
  };
}

export function isExcluded(ctx: TerrainContext, x: number, z: number): boolean {
  for (let i = 0; i < ctx.exclusions.length; i++) {
    const e = ctx.exclusions[i];
    const dx = x - e.x;
    const dz = z - e.z;
    if (dx * dx + dz * dz <= e.radius * e.radius) return true;
  }
  return false;
}
