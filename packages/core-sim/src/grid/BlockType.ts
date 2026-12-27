export enum BlockType {
  Air = 0,
  DrySand = 1,
  WetSand = 2,
  DriftwoodPlank = 3,
  SluiceClosed = 4,
  SluiceOpen = 5,
  Doubloon = 6
}

export function isSolidBlock(type: BlockType): boolean {
  return (
    type === BlockType.DrySand ||
    type === BlockType.WetSand ||
    type === BlockType.DriftwoodPlank ||
    type === BlockType.SluiceClosed
  );
}

export function isClimbableBlock(type: BlockType): boolean {
  return type === BlockType.DriftwoodPlank;
}
