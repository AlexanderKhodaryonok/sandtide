import { MOUNTAIN } from "./TerrainConfig";
import { TerrainContext, isExcluded } from "./TerrainContext";
import { MountainYard, NaturalObjectType, TerrainFacing } from "./TerrainSpecs";

/** Internal generation mask; zero keeps the base beach or grove cell. */
export enum MountainKind {
  None = 0,
  Slope = 1,
  Cliff = 2
}

export interface MountainFacing {
  readonly facing: TerrainFacing;
  readonly fx: number;
  readonly fz: number;
  readonly tx: number;
  readonly tz: number;
}

export interface MountainLayout {
  readonly kind: Uint8Array;
  /** Surface elevation of mountain cells; ignored where kind is None. */
  readonly top: Int16Array;
  readonly sites: MountainYard[];
}

export function parseFacing(name: string): TerrainFacing {
  switch (name) {
    case "north": return TerrainFacing.North;
    case "east": return TerrainFacing.East;
    case "south": return TerrainFacing.South;
    case "west": return TerrainFacing.West;
    default: throw new Error(`Unknown mountain facing "${name}"`);
  }
}

export function facingOf(facing: TerrainFacing): MountainFacing {
  switch (facing) {
    case TerrainFacing.North:
      return { facing, fx: 0, fz: -1, tx: -1, tz: 0 };
    case TerrainFacing.East:
      return { facing, fx: 1, fz: 0, tx: 0, tz: -1 };
    case TerrainFacing.South:
      return { facing, fx: 0, fz: 1, tx: 1, tz: 0 };
    case TerrainFacing.West:
      return { facing, fx: -1, fz: 0, tx: 0, tz: 1 };
  }
}

export function parseDeposit(name: string): NaturalObjectType {
  switch (name) {
    case "OreVein": return NaturalObjectType.OreVein;
    case "GraniteDeposit": return NaturalObjectType.GraniteDeposit;
    case "None": return NaturalObjectType.None;
    default: throw new Error(`Unknown mountain deposit "${name}"`);
  }
}

export function inMountainReach(ctx: TerrainContext, x: number, z: number): boolean {
  if (x < 1 || z < 1 || x >= ctx.width - 1 || z >= ctx.depth - 1) return false;
  const flat = x + z * ctx.width;
  return (
    ctx.seaMask[flat] === 0 &&
    ctx.coastDistance[flat] > MOUNTAIN.minCoastCells &&
    ctx.clearing[flat] === 0 &&
    !isExcluded(ctx, x, z)
  );
}
