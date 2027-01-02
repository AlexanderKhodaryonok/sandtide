export enum BuildingType {
  Warehouse = 0,
  Sawmill = 1,
  Distillery = 2,
  Quarry = 3,
  FalconetTurret = 4,
  TownHall = 5,
  ForesterHut = 6,
  WoodcutterHut = 7,
  FishermanHut = 8,
  CaneFarm = 9,
  CoalMine = 10,
  Smeltery = 11,
  PowderMill = 12,
  IronMine = 13,
  Tavern = 14,
  Mint = 15,
  TradingPier = 16,
  WheatFarm = 17,
  Windmill = 18,
  Bakery = 19,
  PigFarm = 20,
  Smokehouse = 21
}

export enum BuildingAccessSide {
  South = 0,
  East = 1,
  North = 2,
  West = 3
}

/**
 * Quarter turns of the whole building around the centre of its footprint.
 * Step +1 maps base South to East, East to North, and so on: it matches a
 * positive rotation around Three.js +Y, so models and access spin together.
 */
export enum BuildingRotation {
  None = 0,
  QuarterTurn = 1,
  HalfTurn = 2,
  ThreeQuarterTurns = 3
}
