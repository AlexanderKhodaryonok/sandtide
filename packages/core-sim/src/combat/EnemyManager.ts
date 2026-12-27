import { Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { CombatEvent, DamageCause, EnemyDestroyedEvent, EnemySpawnedEvent } from "./CombatEvents";
import { EnemySquad } from "./EnemySquad";
import { EnemySquadType } from "./EnemySquadTypes";
import { SiegeConfig, SpawnSide } from "./SiegeConfig";
import { SquadFacing, squadFacingFromVector } from "./SquadTypes";

interface LandingCell {
  readonly x: number;
  readonly z: number;
}

/**
 * Owns the hostile squads of the current wave and places new ones on dry coastal
 * cells of the requested side. Spawn order is data-driven and deterministic.
 */
export class EnemyManager {
  private readonly squads: EnemySquad[] = [];
  private readonly byId: Map<number, EnemySquad> = new Map();
  private nextId = 0;

  constructor(
    private readonly grid: VoxelGrid,
    private readonly pathfinder: Pathfinder,
    private readonly config: SiegeConfig,
    private readonly isCellOccupied?: (x: number, y: number, z: number) => boolean
  ) {}

  public get count(): number {
    return this.squads.length;
  }

  public getAll(): readonly EnemySquad[] {
    return this.squads;
  }

  public get(id: number): EnemySquad | null {
    return this.byId.get(id) ?? null;
  }

  /** Spawns one squad directly (used by wave placement and by tests). */
  public spawn(type: EnemySquadType, x: number, y: number, z: number, facing: SquadFacing): EnemySquad {
    const squad = new EnemySquad(this.nextId++, type, this.grid, this.pathfinder, { x, y, z }, facing);
    this.squads.push(squad);
    this.byId.set(squad.id, squad);
    return squad;
  }

  /** Removes a squad and returns the matching destruction event, or null when unknown. */
  public destroy(id: number, cause: DamageCause): EnemyDestroyedEvent | null {
    const squad = this.byId.get(id);
    if (squad === undefined) return null;
    this.byId.delete(id);
    const index = this.squads.indexOf(squad);
    if (index >= 0) this.squads.splice(index, 1);
    return {
      type: "ENEMY_DESTROYED",
      enemyId: squad.id,
      enemyType: squad.type,
      x: squad.x,
      y: squad.y,
      z: squad.z,
      cause
    };
  }

  /** Spawns every group of a wave on its configured coast and reports the new enemies. */
  public spawnWave(waveIndex: number): { events: CombatEvent[]; enemies: EnemySquad[] } {
    const wave = this.config.waves[waveIndex];
    const events: CombatEvent[] = [];
    const enemies: EnemySquad[] = [];
    if (wave === undefined) return { events, enemies };

    const used = new Set<number>();
    for (const group of wave.groups) {
      const cell = this.pickLandingCell(group.side, used);
      if (cell === null) continue;
      used.add(this.grid.getFlatIndex(cell.x, cell.z));
      const facing = squadFacingFromVector(
        this.grid.width * 0.5 - 0.5 - cell.x,
        this.grid.depth * 0.5 - 0.5 - cell.z
      ) ?? SquadFacing.South;
      const enemy = this.spawn(group.type, cell.x, 1, cell.z, facing);
      enemies.push(enemy);
      const spawned: EnemySpawnedEvent = {
        type: "ENEMY_SPAWNED",
        enemyId: enemy.id,
        enemyType: enemy.type,
        x: enemy.x,
        y: enemy.y,
        z: enemy.z
      };
      events.push(spawned);
    }
    return { events, enemies };
  }

  /** Dry standable coastal cells of one side, furthest towards that shore first. */
  public findLandingCells(side: SpawnSide): LandingCell[] {
    const cells: { x: number; z: number; primary: number; secondary: number }[] = [];
    const grid = this.grid;
    for (let z = 1; z < grid.depth - 1; z++) {
      for (let x = 1; x < grid.width - 1; x++) {
        if (!grid.isStandable(x, 1, z)) continue;
        if (grid.waterLevel[grid.getIndex(x, 1, z)] > 0) continue;
        if (!this.touchesSea(x, z)) continue;
        let primary = 0;
        if (side === SpawnSide.East) primary = x;
        else if (side === SpawnSide.West) primary = -x;
        else if (side === SpawnSide.North) primary = -z;
        else primary = z;
        cells.push({ x, z, primary, secondary: z * grid.width + x });
      }
    }
    cells.sort((a, b) => (b.primary - a.primary) || (a.secondary - b.secondary));
    return cells;
  }

  private pickLandingCell(side: SpawnSide, used: Set<number>): LandingCell | null {
    const sides: readonly SpawnSide[] = [
      side, SpawnSide.East, SpawnSide.North, SpawnSide.South, SpawnSide.West
    ];
    for (let s = 0; s < sides.length; s++) {
      const cells = this.findLandingCells(sides[s]);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const key = this.grid.getFlatIndex(cell.x, cell.z);
        if (used.has(key)) continue;
        if (this.isCellOccupied !== undefined && this.isCellOccupied(cell.x, 1, cell.z)) continue;
        if (this.squads.some((squad) => squad.x === cell.x && squad.y === 1 && squad.z === cell.z)) continue;
        return cell;
      }
    }
    return null;
  }

  private touchesSea(x: number, z: number): boolean {
    const grid = this.grid;
    const flat = grid.getFlatIndex(x, z);
    if (grid.seaMask[flat] === 1) return true;
    return (
      (x > 0 && grid.seaMask[grid.getFlatIndex(x - 1, z)] === 1) ||
      (x + 1 < grid.width && grid.seaMask[grid.getFlatIndex(x + 1, z)] === 1) ||
      (z > 0 && grid.seaMask[grid.getFlatIndex(x, z - 1)] === 1) ||
      (z + 1 < grid.depth && grid.seaMask[grid.getFlatIndex(x, z + 1)] === 1)
    );
  }
}
