import unitsConfig from "../../../shared-data/units.json";

export enum EnemySquadType {
  Musketeers = 0,
  Bombers = 1
}

interface EnemySquadJson {
  readonly unitCount: number;
  readonly unitHp: number;
  readonly damagePerSec: number;
  readonly speedCellsPerSec: number;
  readonly attackRangeCells?: number;
}

/** Balance stats of one enemy squad type, read from shared-data/units.json. */
export class EnemySquadDef {
  public readonly frontDamageBlock = 0;

  public constructor(
    public readonly type: EnemySquadType,
    public readonly unitCount: number,
    public readonly unitHp: number,
    public readonly damagePerSec: number,
    public readonly speedCellsPerSec: number,
    public readonly attackRangeCells: number
  ) {}
}

function readPositiveInt(value: number, label: string): number {
  if (!Number.isInteger(value) || value < 1) {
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

const rows: Readonly<Record<string, EnemySquadJson>> = unitsConfig.enemySquads;
const defs: EnemySquadDef[] = [];

for (const name of Object.keys(rows)) {
  if (!Object.prototype.hasOwnProperty.call(EnemySquadType, name)) {
    throw new Error(`Unknown enemy squad "${name}" in shared-data/units.json`);
  }
  const type = EnemySquadType[name as keyof typeof EnemySquadType];
  if (typeof type !== "number") throw new Error(`Unknown enemy squad "${name}" in shared-data/units.json`);
  const row = rows[name];
  defs[type] = new EnemySquadDef(
    type,
    readPositiveInt(row.unitCount, `unitCount of ${name}`),
    readPositiveInt(row.unitHp, `unitHp of ${name}`),
    readNonNegative(row.damagePerSec, `damagePerSec of ${name}`),
    readNonNegative(row.speedCellsPerSec, `speedCellsPerSec of ${name}`),
    readNonNegative(row.attackRangeCells ?? 0, `attackRangeCells of ${name}`)
  );
  if (defs[type].speedCellsPerSec <= 0) {
    throw new Error(`speedCellsPerSec of ${name} in shared-data/units.json must be positive`);
  }
}

for (const key of Object.keys(EnemySquadType)) {
  const type = EnemySquadType[key as keyof typeof EnemySquadType];
  if (typeof type === "number" && defs[type] === undefined) {
    throw new Error(`Missing enemy squad "${key}" in shared-data/units.json`);
  }
}

export function getEnemySquadDef(type: EnemySquadType): EnemySquadDef {
  return defs[type];
}

export function enemySquadTypeOf(name: string): EnemySquadType {
  if (!Object.prototype.hasOwnProperty.call(EnemySquadType, name)) {
    throw new Error(`Unknown enemy squad "${name}" in shared-data/units.json`);
  }
  const value = EnemySquadType[name as keyof typeof EnemySquadType];
  if (typeof value !== "number") {
    throw new Error(`Unknown enemy squad "${name}" in shared-data/units.json`);
  }
  return value;
}
