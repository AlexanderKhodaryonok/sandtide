import { BlockType, BuildingType, createStartStock } from "@sandtide/core-sim";
import { create } from "zustand";

interface GameState {
  selectedBlock: BlockType;
  /** The building the next left click puts up; null while a block tool is in hand. */
  selectedBuilding: BuildingType | null;
  /** Units of each resource in the warehouse, by ResourceType. Mirrored from the sim at 4 Hz. */
  stock: number[];
  /** Carriers working the island. */
  carriers: number;
  sluiceTriggerCounter: number;
  setSelectedBlock: (b: BlockType) => void;
  setSelectedBuilding: (b: BuildingType | null) => void;
  setEconomy: (stock: number[], carriers: number) => void;
  triggerSluices: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  selectedBlock: BlockType.DrySand,
  selectedBuilding: null,
  stock: Array.from(createStartStock()),
  carriers: 0,
  sluiceTriggerCounter: 0,
  setSelectedBlock: (selectedBlock) => set({ selectedBlock, selectedBuilding: null }),
  setSelectedBuilding: (selectedBuilding) => set({ selectedBuilding }),
  setEconomy: (stock, carriers) => set({ stock, carriers }),
  triggerSluices: () => set((s) => ({ sluiceTriggerCounter: s.sluiceTriggerCounter + 1 }))
}));
