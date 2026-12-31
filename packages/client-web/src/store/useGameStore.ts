import {
  BlockType,
  BuildingRotation,
  BuildingType,
  RESOURCE_COUNT,
  getBuildingDef,
  SIEGE_CONFIG,
  SiegeOutcome,
  SiegePhase,
  SquadFacing,
  SquadType,
  TradeOffer
} from "@sandtide/core-sim";
import { create } from "zustand";
import { stepBuildingRotation } from "../utils/buildingRotation";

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

/** One placed building mirrored into the HUD at 4 Hz, for extra-carrier hiring. */
export interface BuildingHud {
  readonly id: number;
  readonly label: string;
  readonly x: number;
  readonly z: number;
  readonly carriers: number;
  readonly hasRoad: boolean;
}

/** One trading pier and its live exchange state, mirrored into the HUD at 4 Hz. */
export interface TradingPierHud {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly offer: TradeOffer;
  readonly inputUnits: number;
  readonly inputMax: number;
  readonly outputUnits: number;
  readonly outputMax: number;
  readonly working: boolean;
  readonly canChangeOffer: boolean;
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
  /** Quarter turns applied to the building ghost until it is placed. */
  placementRotation: BuildingRotation;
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
  /** Whether a tavern stands on the island. */
  hasTavern: boolean;
  /** Complete hire sets stocked in the tavern input buffer. */
  tavernHires: number;
  /** Placed buildings with their carrier counts, mirrored for the carrier hire picker. */
  buildings: BuildingHud[];
  /** Trading piers on the island with their active offers and buffer fills. */
  tradingPiers: TradingPierHud[];
  /** Siege phase, wave, town hall and enemy status. */
  siege: SiegeHud;
  sluiceTriggerCounter: number;
  /** Trigger-link mode: click a doubloon, then the sluice it should open. */
  linkMode: boolean;
  /** Road tool in hand: LMB drags a vector road, RMB removes the nearest public edge. */
  roadTool: boolean;
  setSelectedBlock: (b: BlockType) => void;
  setSelectedBuilding: (b: BuildingType | null) => void;
  rotatePlacement: (delta: number) => void;
  selectSquad: (id: number | null) => void;
  setRoadTool: (on: boolean) => void;
  syncSquads: (squads: SquadHud[]) => void;
  setEconomy: (
    stock: number[], carriers: number, hasWarehouse: boolean, hasTownHall: boolean,
    hasTavern: boolean, tavernHires: number, buildings: BuildingHud[]
  ) => void;
  syncTradingPiers: (piers: TradingPierHud[]) => void;
  syncSiege: (siege: SiegeHud) => void;
  triggerSluices: () => void;
  setLinkMode: (on: boolean) => void;
  /** Back to a fresh island after a restart. */
  resetGame: () => void;
}

const TOWN_HALL_MAX_HP = getBuildingDef(BuildingType.TownHall).maxHp;

function emptyStock(): number[] {
  return new Array<number>(RESOURCE_COUNT).fill(0);
}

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
  placementRotation: BuildingRotation.None,
  selectedSquadId: null,
  squads: [],
  stock: emptyStock(),
  carriers: 0,
  hasWarehouse: false,
  hasTownHall: false,
  hasTavern: false,
  tavernHires: 0,
  buildings: [],
  tradingPiers: [],
  siege: INITIAL_SIEGE,
  sluiceTriggerCounter: 0,
  linkMode: false,
  roadTool: false,
  setSelectedBlock: (selectedBlock) =>
    set({
      selectedBlock, selectedBuilding: null, placementRotation: BuildingRotation.None,
      selectedSquadId: null, linkMode: false, roadTool: false
    }),
  setSelectedBuilding: (selectedBuilding) =>
    set((s) => ({
      selectedBuilding,
      placementRotation: BuildingRotation.None,
      roadTool: false,
      linkMode: selectedBuilding !== null ? false : s.linkMode,
      selectedSquadId: selectedBuilding !== null ? null : s.selectedSquadId
    })),
  rotatePlacement: (delta) =>
    set((s) => s.selectedBuilding === null
      ? {}
      : { placementRotation: stepBuildingRotation(s.placementRotation, delta) }),
  selectSquad: (selectedSquadId) =>
    set((s) => ({
      selectedSquadId,
      roadTool: selectedSquadId !== null ? false : s.roadTool,
      selectedBuilding: selectedSquadId !== null ? null : s.selectedBuilding,
      placementRotation: selectedSquadId !== null ? BuildingRotation.None : s.placementRotation,
      linkMode: selectedSquadId !== null ? false : s.linkMode
    })),
  setRoadTool: (roadTool) =>
    set((s) => ({
      roadTool,
      selectedBuilding: roadTool ? null : s.selectedBuilding,
      placementRotation: roadTool ? BuildingRotation.None : s.placementRotation,
      selectedSquadId: roadTool ? null : s.selectedSquadId,
      linkMode: roadTool ? false : s.linkMode
    })),
  syncSquads: (squads) =>
    set((s) => ({
      squads,
      selectedSquadId:
        s.selectedSquadId !== null && squads.some((squad) => squad.id === s.selectedSquadId)
          ? s.selectedSquadId
          : null
    })),
  setEconomy: (stock, carriers, hasWarehouse, hasTownHall, hasTavern, tavernHires, buildings) =>
    set({ stock, carriers, hasWarehouse, hasTownHall, hasTavern, tavernHires, buildings }),
  syncTradingPiers: (tradingPiers) => set({ tradingPiers }),
  syncSiege: (siege) => set({ siege }),
  triggerSluices: () => set((s) => ({ sluiceTriggerCounter: s.sluiceTriggerCounter + 1 })),
  setLinkMode: (linkMode) =>
    set((s) => ({
      linkMode,
      roadTool: linkMode ? false : s.roadTool,
      selectedBuilding: linkMode ? null : s.selectedBuilding,
      placementRotation: linkMode ? BuildingRotation.None : s.placementRotation,
      selectedSquadId: linkMode ? null : s.selectedSquadId
    })),
  resetGame: () =>
    set({
      selectedBlock: BlockType.DrySand,
      selectedBuilding: null,
      placementRotation: BuildingRotation.None,
      selectedSquadId: null,
      squads: [],
      stock: emptyStock(),
      carriers: 0,
      hasWarehouse: false,
      hasTownHall: false,
      hasTavern: false,
      tavernHires: 0,
      buildings: [],
      tradingPiers: [],
      siege: INITIAL_SIEGE,
      sluiceTriggerCounter: 0,
      linkMode: false,
      roadTool: false
    })
}));
