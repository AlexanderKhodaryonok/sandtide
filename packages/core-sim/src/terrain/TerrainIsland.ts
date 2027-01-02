import gridConfig from "../../../shared-data/grid.json";
import terrainConfig from "../../../shared-data/terrain.json";
import { valueNoise } from "../utils/TerrainNoise";
import { TerrainContext } from "./TerrainContext";
import { SurfaceType } from "./HeightmapGrid";
import { HEIGHTMAP } from "./TerrainConfig";

/** Shapes the organic coastline directly into the sea mask. */
export function shapeIsland(
  width: number, depth: number, seaMask: Uint8Array, seed: number
): void {
  const cfg = terrainConfig.island;
  const centerX = width * 0.5 - 0.5;
  const centerZ = depth * 0.5 - 0.5;
  const radiusX = gridConfig.island.radiusX;
  const radiusZ = gridConfig.island.radiusZ;
  for (let z = 0; z < depth; z++) {
    for (let x = 0; x < width; x++) {
      const dx = (x - centerX) / radiusX;
      const dz = (z - centerZ) / radiusZ;
      const angle = Math.atan2(dz, dx);
      const bay =
        Math.cos(angle * cfg.bayFrequency + cfg.bayPhase) * cfg.bayAmplitude +
        Math.sin(angle * cfg.bayHarmonic) * cfg.baySecondaryAmplitude;
      const noise = valueNoise(x * cfg.coastNoiseScale, z * cfg.coastNoiseScale, seed) - 0.5;
      const dist = Math.sqrt(dx * dx + dz * dz) + bay + noise * cfg.coastNoiseAmplitude;
      seaMask[x + z * width] = dist <= 1.0 ? 0 : 1;
    }
  }
}

/** Flat grove cells around the centre and the unit spawn/rally points. */
export function markSpawnClearings(ctx: TerrainContext): void {
  for (let i = 0; i < ctx.exclusions.length; i++) {
    const e = ctx.exclusions[i];
    const r = Math.ceil(e.radius);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > e.radius * e.radius) continue;
        const x = Math.round(e.x) + dx;
        const z = Math.round(e.z) + dz;
        if (x < 0 || z < 0 || x >= ctx.width || z >= ctx.depth) continue;
        ctx.clearing[x + z * ctx.width] = 1;
      }
    }
  }
}

/** Beach shore around the coast, tropical grove in the interior. */
export function fillBiomes(ctx: TerrainContext, seed: number): void {
  const cfg = terrainConfig;
  const baseBeach = Math.max(
    cfg.beach.minWidthCells, Math.round(ctx.radius * cfg.beach.widthRatio)
  );
  for (let z = 0; z < ctx.depth; z++) {
    for (let x = 0; x < ctx.width; x++) {
      const flat = x + z * ctx.width;
      if (ctx.seaMask[flat] === 1) {
        ctx.surface[flat] = SurfaceType.Seabed;
        ctx.elevation[flat] = HEIGHTMAP.seabedElevation;
        continue;
      }
      const jitter = (valueNoise(
        x * cfg.beach.widthNoiseScale, z * cfg.beach.widthNoiseScale, seed
      ) - 0.5) * cfg.beach.widthJitterCells * 2;
      const grove = ctx.clearing[flat] !== 0 || ctx.coastDistance[flat] > baseBeach + jitter;
      if (grove) {
        ctx.surface[flat] = SurfaceType.Grass;
        ctx.elevation[flat] = HEIGHTMAP.groveElevation;
      } else {
        const wet = ctx.coastDistance[flat] <= cfg.beach.wetBandCells;
        ctx.surface[flat] = wet ? SurfaceType.WetSand : SurfaceType.DrySand;
        ctx.elevation[flat] = HEIGHTMAP.beachElevation;
      }
    }
  }
}
