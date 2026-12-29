export enum BlockType {
  Air = 0,
  DrySand = 1,
  WetSand = 2,
  DriftwoodPlank = 3,
  SluiceClosed = 4,
  SlopeRock = 5,
  GrassSoil = 6,
  CliffRock = 7,
  SluiceOpen = 8,
  Doubloon = 9
}

export function isSlopeOrCliffBlock(type: BlockType): boolean {
  return type === BlockType.SlopeRock || type === BlockType.CliffRock;
}

export function isSolidBlock(type: BlockType): boolean {
  return (
    type === BlockType.DrySand ||
    type === BlockType.WetSand ||
    type === BlockType.DriftwoodPlank ||
    type === BlockType.SluiceClosed ||
    type === BlockType.SlopeRock ||
    type === BlockType.GrassSoil ||
    type === BlockType.CliffRock
  );
}

/** Planks, the dense sod of the grove and the terraced slope rock can be climbed; cliffs cannot. */
export function isClimbableBlock(type: BlockType): boolean {
  return (
    type === BlockType.DriftwoodPlank ||
    type === BlockType.GrassSoil ||
    type === BlockType.SlopeRock
  );
}

/** Natural island ground that can carry a stone deposit for quarries. */
export function isNaturalGround(type: BlockType): boolean {
  return (
    type === BlockType.DrySand ||
    type === BlockType.WetSand ||
    type === BlockType.GrassSoil ||
    type === BlockType.SlopeRock
  );
}
