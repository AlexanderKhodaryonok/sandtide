import gridConfig from "../../../shared-data/grid.json";
import { SeededRandom } from "../math/SeededRandom";
import { HeightmapGrid, SurfaceType } from "./HeightmapGrid";
import { HEIGHTMAP } from "./TerrainConfig";
import { createTerrainContext, TerrainContext } from "./TerrainContext";
import { shapeIsland, markSpawnClearings, fillBiomes } from "./TerrainIsland";
import { generateMountains } from "./MountainGenerator";
import { placeYardDeposits } from "./TerrainObjectFactory";
import {
  placeBeachProps, placeBoulders, placeForestTrees, placeOreVeins
} from "./TerrainObjectPlacer";
import { placeGraniteDeposits } from "./GraniteDepositPlacer";
import { NaturalObjectSpec, TerrainGenerationResult } from "./TerrainSpecs";

/**
 * Deterministic heightmap island generator. Produces the immutable relief and
 * natural-object specs; the legacy voxel simulation does not consume it yet.
 */
export class TerrainGenerator {
  public static generate(seed: number): TerrainGenerationResult {
    const rng = new SeededRandom(seed);
    const width = gridConfig.width;
    const depth = gridConfig.depth;
    const size = width * depth;
    const seaLevel = HEIGHTMAP.seaLevel;
    const elevation = new Uint8Array(size).fill(HEIGHTMAP.seabedElevation);
    const surface = new Uint8Array(size).fill(SurfaceType.Seabed);
    const seaMask = new Uint8Array(size);

    shapeIsland(width, depth, seaMask, rng.nextInt(1, 0x7fffffff));
    const radius = (gridConfig.island.radiusX + gridConfig.island.radiusZ) * 0.5;
    const centerX = width * 0.5 - 0.5;
    const centerZ = depth * 0.5 - 0.5;
    const ctx: TerrainContext = createTerrainContext(
      width, depth, seaLevel, elevation, surface, seaMask,
      rng, centerX, centerZ, radius
    );
    markSpawnClearings(ctx);
    fillBiomes(ctx, rng.nextInt(1, 0x7fffffff));
    const layout = generateMountains(ctx, rng.nextInt(1, 0x7fffffff));

    const objects: NaturalObjectSpec[] = [];
    placeYardDeposits(ctx, layout.sites, objects);
    placeOreVeins(ctx, objects);
    placeGraniteDeposits(ctx, objects);
    placeForestTrees(ctx, objects);
    placeBeachProps(ctx, objects);
    placeBoulders(ctx, objects);

    const heightmap = new HeightmapGrid(
      width, depth, seaLevel, elevation, surface, seaMask
    );
    return {
      heightmap,
      objects,
      yards: layout.sites,
      startPads: ctx.startPads
    };
  }
}
