import {
  BuildingRotation,
  BuildingType,
  PlaceRejectReason,
  RESOURCE_COUNT,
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

interface GameState {
  /** The building the next left click puts up; null when no placement tool is active. */
  selectedBuilding: BuildingType | null;
  /** Quarter turns applied to the building ghost until it is placed. */
  placementRotation: BuildingRotation;
  /** Core placement verdict under the pointer, mirrored for the hint text. */
  placementReason: PlaceRejectReason | null;
  /** The squad taking move orders; null while not commanding a squad. */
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
  /** Road tool in hand: LMB drags a road, RMB removes a road cell. */
  roadTool: boolean;
  setSelectedBuilding: (b: BuildingType | null) => void;
  rotatePlacement: (delta: number) => void;
  setPlacementReason: (reason: PlaceRejectReason | null) => void;
  selectSquad: (id: number | null) => void;
  setRoadTool: (on: boolean) => void;
  syncSquads: (squads: SquadHud[]) => void;
  setEconomy: (
    stock: number[], carriers: number, hasWarehouse: boolean, hasTownHall: boolean,
    hasTavern: boolean, tavernHires: number, buildings: BuildingHud[]
  ) => void;
  syncTradingPiers: (piers: TradingPierHud[]) => void;
  resetGame: () => void;
}

function emptyStock(): number[] {
  return new Array<number>(RESOURCE_COUNT).fill(0);
}

const BUILDING_COUNT_DEFAULTS = {
  selectedBuilding: null,
  placementRotation: BuildingRotation.None,
  placementReason: null,
  selectedSquadId: null,
  roadTool: false
} as const;

export const useGameStore = create<GameState>((set) => ({
  ...BUILDING_COUNT_DEFAULTS,
  squads: [],
  stock: emptyStock(),
  carriers: 0,
  hasWarehouse: false,
  hasTownHall: false,
  hasTavern: false,
  tavernHires: 0,
  buildings: [],
  tradingPiers: [],
  setSelectedBuilding: (selectedBuilding) =>
    set((s) => ({
      selectedBuilding,
      placementRotation: BuildingRotation.None,
      placementReason: null,
      roadTool: false,
      selectedSquadId: selectedBuilding !== null ? null : s.selectedSquadId
    })),
  rotatePlacement: (delta) =>
    set((s) => s.selectedBuilding === null
      ? {}
      : {
        placementRotation: stepBuildingRotation(s.placementRotation, delta),
        placementReason: null
      }),
  setPlacementReason: (placementReason) => set({ placementReason }),
  selectSquad: (selectedSquadId) =>
    set((s) => ({
      selectedSquadId,
      roadTool: selectedSquadId !== null ? false : s.roadTool,
      selectedBuilding: selectedSquadId !== null ? null : s.selectedBuilding,
      placementReason: selectedSquadId !== null ? null : s.placementReason,
      placementRotation: selectedSquadId !== null ? BuildingRotation.None : s.placementRotation
    })),
  setRoadTool: (roadTool) =>
    set((s) => ({
      roadTool,
      selectedBuilding: roadTool ? null : s.selectedBuilding,
      placementReason: roadTool ? null : s.placementReason,
      placementRotation: roadTool ? BuildingRotation.None : s.placementRotation,
      selectedSquadId: roadTool ? null : s.selectedSquadId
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
  resetGame: () =>
    set({
      ...BUILDING_COUNT_DEFAULTS,
      selectedBuilding: null,
      squads: [],
      stock: emptyStock(),
      carriers: 0,
      hasWarehouse: false,
      hasTownHall: false,
      hasTavern: false,
      tavernHires: 0,
      buildings: [],
      tradingPiers: []
    })
}));
