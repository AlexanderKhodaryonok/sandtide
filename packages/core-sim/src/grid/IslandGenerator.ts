import gridConfig from "../../../shared-data/grid.json";
import terrainConfig from "../../../shared-data/terrain.json";
import { SeededRandom } from "../math/SeededRandom";
import { BlockType } from "./BlockType";
import { MountainGenerator } from "./MountainGenerator";
import type { MountainMassifLayout } from "./MountainLayout";
import {
  placeBeachProps, placeBoulders, placeForestTrees, placeOreVeins
} from "./PropPlacer";
import { placeGraniteDeposits } from "./GraniteDepositPlacer";
import { GenerationContext, createGenerationContext } from "./TerrainContext";
import { valueNoise } from "../utils/TerrainNoise";
import { VoxelGrid } from "./VoxelGrid";

/**
 * Builds the whole island deterministically: organic coastline, beach shore and
 * tropical grove. All randomness comes from the supplied SeededRandom.
 */
export class IslandGenerator {
  public static generate(grid: VoxelGrid, rng: SeededRandom): MountainMassifLayout {
    const centerX = grid.width * 0.5 - 0.5;
    const centerZ = grid.depth * 0.5 - 0.5;
    const radius = (gridConfig.island.radiusX + gridConfig.island.radiusZ) * 0.5;
    shapeIsland(grid, centerX, centerZ, rng.nextInt(1, 0x7fffffff));
    const ctx = createGenerationContext(grid, rng, centerX, centerZ, radius);
    markSpawnClearings(ctx);
    fillBiomes(ctx, rng.nextInt(1, 0x7fffffff));
    const mountains = MountainGenerator.generate(ctx, rng.nextInt(1, 0x7fffffff));
    placeOreVeins(ctx);
    placeGraniteDeposits(ctx);
    placeForestTrees(ctx);
    placeBeachProps(ctx);
    placeBoulders(ctx);
    grid.touchTerrain();
    return mountains;
  }
}

function shapeIsland(grid: VoxelGrid, centerX: number, centerZ: number, seed: number): void {
  const cfg = terrainConfig.island;
  const radiusX = gridConfig.island.radiusX;
  const radiusZ = gridConfig.island.radiusZ;
  const maxWater = gridConfig.maxWaterLevel;
  for (let z = 0; z < grid.depth; z++) {
    for (let x = 0; x < grid.width; x++) {
      const dx = (x - centerX) / radiusX;
      const dz = (z - centerZ) / radiusZ;
      const angle = Math.atan2(dz, dx);
      const bay =
        Math.cos(angle * cfg.bayFrequency + cfg.bayPhase) * cfg.bayAmplitude +
        Math.sin(angle * cfg.bayHarmonic) * cfg.baySecondaryAmplitude;
      const noise = valueNoise(x * cfg.coastNoiseScale, z * cfg.coastNoiseScale, seed) - 0.5;
      const dist = Math.sqrt(dx * dx + dz * dz) + bay + noise * cfg.coastNoiseAmplitude;
      const flat = grid.getFlatIndex(x, z);
      if (dist <= 1.0) {
        grid.seaMask[flat] = 0;
      } else {
        grid.seaMask[flat] = 1;
        grid.waterLevel[grid.getIndex(x, 0, z)] = maxWater;
      }
    }
  }
}

function markSpawnClearings(ctx: GenerationContext): void {
  for (let i = 1; i < ctx.exclusions.length; i++) {
    const e = ctx.exclusions[i];
    const r = Math.ceil(e.radius);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > e.radius * e.radius) continue;
        const x = Math.round(e.x) + dx;
        const z = Math.round(e.z) + dz;
        if (x < 0 || z < 0 || x >= ctx.grid.width || z >= ctx.grid.depth) continue;
        ctx.clearing[ctx.grid.getFlatIndex(x, z)] = 1;
      }
    }
  }
}

function fillBiomes(ctx: GenerationContext, seed: number): void {
  const grid = ctx.grid;
  const cfg = terrainConfig;
  const beachSeed = seed + 211;
  const baseBeach = Math.max(
    cfg.beach.minWidthCells, Math.round(ctx.radius * cfg.beach.widthRatio)
  );

  for (let z = 0; z < grid.depth; z++) {
    for (let x = 0; x < grid.width; x++) {
      const flat = grid.getFlatIndex(x, z);
      if (grid.seaMask[flat] === 1) continue;

      const jitter = (valueNoise(x * cfg.beach.widthNoiseScale, z * cfg.beach.widthNoiseScale, beachSeed) - 0.5) *
        cfg.beach.widthJitterCells * 2;
      const grove = ctx.clearing[flat] !== 0 || ctx.coastDistance[flat] > baseBeach + jitter;
      if (grove) {
        grid.setGeneratedBlock(x, 0, z, BlockType.WetSand);
        grid.setGeneratedBlock(x, cfg.grove.grassTopY, z, BlockType.GrassSoil);
      } else {
        const wet = ctx.coastDistance[flat] <= cfg.beach.wetBandCells;
        grid.setGeneratedBlock(x, 0, z, wet ? BlockType.WetSand : BlockType.DrySand);
      }
    }
  }
}
