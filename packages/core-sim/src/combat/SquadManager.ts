import { BuildingManager } from "../economy/buildings/BuildingManager";
import { getSquadRecruitDef, MAX_PLAYER_SQUADS } from "../economy/RecruitmentConfig";
import { RESOURCE_COUNT, ResourceType } from "../economy/resources/Resources";
import { MoveStatus } from "../units/Walker";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { PlayerSquad } from "./PlayerSquad";
import {
  SquadArrivedEvent,
  SquadEvent,
  SquadMoveRejectReason,
  SquadPathFailedEvent,
  SquadRecruitRejectReason
} from "./SquadEvents";
import {
  isSquadType,
  SQUAD_RALLY,
  SquadFacing,
  SquadType
} from "./SquadTypes";

export interface SquadRecruitResult {
  readonly reason: SquadRecruitRejectReason;
  readonly squad: PlayerSquad | null;
}

/**
 * Owns the player's garrison: hires squads in the tavern, keeps them on distinct
 * heightmap cells and advances them on the 20 Hz combat tick.
 */
export class SquadManager {
  private readonly squads: PlayerSquad[] = [];
  private readonly byId: Map<number, PlayerSquad> = new Map();
  private nextId = 0;

  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager,
    private readonly pathfinder: HeightmapPathfinder,
    private readonly buildings: BuildingManager
  ) {}

  public get count(): number {
    return this.squads.length;
  }

  public getAll(): readonly PlayerSquad[] {
    return this.squads;
  }

  public get(id: number): PlayerSquad | null {
    return this.byId.get(id) ?? null;
  }

  /** Removes a destroyed squad from the roster and movement lookups. */
  public remove(id: number): boolean {
    const squad = this.byId.get(id);
    if (squad === undefined) return false;
    this.byId.delete(id);
    const index = this.squads.indexOf(squad);
    if (index >= 0) this.squads.splice(index, 1);
    return true;
  }

  public recruit(type: SquadType): SquadRecruitResult {
    if (!isSquadType(type)) return { reason: SquadRecruitRejectReason.UnknownType, squad: null };
    if (this.squads.length >= MAX_PLAYER_SQUADS) {
      return { reason: SquadRecruitRejectReason.LimitReached, squad: null };
    }
    const tavern = this.buildings.tavern;
    if (tavern === null) return { reason: SquadRecruitRejectReason.NoTavern, squad: null };

    const cost = getSquadRecruitDef(type).cost;
    const hub = this.buildings.hub;
    if (hub === null) return { reason: SquadRecruitRejectReason.NotEnoughResources, squad: null };
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (hub.getGoodsCount(r as ResourceType) < cost[r]) {
        return { reason: SquadRecruitRejectReason.NotEnoughResources, squad: null };
      }
    }
    if (tavern.getAvailableHires() < 1) {
      return { reason: SquadRecruitRejectReason.NotEnoughResources, squad: null };
    }

    const spawn = this.findSpawnCell();
    if (spawn === null) return { reason: SquadRecruitRejectReason.NoRoom, squad: null };

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (cost[r] > 0) hub.takeGoods(r as ResourceType, cost[r]);
    }
    tavern.consumeHire();

    const squad = this.spawn(type, spawn.x, spawn.z, SquadFacing.South);
    return { reason: SquadRecruitRejectReason.None, squad };
  }

  /** Places one living squad on a cell; recruitment and tests use this explicit entry point. */
  public spawn(type: SquadType, x: number, z: number, facing: SquadFacing): PlayerSquad {
    const squad = new PlayerSquad(
      this.nextId++, type, this.world, this.objects, this.pathfinder, { x, z }, facing
    );
    this.squads.push(squad);
    this.byId.set(squad.id, squad);
    return squad;
  }

  /** Returns null for an unknown squad; otherwise the Walker outcome of the order. */
  public orderMove(id: number, x: number, z: number, facing?: SquadFacing): MoveStatus | null {
    const squad = this.get(id);
    if (squad === null) return null;
    return squad.orderMove(x, z, facing);
  }

  /** Advances every free squad by one combat tick and reports arrivals and lost routes. */
  public step(tickMs: number, isHeld?: (squad: PlayerSquad) => boolean): SquadEvent[] {
    const events: SquadEvent[] = [];
    for (let i = 0; i < this.squads.length; i++) {
      const squad = this.squads[i];
      if (isHeld !== undefined && isHeld(squad)) continue;
      const status = squad.step(tickMs);
      if (status === MoveStatus.Arrived) {
        const arrived: SquadArrivedEvent = {
          type: "SQUAD_ARRIVED", squadId: squad.id, x: squad.x, z: squad.z
        };
        events.push(arrived);
      } else if (status === MoveStatus.Blocked) {
        const failed: SquadPathFailedEvent = {
          type: "SQUAD_PATH_FAILED",
          squadId: squad.id,
          x: squad.goalX,
          z: squad.goalZ,
          reason: SquadMoveRejectReason.NoPath
        };
        events.push(failed);
      }
    }
    return events;
  }

  /** Nearest standable cell to the rally point not taken by another squad. */
  private findSpawnCell(): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDistance = Infinity;
    for (let z = 0; z < this.world.depth; z++) {
      for (let x = 0; x < this.world.width; x++) {
        if (!this.pathfinder.isWalkable(x, z)) continue;
        if (this.isTakenBySquad(x, z)) continue;
        const dx = x - SQUAD_RALLY.x;
        const dz = z - SQUAD_RALLY.z;
        const distance = dx * dx + dz * dz;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { x, z };
        }
      }
    }
    return best;
  }

  private isTakenBySquad(x: number, z: number): boolean {
    for (let i = 0; i < this.squads.length; i++) {
      const squad = this.squads[i];
      if (squad.x === x && squad.z === z) return true;
      if (squad.nextX === x && squad.nextZ === z) return true;
    }
    return false;
  }
}
