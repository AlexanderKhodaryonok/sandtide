import unitsConfig from "../../../shared-data/units.json";
import { RESOURCE_COUNT } from "../economy/resources/Resources";
import { getSquadRecruitDef, SquadType } from "../economy/RecruitmentConfig";

export { SquadType } from "../economy/RecruitmentConfig";

/** Eight compass directions, clockwise from North (grid -Z). */
export enum SquadFacing {
  North = 0,
  NorthEast = 1,
  East = 2,
  SouthEast = 3,
  South = 4,
  SouthWest = 5,
  West = 6,
  NorthWest = 7
}

/** Normalised direction vectors for SquadFacing, indexed by the enum value. */
const FACING_X: readonly number[] = [0, Math.SQRT1_2, 1, Math.SQRT1_2, 0, -Math.SQRT1_2, -1, -Math.SQRT1_2];
const FACING_Z: readonly number[] = [-1, -Math.SQRT1_2, 0, Math.SQRT1_2, 1, Math.SQRT1_2, 0, -Math.SQRT1_2];

/** Dry ground near the warehouse where newly hired squads muster. */
export const SQUAD_RALLY: Readonly<{ x: number; y: number; z: number }> = unitsConfig.squadRally;

interface SquadJson {
  readonly unitCount: number;
  readonly unitHp: number;
  readonly damagePerSec: number;
  readonly speedCellsPerSec: number;
  readonly frontDamageBlock?: number;
  readonly digMs?: number;
}

/** The balance stats of one player squad type, read from shared-data/units.json. */
export class PlayerSquadDef {
  public readonly recruitCost: Uint8Array = new Uint8Array(RESOURCE_COUNT);

  public constructor(
    public readonly type: SquadType,
    public readonly unitCount: number,
    public readonly unitHp: number,
    public readonly damagePerSec: number,
    public readonly speedCellsPerSec: number,
    /** Share of frontal damage blocked, 0..1; 0 for a type without shields. */
    public readonly frontDamageBlock: number,
    /** Time to dig one sand block in ms; 0 for a type that does not dig. */
    public readonly digMs: number
  ) {}
}

function squadTypeOf(name: string): SquadType {
  if (!Object.prototype.hasOwnProperty.call(SquadType, name)) {
    throw new Error(`Unknown squad "${name}" in shared-data/units.json`);
  }
  const value = SquadType[name as keyof typeof SquadType];
  if (typeof value !== "number") {
    throw new Error(`Unknown squad "${name}" in shared-data/units.json`);
  }
  return value;
}

function readPositiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Bad ${label} in shared-data/units.json: ${value}`);
  }
  return value;
}

function readPositiveNumber(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Bad ${label} in shared-data/units.json: ${value}`);
  }
  return value;
}

function readNonNegative(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Bad ${label} in shared-data/units.json: ${value}`);
  }
  return value;
}

function readDef(name: string, row: SquadJson): PlayerSquadDef {
  const frontBlock = readNonNegative(row.frontDamageBlock ?? 0, `frontDamageBlock of ${name}`);
  if (frontBlock > 1) {
    throw new Error(`frontDamageBlock of ${name} in shared-data/units.json must be at most 1`);
  }
  const def = new PlayerSquadDef(
    squadTypeOf(name),
    readPositiveInt(row.unitCount, `unitCount of ${name}`),
    readPositiveInt(row.unitHp, `unitHp of ${name}`),
    readPositiveNumber(row.damagePerSec, `damagePerSec of ${name}`),
    readPositiveNumber(row.speedCellsPerSec, `speedCellsPerSec of ${name}`),
    frontBlock,
    readNonNegative(row.digMs ?? 0, `digMs of ${name}`)
  );
  const recruitCost = getSquadRecruitDef(def.type).cost;
  for (let r = 0; r < RESOURCE_COUNT; r++) def.recruitCost[r] = recruitCost[r];
  return def;
}

const rows: Readonly<Record<string, SquadJson>> = unitsConfig.playerSquads;
const defs: PlayerSquadDef[] = [];

for (const name of Object.keys(rows)) {
  const def = readDef(name, rows[name]);
  if (defs[def.type] !== undefined) {
    throw new Error(`Duplicate squad "${name}" in shared-data/units.json`);
  }
  defs[def.type] = def;
}

for (const key of Object.keys(SquadType)) {
  const type = SquadType[key as keyof typeof SquadType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing squad "${key}" in shared-data/units.json`);
  }
}

/** The stats of a player squad type. */
export function getPlayerSquadDef(type: SquadType): PlayerSquadDef {
  return defs[type];
}

/** Largest unit count of any player squad type: the renderer's per-squad slot budget. */
export const MAX_SQUAD_UNITS: number = defs.reduce((max, def) => Math.max(max, def.unitCount), 0);

export function isSquadType(value: number): value is SquadType {
  return Number.isInteger(value) && value >= SquadType.Shieldbearers && value <= SquadType.Sappers;
}

export function isSquadFacing(value: number): value is SquadFacing {
  return Number.isInteger(value) && value >= SquadFacing.North && value <= SquadFacing.NorthWest;
}

export function getSquadFacingX(facing: SquadFacing): number {
  return FACING_X[facing];
}

export function getSquadFacingZ(facing: SquadFacing): number {
  return FACING_Z[facing];
}

/**
 * The compass direction closest to a ground-plane vector (dx, dz), or null for
 * a zero vector. Cardinal and diagonal directions are compared as unit vectors,
 * so diagonals are not favoured over cardinals.
 */
export function squadFacingFromVector(dx: number, dz: number): SquadFacing | null {
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 1e-6) return null;
  const nx = dx / length;
  const nz = dz / length;
  let best = SquadFacing.North;
  let bestDot = -Infinity;
  for (let facing = 0; facing < FACING_X.length; facing++) {
    const dot = nx * FACING_X[facing] + nz * FACING_Z[facing];
    if (dot > bestDot) {
      bestDot = dot;
      best = facing as SquadFacing;
    }
  }
  return best;
}
