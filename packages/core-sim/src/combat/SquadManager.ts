import { BuildingManager } from "../economy/buildings/BuildingManager";
import { getSquadRecruitDef, MAX_PLAYER_SQUADS } from "../economy/RecruitmentConfig";
import { RESOURCE_COUNT, ResourceType } from "../economy/resources/Resources";
import { GridPos, Pathfinder } from "../grid/Pathfinder";
import { VoxelGrid } from "../grid/VoxelGrid";
import { MoveStatus } from "../units/Walker";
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
 * Owns the player's garrison: hires squads at the warehouse/pier, keeps them on
 * distinct cells and advances them on the 20 Hz combat tick.
 */
export class SquadManager {
  private readonly squads: PlayerSquad[] = [];
  private readonly byId: Map<number, PlayerSquad> = new Map();
  private nextId = 0;

  constructor(
    private readonly grid: VoxelGrid,
    private readonly pathfinder: Pathfinder,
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

  /**
   * Hires one squad in the tavern: one hire set (Rum + Fish) is taken from the
   * tavern buffer and the shared stock cost (Iron + Planks) from the warehouse.
   */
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

    const squad = new PlayerSquad(
      this.nextId++, type, this.grid, this.pathfinder, spawn, SquadFacing.South
    );
    this.squads.push(squad);
    this.byId.set(squad.id, squad);
    return { reason: SquadRecruitRejectReason.None, squad };
  }

  /** Returns null for an unknown squad; otherwise the Walker outcome of the order. */
  public orderMove(id: number, x: number, y: number, z: number, facing?: SquadFacing): MoveStatus | null {
    const squad = this.get(id);
    if (squad === null) return null;
    return squad.orderMove(x, y, z, facing);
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
          type: "SQUAD_ARRIVED", squadId: squad.id, x: squad.x, y: squad.y, z: squad.z
        };
        events.push(arrived);
      } else if (status === MoveStatus.Blocked) {
        const failed: SquadPathFailedEvent = {
          type: "SQUAD_PATH_FAILED",
          squadId: squad.id,
          x: squad.goalX,
          y: squad.goalY,
          z: squad.goalZ,
          reason: SquadMoveRejectReason.NoPath
        };
        events.push(failed);
      }
    }
    return events;
  }

  /** Nearest dry standable cell to the muster point not taken by another squad. */
  private findSpawnCell(): GridPos | null {
    let best: GridPos | null = null;
    let bestDistance = Infinity;
    for (let y = 1; y < this.grid.height; y++) {
      for (let z = 0; z < this.grid.depth; z++) {
        for (let x = 0; x < this.grid.width; x++) {
          if (!this.grid.isStandable(x, y, z)) continue;
          if (this.grid.waterLevel[this.grid.getIndex(x, y, z)] > 0) continue;
          if (this.isTakenBySquad(x, y, z)) continue;
          const dx = x - SQUAD_RALLY.x;
          const dy = y - SQUAD_RALLY.y;
          const dz = z - SQUAD_RALLY.z;
          const distance = dx * dx + dz * dz + dy * dy * 4;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { x, y, z };
          }
        }
      }
    }
    return best;
  }

  private isTakenBySquad(x: number, y: number, z: number): boolean {
    for (let i = 0; i < this.squads.length; i++) {
      const squad = this.squads[i];
      if (squad.x === x && squad.y === y && squad.z === z) return true;
      if (squad.nextX === x && squad.nextY === y && squad.nextZ === z) return true;
    }
    return false;
  }
}
