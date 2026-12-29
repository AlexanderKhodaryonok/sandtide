import { BlockType } from "../../grid/BlockType";

/** Natural ground families buildings can require in economy.json. */
export enum TerrainType {
  Beach = 0,
  Grove = 1,
  Rock = 2
}

export function terrainFromName(name: string): TerrainType | null {
  if (name === "Beach") return TerrainType.Beach;
  if (name === "Grove") return TerrainType.Grove;
  if (name === "Rock") return TerrainType.Rock;
  return null;
}

/** Terrain family of a supporting block, or null for artificial/non-ground blocks. */
export function terrainOfBlock(block: BlockType): TerrainType | null {
  if (block === BlockType.DrySand || block === BlockType.WetSand) return TerrainType.Beach;
  if (block === BlockType.GrassSoil) return TerrainType.Grove;
  if (block === BlockType.SlopeRock) return TerrainType.Rock;
  return null;
}
