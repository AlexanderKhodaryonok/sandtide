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

/** Why a building cannot be put where the player asked for it. None when it can. */
export enum BuildRejectReason {
  None = 0,
  /** The footprint would leave the grid. */
  OutOfBounds = 1,
  /** A cell of the footprint has no solid block underneath. */
  NoGround = 2,
  /** A cell of the footprint, or the air above it, holds a block, water or another building. */
  Obstructed = 3,
  /** A unit stands in the footprint. */
  UnitInWay = 4,
  /** The warehouse holds less than the building costs. */
  NotEnoughResources = 5,
  /** This building type is part of the island and cannot be put up by the player. */
  NotBuildable = 6,
  /** A unique building of this type already stands on the island. */
  AlreadyBuilt = 7,
  /** The fixed entrance, its spur or lantern has no clear walkable ground. */
  AccessBlocked = 8,
  /** The ground under the footprint is not one of the allowedTerrains. */
  TerrainNotAllowed = 9,
  /** A fishing hut needs open water near its footprint. */
  NotNearShore = 10,
  /** A quarry or iron mine needs a live deposit within its work radius. */
  NoDeposit = 11,
  /** A quarry or iron mine must stand next to a deposit, not on top of its cells. */
  DepositInFootprint = 12,
  /** A field farm cannot fit all of its circular fields around the footprint. */
  NotEnoughFieldSpace = 13,
  /** A water-footprint building needs its whole footprint over open sea. */
  NotInWater = 14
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
