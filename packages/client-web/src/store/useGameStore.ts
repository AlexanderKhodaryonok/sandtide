import { BlockType, BuildingType, createStartStock, SquadFacing, SquadType } from "@sandtide/core-sim";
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
  sluiceTriggerCounter: number;
  setSelectedBlock: (b: BlockType) => void;
  setSelectedBuilding: (b: BuildingType | null) => void;
  selectSquad: (id: number | null) => void;
  syncSquads: (squads: SquadHud[]) => void;
  setEconomy: (stock: number[], carriers: number) => void;
  triggerSluices: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  selectedBlock: BlockType.DrySand,
  selectedBuilding: null,
  selectedSquadId: null,
  squads: [],
  stock: Array.from(createStartStock()),
  carriers: 0,
  sluiceTriggerCounter: 0,
  setSelectedBlock: (selectedBlock) => set({ selectedBlock, selectedBuilding: null, selectedSquadId: null }),
  setSelectedBuilding: (selectedBuilding) =>
    set((s) => ({ selectedBuilding, selectedSquadId: selectedBuilding !== null ? null : s.selectedSquadId })),
  selectSquad: (selectedSquadId) =>
    set((s) => ({
      selectedSquadId,
      selectedBuilding: selectedSquadId !== null ? null : s.selectedBuilding
    })),
  syncSquads: (squads) =>
    set((s) => ({
      squads,
      selectedSquadId:
        s.selectedSquadId !== null && squads.some((squad) => squad.id === s.selectedSquadId)
          ? s.selectedSquadId
          : null
    })),
  setEconomy: (stock, carriers) => set({ stock, carriers }),
  triggerSluices: () => set((s) => ({ sluiceTriggerCounter: s.sluiceTriggerCounter + 1 }))
}));
