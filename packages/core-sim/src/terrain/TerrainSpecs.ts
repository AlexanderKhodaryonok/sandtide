import type { HeightmapGrid } from "./HeightmapGrid";

/** Natural objects generated on the terrain. Farm crops are not part of this layer. */
export enum NaturalObjectType {
  None = 0,
  PalmTree = 1,
  ForestTree = 2,
  Boulder = 3,
  OreVein = 4,
  GraniteDeposit = 5
}

export enum TerrainFacing {
  North = 0,
  East = 1,
  South = 2,
  West = 3
}

export interface FootprintSpec {
  readonly width: number;
  readonly depth: number;
}

export interface NaturalObjectSpec {
  readonly type: NaturalObjectType;
  /** Top-left cell of the object footprint. */
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly footprint: FootprintSpec;
  /** Terrain surface elevation at the anchor (the whole footprint is flat). */
  readonly height: number;
  readonly maxHp: number;
  /** Initial growth 0..100: mature for generated trees, zero for static objects. */
  readonly growth: number;
}

export interface MountainYard {
  readonly massif: number;
  readonly deposit: NaturalObjectType;
  readonly padElevation: number;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly openX: number;
  readonly openZ: number;
  readonly facing: TerrainFacing;
  /** Flattened yard cells as flat column indices. */
  readonly cells: readonly number[];
  /** Reserved three-cell-wide lane from the yard mouth into the grove. */
  readonly accessCells: readonly number[];
  /** Yard cells reserved for the guaranteed deposit. */
  readonly depositCells: readonly number[];
}

export interface StartPad {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface TerrainGenerationResult {
  readonly heightmap: HeightmapGrid;
  readonly objects: readonly NaturalObjectSpec[];
  readonly yards: readonly MountainYard[];
  readonly startPads: readonly StartPad[];
}
