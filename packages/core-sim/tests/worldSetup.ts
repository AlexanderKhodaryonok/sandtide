import terrainConfig from "../../shared-data/terrain.json";
import {
  Building, HeightmapGrid, HeightmapRoadGraph, HeightmapRoadPlanner,
  NaturalObjectManager, NaturalObjectSpec, NaturalObjectType,
  SurfaceType, WorldState
} from "../src";

export interface WorldFixture {
  readonly grid: HeightmapGrid;
  readonly world: WorldState;
  readonly objects: NaturalObjectManager;
}

export function makeWorld(
  width = 12, depth = 12,
  surface: SurfaceType = SurfaceType.Grass,
  elevation = 2
): WorldFixture {
  const size = width * depth;
  const grid = new HeightmapGrid(
    width, depth, 0.5,
    new Uint8Array(size).fill(elevation),
    new Uint8Array(size).fill(surface),
    new Uint8Array(size)
  );
  const world = new WorldState(grid);
  return { grid, world, objects: new NaturalObjectManager(world) };
}

export function setSea(world: WorldState, x: number, z: number): void {
  const flat = world.flatIndex(x, z);
  world.grid.seaMask[flat] = 1;
  world.grid.surface[flat] = SurfaceType.Seabed;
  world.grid.elevation[flat] = 0;
}

export function setLand(
  world: WorldState, x: number, z: number,
  surface: SurfaceType = SurfaceType.DrySand, elevation = 1
): void {
  const flat = world.flatIndex(x, z);
  world.grid.seaMask[flat] = 0;
  world.grid.surface[flat] = surface;
  world.grid.elevation[flat] = elevation;
}

export function fillSea(fixture: WorldFixture): void {
  for (let z = 0; z < fixture.world.depth; z++) {
    for (let x = 0; x < fixture.world.width; x++) setSea(fixture.world, x, z);
  }
}

function defaultMaxHp(type: NaturalObjectType): number {
  switch (type) {
    case NaturalObjectType.PalmTree: return terrainConfig.props.PalmTree.maxHp;
    case NaturalObjectType.ForestTree: return terrainConfig.props.ForestTree.maxHp;
    case NaturalObjectType.Boulder: return terrainConfig.props.Boulder.maxHp;
    case NaturalObjectType.OreVein: return terrainConfig.props.OreVein.maxHp;
    case NaturalObjectType.GraniteDeposit: return terrainConfig.props.GraniteDeposit.maxHp;
    default: return 1;
  }
}

/** Plans and reserves a public road between two buildings' lantern cells. */
export function connectRoad(
  fixture: WorldFixture, roads: HeightmapRoadGraph, from: Building, to: Building
): Int32Array {
  const fromAccess = from.getRoadAccessCells();
  const toAccess = to.getRoadAccessCells();
  if (fromAccess.length === 0 || toAccess.length === 0) {
    throw new Error("Test setup failed: building has no road access cells");
  }
  const a = fromAccess[fromAccess.length - 1];
  const b = toAccess[toAccess.length - 1];
  const planner = new HeightmapRoadPlanner(fixture.world, fixture.objects);
  const path = planner.planCells(a.x, a.z, b.x, b.z);
  if (path === null) throw new Error("Test setup failed: no road plan between buildings");
  if (roads.addRoad(Array.from(path)) < 0) {
    throw new Error("Test setup failed: road cells could not be reserved");
  }
  return path;
}

export function makeSpec(
  type: NaturalObjectType, x: number, z: number,
  growth = 0, footprintWidth = 1, footprintDepth = 1, maxHp?: number
): NaturalObjectSpec {
  return {
    type,
    anchorX: x,
    anchorZ: z,
    footprint: { width: footprintWidth, depth: footprintDepth },
    height: 2,
    maxHp: maxHp ?? defaultMaxHp(type),
    growth
  };
}
