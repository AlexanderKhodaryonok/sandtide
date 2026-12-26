import { BlockType } from "@sandtide/core-sim";
import { create } from "zustand";

interface GameState {
  selectedBlock: BlockType;
  sluiceTriggerCounter: number;
  setSelectedBlock: (b: BlockType) => void;
  triggerSluices: () => void;
}

export const useGameStore = create<GameState>((set) => ({
  selectedBlock: BlockType.DrySand,
  sluiceTriggerCounter: 0,
  setSelectedBlock: (selectedBlock) => set({ selectedBlock }),
  triggerSluices: () => set((s) => ({ sluiceTriggerCounter: s.sluiceTriggerCounter + 1 }))
}));
