import { describe, expect, it } from "vitest";
import terrainConfig from "../../shared-data/terrain.json";
import {
  HeightmapGrid, NaturalObjectSpec, NaturalObjectType, SurfaceType,
  TerrainGenerationResult, TerrainGenerator, TerrainQuery
} from "../src";
import { ensure } from "./testSetup";

function generate(seed = 42): TerrainGenerationResult {
  return TerrainGenerator.generate(seed);
}

function collectSurfaces(grid: HeightmapGrid): number[] {
  const counts = [0, 0, 0, 0, 0];
  for (let i = 0; i < grid.surface.length; i++) counts[grid.surface[i]]++;
  return counts;
}

function reachableLand(
  grid: HeightmapGrid, startX: number, startZ: number, maxStep: number
): Uint8Array {
  const visited = new Uint8Array(grid.totalCells);
  const queue = new Int32Array(grid.totalCells);
  let head = 0;
  let tail = 0;
  const start = startX + startZ * grid.width;
  visited[start] = 1;
  queue[tail++] = start;
  while (head < tail) {
    const flat = queue[head++];
    const x = flat % grid.width;
    const z = (flat / grid.width) | 0;
    const height = grid.elevation[flat];
    const next = [
      x > 0 ? flat - 1 : -1,
      x + 1 < grid.width ? flat + 1 : -1,
      z > 0 ? flat - grid.width : -1,
      z + 1 < grid.depth ? flat + grid.width : -1
    ];
    for (let i = 0; i < next.length; i++) {
      const nf = next[i];
      if (nf < 0 || visited[nf] !== 0 || grid.seaMask[nf] !== 0) continue;
      if (Math.abs(grid.elevation[nf] - height) > maxStep) continue;
      visited[nf] = 1;
      queue[tail++] = nf;
    }
  }
  return visited;
}

function objectConfig(type: NaturalObjectType): {
  maxHp: number; footprintWidth: number; footprintDepth: number;
} {
  switch (type) {
    case NaturalObjectType.PalmTree: return terrainConfig.props.PalmTree;
    case NaturalObjectType.ForestTree: return terrainConfig.props.ForestTree;
    case NaturalObjectType.Boulder: return terrainConfig.props.Boulder;
    case NaturalObjectType.OreVein: return terrainConfig.props.OreVein;
    case NaturalObjectType.GraniteDeposit: return terrainConfig.props.GraniteDeposit;
    default: throw new Error(`Unexpected object type ${type}`);
  }
}

function matchesObjectSurface(
  spec: NaturalObjectSpec, query: TerrainQuery
): boolean {
  const surface = query.surfaceAt(spec.anchorX, spec.anchorZ);
  const elevation = query.elevationAt(spec.anchorX, spec.anchorZ);
  switch (spec.type) {
    case NaturalObjectType.PalmTree:
      return surface === SurfaceType.DrySand;
    case NaturalObjectType.ForestTree:
      return surface === SurfaceType.Grass;
    case NaturalObjectType.Boulder:
      return surface === SurfaceType.DrySand || surface === SurfaceType.Grass ||
        (surface === SurfaceType.Rock &&
          elevation === terrainConfig.heightmap.slopeElevation);
    case NaturalObjectType.OreVein:
      return surface === SurfaceType.Rock &&
        elevation === terrainConfig.heightmap.slopeElevation;
    case NaturalObjectType.GraniteDeposit:
      return surface === SurfaceType.DrySand || surface === SurfaceType.Grass ||
        (surface === SurfaceType.Rock &&
          elevation === terrainConfig.heightmap.slopeElevation);
    default:
      return false;
  }
}

function markYardCells(result: TerrainGenerationResult): Uint8Array {
  const mask = new Uint8Array(result.heightmap.totalCells);
  for (const yard of result.yards) {
    for (const flat of yard.cells) mask[flat] = 1;
    for (const flat of yard.accessCells) mask[flat] = 1;
    // The yard corner reserved for the guaranteed deposit is its designated spot.
    for (const flat of yard.depositCells) mask[flat] = 0;
  }
  return mask;
}

describe("heightmap island foundation", () => {
  it("generates identical heightmaps and object specs for the same seed", () => {
    const a = generate(42);
    const b = generate(42);
    expect(a.heightmap.elevation).toEqual(b.heightmap.elevation);
    expect(a.heightmap.surface).toEqual(b.heightmap.surface);
    expect(a.heightmap.seaMask).toEqual(b.heightmap.seaMask);
    expect(a.objects).toEqual(b.objects);
  });

  it("builds sea, beach, grove and three rocky massifs", () => {
    const result = generate(42);
    const counts = collectSurfaces(result.heightmap);
    const massifs = new Set<number>();
    for (const yard of result.yards) massifs.add(yard.massif);
    let maxElevation = 0;
    let hasCliffDrop = false;
    const maxStep = terrainConfig.heightmap.maxWalkableStep;
    for (let flat = 0; flat < result.heightmap.elevation.length; flat++) {
      maxElevation = Math.max(maxElevation, result.heightmap.elevation[flat]);
      const x = flat % result.heightmap.width;
      if (x + 1 < result.heightmap.width &&
        result.heightmap.seaMask[flat] === 0 &&
        result.heightmap.seaMask[flat + 1] === 0 &&
        Math.abs(result.heightmap.elevation[flat + 1] - result.heightmap.elevation[flat]) > maxStep) {
        hasCliffDrop = true;
      }
    }
    expect({
      seabed: counts[SurfaceType.Seabed] > 0,
      wet: counts[SurfaceType.WetSand] > 0,
      dry: counts[SurfaceType.DrySand] > 0,
      grass: counts[SurfaceType.Grass] > 0,
      rock: counts[SurfaceType.Rock] > 0
    }).toEqual({ seabed: true, wet: true, dry: true, grass: true, rock: true });
    expect({ massifs: massifs.size, yards: result.yards.length }).toEqual({ massifs: 3, yards: 9 });
    expect(maxElevation).toBeGreaterThan(terrainConfig.heightmap.slopeElevation);
    expect(hasCliffDrop).toBe(true);
  });

  it("keeps yards and start pads flat, walkable and reachable", () => {
    const result = generate(42);
    const query = new TerrainQuery(result.heightmap);
    const maxStep = terrainConfig.heightmap.maxWalkableStep;
    const centerPad = result.startPads[0];
    const startX = Math.round(centerPad.x);
    const startZ = Math.round(centerPad.z);
    ensure(query.isLand(startX, startZ), "central start pad is land");
    const reach = reachableLand(result.heightmap, startX, startZ, maxStep);

    let yardsFlat = true;
    let lanesValid = true;
    let yardsReachable = true;
    for (const yard of result.yards) {
      for (const flat of yard.cells) {
        const x = flat % result.heightmap.width;
        const z = (flat / result.heightmap.width) | 0;
        if (
          !query.isLand(x, z) ||
          query.surfaceAt(x, z) !== SurfaceType.Rock ||
          query.elevationAt(x, z) !== yard.padElevation
        ) yardsFlat = false;
      }
      const rows = yard.accessCells.length / 3;
      for (let row = 0; row < rows; row++) {
        for (let lane = 0; lane < 3; lane++) {
          const flat = yard.accessCells[row * 3 + lane];
          const x = flat % result.heightmap.width;
          const z = (flat / result.heightmap.width) | 0;
          ensure(query.isLand(x, z), "yard access lane is land");
          if (row === 0) continue;
          const prev = yard.accessCells[(row - 1) * 3 + lane];
          if (Math.abs(query.elevationAt(x, z) -
            result.heightmap.elevation[prev]) > maxStep) lanesValid = false;
        }
      }
      if (reach[yard.openX + yard.openZ * result.heightmap.width] === 0) {
        yardsReachable = false;
      }
    }

    let padsFlat = true;
    let padsReachable = true;
    for (const pad of result.startPads) {
      const cx = Math.round(pad.x);
      const cz = Math.round(pad.z);
      if (!query.isFootprintLand(cx - 1, cz - 1, 3, 3) ||
        !query.isFootprintFlat(cx - 1, cz - 1, 3, 3)) {
        padsFlat = false;
      }
      if (reach[cx + cz * result.heightmap.width] === 0) padsReachable = false;
    }
    expect(yardsFlat).toBe(true);
    expect(lanesValid).toBe(true);
    expect(yardsReachable).toBe(true);
    expect(padsFlat).toBe(true);
    expect(padsReachable).toBe(true);
  });

  it("places natural object specs on valid flat land outside yards", () => {
    const result = generate(42);
    const query = new TerrainQuery(result.heightmap);
    const yardMask = markYardCells(result);
    const counts = [0, 0, 0, 0, 0, 0];
    let validTypes = true;
    let groundValid = true;
    let surfaceValid = true;
    let configValid = true;
    let seaOverlap = 0;
    let yardOverlap = 0;
    for (const spec of result.objects) {
      if (spec.type < NaturalObjectType.PalmTree ||
        spec.type > NaturalObjectType.GraniteDeposit) validTypes = false;
      counts[spec.type]++;
      const x = spec.anchorX;
      const z = spec.anchorZ;
      const fw = spec.footprint.width;
      const fd = spec.footprint.depth;
      if (!query.isFootprintLand(x, z, fw, fd) ||
        !query.isFootprintFlat(x, z, fw, fd) ||
        query.elevationAt(x, z) !== spec.height) {
        groundValid = false;
      }
      if (!matchesObjectSurface(spec, query)) surfaceValid = false;
      const cfg = objectConfig(spec.type);
      const expectedGrowth =
        spec.type === NaturalObjectType.PalmTree ||
        spec.type === NaturalObjectType.ForestTree
          ? terrainConfig.forestry.matureGrowth
          : 0;
      if (
        spec.maxHp !== cfg.maxHp ||
        fw !== cfg.footprintWidth || fd !== cfg.footprintDepth ||
        spec.growth !== expectedGrowth
      ) configValid = false;
      for (let dz = 0; dz < fd; dz++) {
        for (let dx = 0; dx < fw; dx++) {
          const flat = x + dx + (z + dz) * result.heightmap.width;
          if (result.heightmap.seaMask[flat] !== 0) seaOverlap++;
          if (yardMask[flat] !== 0) yardOverlap++;
        }
      }
    }
    expect({
      typesValid: validTypes && counts.slice(1).every((count) => count > 0),
      objects: result.objects.length > 0
    }).toEqual({ typesValid: true, objects: true });
    expect(groundValid).toBe(true);
    expect(surfaceValid).toBe(true);
    expect(configValid).toBe(true);
    expect({ seaOverlap, yardOverlap }).toEqual({ seaOverlap: 0, yardOverlap: 0 });
  });

  it("keeps natural object footprints disjoint", () => {
    const result = generate(42);
    ensure(result.objects.length > 0, "generated natural objects");
    const occupied = new Set<number>();
    let overlaps = 0;
    for (const spec of result.objects) {
      for (let dz = 0; dz < spec.footprint.depth; dz++) {
        for (let dx = 0; dx < spec.footprint.width; dx++) {
          const flat = spec.anchorX + dx +
            (spec.anchorZ + dz) * result.heightmap.width;
          if (occupied.has(flat)) overlaps++;
          occupied.add(flat);
        }
      }
    }
    expect(overlaps).toBe(0);
    expect(occupied.size).toBeGreaterThanOrEqual(result.objects.length);
  });
});
