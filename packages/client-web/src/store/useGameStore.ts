import {
  BlockType,
  BuildingType,
  getBuildingDef,
  SIEGE_CONFIG,
  SiegeOutcome,
  SiegePhase,
  SquadFacing,
  SquadType
} from "@sandtide/core-sim";
import { create } from "zustand";

/** One squad as mirrored into the HUD at 4 Hz. */
export interface SquadHud {
  readonly id: number;
  readonly type: SquadType;
  readonly aliveCount: number;
  readonly totalHp: number;
  readonly maxHp: number;
  readonly facing: SquadFacing;
  readonly isMoving: boolean;
}

/** Siege status mirrored into the HUD at 4 Hz. */
export interface SiegeHud {
  readonly phase: SiegePhase;
  readonly outcome: SiegeOutcome;
  readonly waveNumber: number;
  readonly waveCount: number;
  readonly townHallHp: number;
  readonly townHallMaxHp: number;
  readonly enemyCount: number;
}

interface GameState {
  selectedBlock: BlockType;
  /** The building the next left click puts up; null while a block tool is in hand. */
  selectedBuilding: BuildingType | null;
  /** The squad taking move orders; null while in build mode. */
  selectedSquadId: number | null;
  /** Player squads working the island. */
  squads: SquadHud[];
  /** Units of each resource in the warehouse, by ResourceType. Mirrored from the sim at 4 Hz. */
  stock: number[];
  /** Carriers working the island. */
  carriers: number;
  /** Whether the player has already placed the main warehouse. */
  hasWarehouse: boolean;
  /** Whether the player has already placed the town hall. */
  hasTownHall: boolean;
  /** Siege phase, wave, town hall and enemy status. */
  siege: SiegeHud;
  sluiceTriggerCounter: number;
  /** Trigger-link mode: click a doubloon, then the sluice it should open. */
  linkMode: boolean;
  /** Trail brush in hand: LMB paints a sand trail, RMB erases it. */
  trailTool: boolean;
  setSelectedBlock: (b: BlockType) => void;
  setSelectedBuilding: (b: BuildingType | null) => void;
  selectSquad: (id: number | null) => void;
  setTrailTool: (on: boolean) => void;
  syncSquads: (squads: SquadHud[]) => void;
  setEconomy: (stock: number[], carriers: number, hasWarehouse: boolean, hasTownHall: boolean) => void;
  syncSiege: (siege: SiegeHud) => void;
  triggerSluices: () => void;
  setLinkMode: (on: boolean) => void;
  /** Back to a fresh island after a restart. */
  resetGame: () => void;
}

const TOWN_HALL_MAX_HP = getBuildingDef(BuildingType.TownHall).maxHp;

const INITIAL_SIEGE: SiegeHud = {
  phase: SiegePhase.Build,
  outcome: SiegeOutcome.Ongoing,
  waveNumber: 1,
  waveCount: SIEGE_CONFIG.waves.length,
  townHallHp: 0,
  townHallMaxHp: TOWN_HALL_MAX_HP,
  enemyCount: 0
};

export const useGameStore = create<GameState>((set) => ({
  selectedBlock: BlockType.DrySand,
  selectedBuilding: null,
  selectedSquadId: null,
  squads: [],
  stock: [0, 0, 0],
  carriers: 0,
  hasWarehouse: false,
  hasTownHall: false,
  siege: INITIAL_SIEGE,
  sluiceTriggerCounter: 0,
  linkMode: false,
  trailTool: false,
  setSelectedBlock: (selectedBlock) =>
    set({
      selectedBlock, selectedBuilding: null, selectedSquadId: null, linkMode: false, trailTool: false
    }),
  setSelectedBuilding: (selectedBuilding) =>
    set((s) => ({
      selectedBuilding,
      trailTool: false,
      linkMode: selectedBuilding !== null ? false : s.linkMode,
      selectedSquadId: selectedBuilding !== null ? null : s.selectedSquadId
    })),
  selectSquad: (selectedSquadId) =>
    set((s) => ({
      selectedSquadId,
      trailTool: selectedSquadId !== null ? false : s.trailTool,
      selectedBuilding: selectedSquadId !== null ? null : s.selectedBuilding,
      linkMode: selectedSquadId !== null ? false : s.linkMode
    })),
  setTrailTool: (trailTool) =>
    set((s) => ({
      trailTool,
      selectedBuilding: trailTool ? null : s.selectedBuilding,
      selectedSquadId: trailTool ? null : s.selectedSquadId,
      linkMode: trailTool ? false : s.linkMode
    })),
  syncSquads: (squads) =>
    set((s) => ({
      squads,
      selectedSquadId:
        s.selectedSquadId !== null && squads.some((squad) => squad.id === s.selectedSquadId)
          ? s.selectedSquadId
          : null
    })),
  setEconomy: (stock, carriers, hasWarehouse, hasTownHall) =>
    set({ stock, carriers, hasWarehouse, hasTownHall }),
  syncSiege: (siege) => set({ siege }),
  triggerSluices: () => set((s) => ({ sluiceTriggerCounter: s.sluiceTriggerCounter + 1 })),
  setLinkMode: (linkMode) =>
    set((s) => ({
      linkMode,
      trailTool: linkMode ? false : s.trailTool,
      selectedBuilding: linkMode ? null : s.selectedBuilding,
      selectedSquadId: linkMode ? null : s.selectedSquadId
    })),
  resetGame: () =>
    set({
      selectedBlock: BlockType.DrySand,
      selectedBuilding: null,
      selectedSquadId: null,
      squads: [],
      stock: [0, 0, 0],
      carriers: 0,
      hasWarehouse: false,
      hasTownHall: false,
      siege: INITIAL_SIEGE,
      sluiceTriggerCounter: 0,
      linkMode: false,
      trailTool: false
    })
}));
