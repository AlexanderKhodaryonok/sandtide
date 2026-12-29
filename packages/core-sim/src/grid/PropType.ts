/** Surface props standing in a walkable cell. 0 means no prop. */
export enum PropType {
  None = 0,
  PalmTree = 1,
  ForestTree = 2,
  Boulder = 3,
  /** Dark ore inclusion marking a SlopeRock cell; it is part of the rock and does not block movement. */
  OreVein = 4,
  /** Granite outcrop for quarries; a non-blocking surface marker that can be built around. */
  GraniteDeposit = 5
}

/** Physical props stop walkers and occupy their cell; ore veins and granite deposits are markers. */
export function isBlockingProp(type: PropType): boolean {
  return (
    type !== PropType.None &&
    type !== PropType.OreVein &&
    type !== PropType.GraniteDeposit
  );
}

/** Trees can be cleared automatically when a road or building takes their cell. */
export function isTreeProp(type: PropType): boolean {
  return type === PropType.PalmTree || type === PropType.ForestTree;
}
