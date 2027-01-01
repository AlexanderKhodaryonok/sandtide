import terrainConfig from "../../../shared-data/terrain.json";
import { BlockType } from "./BlockType";
import { PropType } from "./PropType";
import {
  FULL_TURN, GenerationContext, GridPoint, clamp, isExcluded
} from "./TerrainContext";
import { VoxelGrid } from "./VoxelGrid";

export function randomIslandPoint(ctx: GenerationContext): GridPoint {
  const angle = ctx.rng.next() * FULL_TURN;
  const dist = ctx.radius * Math.sqrt(ctx.rng.next());
  return {
    x: Math.round(ctx.centerX + Math.cos(angle) * dist),
    z: Math.round(ctx.centerZ + Math.sin(angle) * dist)
  };
}

function hasUsedWithin(ctx: GenerationContext, x: number, z: number, spacingSq: number): boolean {
  const grid = ctx.grid;
  const reach = Math.ceil(Math.sqrt(spacingSq));
  for (let dz = -reach; dz <= reach; dz++) {
    const nz = z + dz;
    if (nz < 0 || nz >= grid.depth) continue;
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dz * dz >= spacingSq) continue;
      const nx = x + dx;
      if (nx < 0 || nx >= grid.width) continue;
      if (ctx.used[grid.getFlatIndex(nx, nz)] !== 0) return true;
    }
  }
  return false;
}

export function findStandableY(grid: VoxelGrid, x: number, z: number): number {
  for (let y = grid.height - 1; y >= 1; y--) {
    if (grid.isStandable(x, y, z)) return y;
  }
  return -1;
}

export function groundBlockAt(grid: VoxelGrid, x: number, y: number, z: number): BlockType {
  return grid.blockType[grid.getIndex(x, y - 1, z)] as BlockType;
}

function scatterProps(
  ctx: GenerationContext,
  type: PropType,
  hp: number,
  count: number,
  attempts: number,
  spacingCells: number,
  minCoastCells: number,
  avoidMountainBuffer: boolean,
  accept: (ground: BlockType, standY: number) => boolean
): void {
  const grid = ctx.grid;
  const spacingSq = spacingCells * spacingCells;
  let placed = 0;
  for (let attempt = 0; attempt < attempts && placed < count; attempt++) {
    const point = randomIslandPoint(ctx);
    const x = point.x;
    const z = point.z;
    if (x < 1 || z < 1 || x >= grid.width - 1 || z >= grid.depth - 1) continue;
    const flat = grid.getFlatIndex(x, z);
    if (grid.seaMask[flat] !== 0) continue;
    if (ctx.reserved[flat] !== 0) continue;
    if (avoidMountainBuffer && ctx.mountainBuffer[flat] !== 0) continue;
    if (ctx.coastDistance[flat] <= minCoastCells) continue;
    if (isExcluded(ctx, x, z)) continue;
    if (hasUsedWithin(ctx, x, z, spacingSq)) continue;
    const standY = findStandableY(grid, x, z);
    if (standY < 1) continue;
    const ground = groundBlockAt(grid, x, standY, z);
    if (!accept(ground, standY)) continue;
    const growth = type === PropType.PalmTree || type === PropType.ForestTree ? 100 : 0;
    if (!grid.setProp(x, standY, z, type, hp, growth)) continue;
    ctx.used[flat] = 1;
    placed++;
  }
}

/** Sparse palms on the dry part of the beach, away from the landing edge. */
export function placeBeachProps(ctx: GenerationContext): void {
  const cfg = terrainConfig.beach;
  const count = clamp(
    Math.round(ctx.radius * cfg.palmCountPerRadius), cfg.minPalms, cfg.maxPalms
  );
  scatterProps(
    ctx,
    PropType.PalmTree,
    terrainConfig.props.PalmTree.maxHp,
    count,
    count * cfg.palmAttemptsPerProp,
    cfg.palmSpacingCells,
    cfg.palmMinCoastCells,
    false,
    (ground, standY) => ground === BlockType.DrySand && standY === 1
  );
}

/** Dense broadleaf forest across the GrassSoil grove belt. */
export function placeForestTrees(ctx: GenerationContext): void {
  const cfg = terrainConfig.grove;
  const count = clamp(
    Math.round(ctx.radius * cfg.forestCountPerRadius), cfg.minForestTrees, cfg.maxForestTrees
  );
  const groveStandY = cfg.grassTopY + 1;
  scatterProps(
    ctx,
    PropType.ForestTree,
    terrainConfig.props.ForestTree.maxHp,
    count,
    count * cfg.forestAttemptsPerTree,
    cfg.forestSpacingCells,
    0,
    true,
    (ground, standY) => ground === BlockType.GrassSoil && standY === groveStandY
  );
}

/** Dark ore veins embedded in the terraced slope rock, where mines can be cut. */
export function placeOreVeins(ctx: GenerationContext): void {
  const cfg = terrainConfig.oreVeins;
  const count = clamp(
    Math.round(ctx.radius * cfg.countPerRadius), cfg.minVeins, cfg.maxVeins
  );
  scatterProps(
    ctx,
    PropType.OreVein,
    terrainConfig.props.OreVein.maxHp,
    count,
    count * cfg.attemptsPerVein,
    cfg.spacingCells,
    0,
    false,
    (ground, standY) => ground === BlockType.SlopeRock && standY - 1 >= cfg.minTopY
  );
}

/** Boulders scattered across the beach, grove and slope ledges (never the cliffs). */
export function placeBoulders(ctx: GenerationContext): void {
  const cfg = terrainConfig.boulders;
  const count = clamp(
    Math.round(ctx.radius * cfg.countPerRadius), cfg.minBoulders, cfg.maxBoulders
  );
  scatterProps(
    ctx,
    PropType.Boulder,
    terrainConfig.props.Boulder.maxHp,
    count,
    count * cfg.attemptsPerBoulder,
    cfg.spacingCells,
    cfg.minCoastCells,
    false,
    (ground) =>
      ground === BlockType.DrySand ||
      ground === BlockType.GrassSoil ||
      ground === BlockType.SlopeRock
  );
}
