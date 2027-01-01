import { describe, expect, it } from "vitest";
import {
  BlockType, BlockDamageCause, BlockEditor, BuildRejectReason, BuildingManager,
  BuildingRotation, BuildingType, IslandGenerator, MountainBaySite, Pathfinder,
  SeededRandom, VoxelGrid
} from "../src";
import { ensure } from "./testSetup";

function generate(seed = 42): { grid: VoxelGrid; sites: MountainBaySite[]; kinds: Uint8Array } {
  const grid = new VoxelGrid();
  const layout = IslandGenerator.generate(grid, new SeededRandom(seed));
  return { grid, sites: layout.sites, kinds: layout.kind };
}

function topBlockIndex(grid: VoxelGrid, x: number, z: number): number {
  for (let y = grid.height - 1; y >= 0; y--) {
    const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
    if (type !== BlockType.Air) return type === BlockType.SlopeRock || type === BlockType.CliffRock
      ? rockTopIndex(grid, x, z)
      : y;
  }
  return -1;
}

function rockTopIndex(grid: VoxelGrid, x: number, z: number): number {
  for (let y = grid.height - 1; y >= 0; y--) {
    const type = grid.blockType[grid.getIndex(x, y, z)] as BlockType;
    if (type === BlockType.SlopeRock || type === BlockType.CliffRock) return y;
    if (type !== BlockType.Air) return -1;
  }
  return -1;
}

function siteSignature(site: MountainBaySite): string {
  return `${site.massif}:${site.deposit}:${site.anchorX}:${site.anchorZ}:${site.cells[0]}`;
}

function mineTypeFor(site: MountainBaySite): BuildingType {
  if (site.deposit === "OreVein") return BuildingType.IronMine;
  if (site.deposit === "GraniteDeposit") return BuildingType.Quarry;
  return BuildingType.CoalMine;
}

describe("mountain massifs and foothill yards", () => {
  it("builds the same three massifs with cliff cores and all nine yards", () => {
    const a = generate();
    const b = generate();
    expect(a.kinds).toEqual(b.kinds);
    expect(a.sites.map(siteSignature)).toEqual(b.sites.map(siteSignature));

    expect(a.sites).toHaveLength(9);
    let cliff = 0;
    let slope = 0;
    for (let i = 0; i < a.kinds.length; i++) {
      if (a.kinds[i] === 1) slope++;
      else if (a.kinds[i] === 2) cliff++;
    }
    expect(cliff).toBeGreaterThan(6000);
    expect(slope).toBeGreaterThan(4000);
  });

  it("keeps the whole foothill flat with no terrace stairs and every access lane level", () => {
    const { grid, sites, kinds } = generate();
    let flat = true;
    for (let i = 0; i < kinds.length; i++) {
      if (kinds[i] !== 1) continue;
      const x = i % grid.width;
      const z = (i / grid.width) | 0;
      if (rockTopIndex(grid, x, z) !== 1) flat = false;
    }
    let lanesValid = true;
    let totalStep = 0;
    for (const site of sites) {
      for (const flatCell of site.cells) {
        const x = flatCell % grid.width;
        const z = (flatCell / grid.width) | 0;
        if (rockTopIndex(grid, x, z) !== site.padTopY) lanesValid = false;
        if (grid.blockType[grid.getIndex(x, site.padTopY, z)] !== BlockType.SlopeRock) {
          lanesValid = false;
        }
      }
      const rows = site.accessCells.length / 3;
      for (let row = 0; row < rows; row++) {
        for (let lane = 0; lane < 3; lane++) {
          const flatCell = site.accessCells[row * 3 + lane];
          const x = flatCell % grid.width;
          const z = (flatCell / grid.width) | 0;
          if (grid.hasBlockingProp(x, topBlockIndex(grid, x, z) + 1, z)) lanesValid = false;
          if (row === 0) continue;
          const prevFlat = site.accessCells[(row - 1) * 3 + lane];
          const px = prevFlat % grid.width;
          const pz = (prevFlat / grid.width) | 0;
          totalStep += Math.abs(topBlockIndex(grid, x, z) - topBlockIndex(grid, px, pz));
        }
      }
      let endsInGrove = true;
      for (let lane = 0; lane < 3; lane++) {
        const flatCell = site.accessCells[(rows - 1) * 3 + lane];
        const x = flatCell % grid.width;
        const z = (flatCell / grid.width) | 0;
        const type = grid.blockType[grid.getIndex(x, topBlockIndex(grid, x, z), z)] as BlockType;
        if (type === BlockType.SlopeRock || type === BlockType.CliffRock) endsInGrove = false;
      }
      if (!endsInGrove || !site.cells.some((flatCell) => adjacentToCliff(grid, flatCell))) {
        lanesValid = false;
      }
    }
    expect(flat).toBe(true);
    expect(lanesValid).toBe(true);
    expect(totalStep).toBe(0);
  });

  it("allows each mine and quarry on its yard and keeps rock blocks immutable", () => {
    const { grid, sites } = generate();
    const buildings = new BuildingManager(grid, new SeededRandom(7), undefined, true);
    let warehouse: { x: number; z: number } | null = null;
    for (let z = 270; z < 340 && warehouse === null; z++) {
      for (let x = 270; x < 340 && warehouse === null; x++) {
        if (buildings.place(BuildingType.Warehouse, x, 2, z) !== null) warehouse = { x, z };
      }
    }
    ensure(warehouse !== null, "a flat grove spot for the warehouse");
    const placedByKind: Record<string, number> = {};
    for (const site of sites) {
      const type = mineTypeFor(site);
      const size = type === BuildingType.Quarry ? 3 : 2;
      let found: { x: number; z: number; rotation: BuildingRotation } | null = null;
      const cellSet = new Set(site.cells);
      for (const flat of site.cells) {
        const x = flat % grid.width;
        const z = (flat / grid.width) | 0;
        let fits = true;
        for (let dz = 0; dz < size && fits; dz++) {
          for (let dx = 0; dx < size && fits; dx++) {
            if (!cellSet.has((z + dz) * grid.width + x + dx)) fits = false;
          }
        }
        if (!fits) continue;
        for (let rotation = 0; rotation < 4 && found === null; rotation++) {
          const reason = buildings.canPlace(
            type, x, site.padTopY + 1, z, undefined, rotation as BuildingRotation
          );
          if (reason === BuildRejectReason.None) {
            found = { x, z, rotation: rotation as BuildingRotation };
          }
        }
        if (found !== null) break;
      }
      ensure(found !== null, `${BuildingType[type]} fits its yard`);
      const placed = buildings.place(type, found.x, site.padTopY + 1, found.z, found.rotation);
      ensure(placed !== null, `${BuildingType[type]} is registered on its yard`);
      placedByKind[BuildingType[type]] = (placedByKind[BuildingType[type]] ?? 0) + 1;
    }
    expect(placedByKind).toEqual({ CoalMine: 3, IronMine: 3, Quarry: 3 });

    const sample = sites[0];
    const flat = sample.cells[0];
    const x = flat % grid.width;
    const z = (flat / grid.width) | 0;
    const editor = new BlockEditor(grid);
    const before = grid.blockType[grid.getIndex(x, sample.padTopY, z)];
    expect(editor.damageBlock(x, sample.padTopY, z, 255, BlockDamageCause.Explosion)).toBe(false);
    expect(grid.blockType[grid.getIndex(x, sample.padTopY, z)]).toBe(before);
  });

  it("connects every yard mouth to the central grove by a walkable route", () => {
    const { grid, sites } = generate();
    const pathfinder = new Pathfinder(grid);
    const start = { x: Math.round(grid.width * 0.5 - 0.5), y: 2, z: Math.round(grid.depth * 0.5 - 0.5) };
    ensure(grid.isStandable(start.x, start.y, start.z), "central grove start");
    const unreachable = sites.filter((site) => pathfinder.findPath(start, {
      x: site.openX, y: site.padTopY + 1, z: site.openZ
    }) === null);
    expect(unreachable).toHaveLength(0);
  });
});

function adjacentToCliff(grid: VoxelGrid, flat: number): boolean {
  const x = flat % grid.width;
  const z = (flat / grid.width) | 0;
  for (let y = grid.height - 1; y >= 1; y--) {
    if (grid.blockType[grid.getIndex(x, y, z)] === BlockType.CliffRock) return true;
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= grid.width || nz >= grid.depth) continue;
    for (let y = grid.height - 1; y >= 1; y--) {
      const type = grid.blockType[grid.getIndex(nx, y, nz)] as BlockType;
      if (type === BlockType.CliffRock) return true;
      if (type !== BlockType.Air) break;
    }
  }
  return false;
}
