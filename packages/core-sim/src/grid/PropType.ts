/** Surface props standing in a walkable cell. 0 means no prop. */
export enum PropType {
  None = 0,
  PalmTree = 1,
  ForestTree = 2,
  Boulder = 3,
  /** Dark ore inclusion marking a SlopeRock cell; it is part of the rock and does not block movement. */
  OreVein = 4,
  /** Stone outcrop for quarries; a non-blocking surface marker that can be built over. */
  StoneDeposit = 5
}

/** Physical props stop walkers and occupy their cell; ore veins and stone deposits are markers. */
export function isBlockingProp(type: PropType): boolean {
  return (
    type !== PropType.None &&
    type !== PropType.OreVein &&
    type !== PropType.StoneDeposit
  );
}
