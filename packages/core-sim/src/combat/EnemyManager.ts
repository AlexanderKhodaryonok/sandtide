import { EventLog } from "../utils/EventLog";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { SpawnSide } from "./CombatConfig";
import { CombatEvent, DamageCause, EnemyDestroyedEvent, EnemySpawnedEvent } from "./CombatEvents";
import { EnemySquad } from "./EnemySquad";
import { EnemySquadType } from "./EnemySquadTypes";
import { SquadFacing } from "./SquadTypes";

interface LandingCell {
  readonly x: number;
  readonly z: number;
}

/** Owns the hostile squads and spawns them on walkable heightmap cells on request. */
export class EnemyManager {
  private readonly squads: EnemySquad[] = [];
  private readonly byId: Map<number, EnemySquad> = new Map();
  private readonly changes = new EventLog<EnemySpawnedEvent>();
  private nextId = 0;

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager,
    private readonly pathfinder: HeightmapPathfinder,
    private readonly isCellOccupied?: (x: number, z: number) => boolean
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

  public drainEvents(): CombatEvent[] {
    return this.changes.drain();
  }

  /** Spawns one squad on a cell (the future expedition system and tests use this). */
  public spawn(type: EnemySquadType, x: number, z: number, facing: SquadFacing): EnemySquad {
    const squad = new EnemySquad(
      this.nextId++, type, this.world, this.objects, this.pathfinder, { x, z }, facing
    );
    this.squads.push(squad);
    this.byId.set(squad.id, squad);
    this.changes.push({
      type: "ENEMY_SPAWNED",
      enemyId: squad.id,
      enemyType: squad.type,
      x: squad.x,
      z: squad.z
    });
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
      z: squad.z,
      cause
    };
  }

  /** Walkable coastal cells of one side, furthest towards that shore first. */
  public findLandingCells(side: SpawnSide): LandingCell[] {
    const cells: { x: number; z: number; primary: number; secondary: number }[] = [];
    const world = this.world;
    for (let z = 1; z < world.depth - 1; z++) {
      for (let x = 1; x < world.width - 1; x++) {
        if (!this.pathfinder.isWalkable(x, z)) continue;
        if (!this.touchesSea(x, z)) continue;
        let primary = 0;
        if (side === SpawnSide.East) primary = x;
        else if (side === SpawnSide.West) primary = -x;
        else if (side === SpawnSide.North) primary = -z;
        else primary = z;
        cells.push({ x, z, primary, secondary: z * world.width + x });
      }
    }
    cells.sort((a, b) => (b.primary - a.primary) || (a.secondary - b.secondary));
    return cells;
  }

  public pickLandingCell(side: SpawnSide, used: Set<number>): LandingCell | null {
    const sides: readonly SpawnSide[] = [
      side, SpawnSide.East, SpawnSide.North, SpawnSide.South, SpawnSide.West
    ];
    for (let s = 0; s < sides.length; s++) {
      const cells = this.findLandingCells(sides[s]);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const key = this.world.flatIndex(cell.x, cell.z);
        if (used.has(key)) continue;
        if (this.isCellOccupied !== undefined && this.isCellOccupied(cell.x, cell.z)) continue;
        if (this.squads.some((squad) => squad.x === cell.x && squad.z === cell.z)) continue;
        return cell;
      }
    }
    return null;
  }

  private touchesSea(x: number, z: number): boolean {
    const world = this.world;
    const flat = world.flatIndex(x, z);
    if (world.isSeaFlat(flat)) return true;
    return (
      (x > 0 && world.isSeaFlat(world.flatIndex(x - 1, z))) ||
      (x + 1 < world.width && world.isSeaFlat(world.flatIndex(x + 1, z))) ||
      (z > 0 && world.isSeaFlat(world.flatIndex(x, z - 1))) ||
      (z + 1 < world.depth && world.isSeaFlat(world.flatIndex(x, z + 1)))
    );
  }
}
