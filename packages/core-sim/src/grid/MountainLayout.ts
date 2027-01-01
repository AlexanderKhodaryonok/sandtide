import terrainConfig from "../../../shared-data/terrain.json";
import { GenerationContext, isExcluded } from "./TerrainContext";

/** Layout cell kinds; zero keeps the base grove or beach biome. */
export enum MountainKind {
  None = 0,
  Slope = 1,
  Cliff = 2
}

export type MountainDeposit = "None" | "OreVein" | "GraniteDeposit";

export type MountainFacingName = "north" | "south" | "east" | "west";

export interface MountainFacing {
  readonly fx: number;
  readonly fz: number;
  /** Unit tangent; for a south-facing bay positive offsets point east. */
  readonly tx: number;
  readonly tz: number;
}

export const MOUNTAIN_FACINGS: Readonly<Record<MountainFacingName, MountainFacing>> = {
  north: { fx: 0, fz: -1, tx: -1, tz: 0 },
  south: { fx: 0, fz: 1, tx: 1, tz: 0 },
  east: { fx: 1, fz: 0, tx: 0, tz: -1 },
  west: { fx: -1, fz: 0, tx: 0, tz: 1 }
};

export interface MountainMassifLayout {
  readonly kind: Uint8Array;
  readonly top: Int16Array;
  readonly sites: MountainBaySite[];
}

/** One carved, flat foothill yard that opens towards a reserved access lane. */
export interface MountainBaySite {
  readonly massif: number;
  readonly deposit: MountainDeposit;
  readonly padTopY: number;
  readonly anchorX: number;
  readonly anchorZ: number;
  readonly openX: number;
  readonly openZ: number;
  readonly facing: MountainFacing;
  /** All flattened yard cells as flat column indices. */
  readonly cells: readonly number[];
  /** Reserved three-cell-wide lane from the yard mouth into the grove. */
  readonly accessCells: readonly number[];
  /** Corner cells reserved for the guaranteed ore vein or granite cluster. */
  readonly depositCells: readonly number[];
}

const MIN_COAST_CELLS = (terrainConfig.mountain as { minCoastCells: number }).minCoastCells;

export function inMountainReach(ctx: GenerationContext, x: number, z: number): boolean {
  if (x < 1 || z < 1 || x >= ctx.grid.width - 1 || z >= ctx.grid.depth - 1) return false;
  const flat = ctx.grid.getFlatIndex(x, z);
  return (
    ctx.grid.seaMask[flat] === 0 &&
    ctx.coastDistance[flat] > MIN_COAST_CELLS &&
    ctx.clearing[flat] === 0 &&
    !isExcluded(ctx, x, z)
  );
}
