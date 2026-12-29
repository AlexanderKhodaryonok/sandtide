import terrainConfig from "../../../shared-data/terrain.json";
import { BlockType } from "./BlockType";
import { PropType } from "./PropType";
import {
  FULL_TURN, GenerationContext, GridPoint, clamp, isExcluded
} from "./TerrainContext";
import { valueNoise } from "./TerrainNoise";
import { VoxelGrid } from "./VoxelGrid";
import { findStandableY, groundBlockAt, randomIslandPoint } from "./PropPlacer";

enum DepositKind {
  Flat = 0,
  Rock = 1
}

interface DepositCell {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly flat: number;
}

function matchesDepositGround(kind: DepositKind, ground: BlockType): boolean {
  if (ground === BlockType.GrassSoil || ground === BlockType.DrySand) {
    return kind === DepositKind.Flat;
  }
  return kind === DepositKind.Rock && ground === BlockType.SlopeRock;
}

function buildKindPlan(
  total: number, minFlat: number, minRock: number, flatShare: number
): DepositKind[] {
  const upperFlat = Math.max(0, total - minRock);
  const flatCount = clamp(Math.round(total * flatShare), Math.min(minFlat, total), upperFlat);
  const kinds: DepositKind[] = [];
  for (let i = 0; i < total; i++) {
    kinds.push(i < flatCount ? DepositKind.Flat : DepositKind.Rock);
  }
  return kinds;
}

/** Keeps only the largest 8-connected blob so a deposit never leaves stray stones. */
function largestBlob(grid: VoxelGrid, cells: readonly DepositCell[]): DepositCell[] {
  const byFlat = new Map<number, number>();
  for (let i = 0; i < cells.length; i++) byFlat.set(cells[i].flat, i);
  const visited = new Uint8Array(cells.length);
  const stack: number[] = [];
  let best: number[] = [];

  for (let start = 0; start < cells.length; start++) {
    if (visited[start] !== 0) continue;
    const component: number[] = [];
    visited[start] = 1;
    stack.push(start);
    while (stack.length > 0) {
      const current = stack.pop()!;
      component.push(current);
      const cell = cells[current];
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cell.x + dx;
          const nz = cell.z + dz;
          if (nx < 0 || nz < 0 || nx >= grid.width || nz >= grid.depth) continue;
          const neighbor = byFlat.get(grid.getFlatIndex(nx, nz));
          if (neighbor === undefined || visited[neighbor] !== 0) continue;
          visited[neighbor] = 1;
          stack.push(neighbor);
        }
      }
    }
    if (component.length > best.length) best = component;
  }

  const result: DepositCell[] = [];
  for (let i = 0; i < best.length; i++) result.push(cells[best[i]]);
  return result;
}

/**
 * Places separate clusters of granite: some on the rocky plateau and some on
 * flat dry land so quarries can work both by the mountain and on the plains.
 */
export function placeGraniteDeposits(ctx: GenerationContext): void {
  const cfg = terrainConfig.stoneDeposits;
  const targetClusters = clamp(
    Math.round(ctx.radius * cfg.countPerRadius), cfg.minClusters, cfg.maxClusters
  );
  const grid = ctx.grid;
  const hp = terrainConfig.props.GraniteDeposit.maxHp;
  const centers: GridPoint[] = [];
  const spacingSq = cfg.clusterCenterSpacingCells * cfg.clusterCenterSpacingCells;
  const reach = Math.ceil(cfg.clusterRadiusMaxCells);
  const kinds = buildKindPlan(
    targetClusters, cfg.minFlatClusters, cfg.minRockClusters, cfg.flatLandShare
  );

  for (let k = 0; k < kinds.length; k++) {
    const kind = kinds[k];
    for (let attempt = 0; attempt < cfg.attemptsPerCluster; attempt++) {
      const center = randomIslandPoint(ctx);
      const x0 = center.x;
      const z0 = center.z;
      if (x0 < reach || z0 < reach || x0 >= grid.width - reach || z0 >= grid.depth - reach) continue;
      const flat0 = grid.getFlatIndex(x0, z0);
      if (grid.seaMask[flat0] !== 0 || ctx.coastDistance[flat0] <= cfg.minCoastCells) continue;
      if (ctx.reserved[flat0] !== 0 || isExcluded(ctx, x0, z0)) continue;
      const stand0 = findStandableY(grid, x0, z0);
      if (stand0 < 1 || grid.hasBlockingProp(x0, stand0, z0)) continue;
      const ground0 = groundBlockAt(grid, x0, stand0, z0);
      if (!matchesDepositGround(kind, ground0)) continue;
      if (kind === DepositKind.Flat && ctx.mountainBuffer[flat0] !== 0) continue;
      let tooClose = false;
      for (let i = 0; i < centers.length; i++) {
        const ddx = centers[i].x - x0;
        const ddz = centers[i].z - z0;
        if (ddx * ddx + ddz * ddz < spacingSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const radius = cfg.clusterRadiusMinCells +
        ctx.rng.next() * (cfg.clusterRadiusMaxCells - cfg.clusterRadiusMinCells);
      const aspect = cfg.clusterAspectMin + ctx.rng.next() * (1 - cfg.clusterAspectMin);
      const rotation = ctx.rng.next() * FULL_TURN;
      const cosR = Math.cos(rotation);
      const sinR = Math.sin(rotation);
      const shapeSeed = ctx.rng.nextInt(1, 0x7fffffff);
      const candidates: DepositCell[] = [];
      const box = Math.ceil(radius);

      for (let dz = -box; dz <= box; dz++) {
        for (let dx = -box; dx <= box; dx++) {
          const x = x0 + dx;
          const z = z0 + dz;
          if (x < 1 || z < 1 || x >= grid.width - 1 || z >= grid.depth - 1) continue;
          const flat = grid.getFlatIndex(x, z);
          if (grid.seaMask[flat] !== 0) continue;
          if (ctx.coastDistance[flat] <= cfg.minCoastCells) continue;
          if (ctx.reserved[flat] !== 0 || isExcluded(ctx, x, z) || ctx.used[flat] !== 0) continue;
          if (kind === DepositKind.Flat && ctx.mountainBuffer[flat] !== 0) continue;
          const rx = dx * cosR + dz * sinR;
          const rz = -dx * sinR + dz * cosR;
          const edgeNoise = (valueNoise(
            x * cfg.clusterShapeNoiseScale, z * cfg.clusterShapeNoiseScale, shapeSeed
          ) - 0.5) * 2 * cfg.clusterShapeNoiseAmplitude;
          const rzRadius = radius * aspect;
          const dist = Math.sqrt(rx * rx / (radius * radius) + rz * rz / (rzRadius * rzRadius));
          if (dist > 1 + edgeNoise) continue;
          if (ctx.rng.next() > cfg.clusterFillChance) continue;
          const standY = findStandableY(grid, x, z);
          if (standY < 1) continue;
          if (!matchesDepositGround(kind, groundBlockAt(grid, x, standY, z))) continue;
          if (grid.getPropType(x, standY, z) !== PropType.None) continue;
          candidates.push({ x, z, y: standY, flat });
        }
      }

      const blob = largestBlob(grid, candidates);
      if (blob.length < cfg.clusterMinCells) continue;

      let placed = 0;
      for (let i = 0; i < blob.length; i++) {
        const c = blob[i];
        if (ctx.used[c.flat] !== 0) continue;
        if (!grid.setProp(c.x, c.y, c.z, PropType.GraniteDeposit, hp)) continue;
        ctx.used[c.flat] = 1;
        placed++;
      }
      if (placed > 0) {
        centers.push({ x: x0, z: z0 });
        break;
      }
    }
  }
}
