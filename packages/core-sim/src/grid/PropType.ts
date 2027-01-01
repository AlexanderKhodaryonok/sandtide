/** Surface props standing in a walkable cell. 0 means no prop. */
export enum PropType {
  None = 0,
  PalmTree = 1,
  ForestTree = 2,
  Boulder = 3,
  /** Dark ore inclusion marking a SlopeRock cell; it is part of the rock and does not block movement. */
  OreVein = 4,
  /** Tended sugar cane bed; walkers pass through it, but buildings and roads cannot take its cell. */
  SugarCaneCrop = 5,
  /** Granite outcrop for quarries; a non-blocking surface marker that can be built around. */
  GraniteDeposit = 6,
  /** Tended wheat bed; walkers pass through it, but buildings and roads cannot take its cell. */
  WheatCrop = 7
}

/** Physical props stop walkers and occupy their cell; crops and markers are passable. */
export function isBlockingProp(type: PropType): boolean {
  return (
    type === PropType.PalmTree ||
    type === PropType.ForestTree ||
    type === PropType.Boulder
  );
}

/** Crops are passable for workers but block new buildings and roads. */
export function isCropProp(type: PropType): boolean {
  return type === PropType.SugarCaneCrop || type === PropType.WheatCrop;
}

/** Surface props that block construction and road placement even when walkers can cross them. */
export function isConstructionBlockingProp(type: PropType): boolean {
  return isBlockingProp(type) || isCropProp(type);
}

/** Trees can be cleared automatically when a road or building takes their cell. */
export function isTreeProp(type: PropType): boolean {
  return type === PropType.PalmTree || type === PropType.ForestTree;
}
