import { findBoardwalkPlan } from "./Boardwalk";
import { Building } from "./Building";
import { BuildingRotation, BuildingType, getBuildingDef } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";
import { CaneFarm } from "./CaneFarm";
import { CoalMine } from "./CoalMine";
import { Distillery } from "./Distillery";
import { FalconetTurret } from "./FalconetTurret";
import { FishermanHut } from "./FishermanHut";
import { ForesterHut } from "./ForesterHut";
import { IronMine } from "./IronMine";
import { Mint } from "./Mint";
import { PowderMill } from "./PowderMill";
import { Quarry } from "./Quarry";
import { Sawmill } from "./Sawmill";
import { Smeltery } from "./Smeltery";
import { Tavern } from "./Tavern";
import { TownHall } from "./TownHall";
import { TradingPier } from "./TradingPier";
import { Warehouse } from "./Warehouse";
import { WheatFarm } from "./WheatFarm";
import { WoodcutterHut } from "./WoodcutterHut";
import { Workshop } from "./Workshop";

/** Services a new building instance is wired into. */
export interface BuildingFactoryContext {
  readonly world: BuildingWorld;
  /** Storage the warehouse gets in developer mode; -1 for the configured capacity. */
  readonly devWarehouseCapacity: number;
}

/**
 * Creates the instance for a building type. Buildings with behaviour of their own get a
 * class; plain timed workshops (Windmill, Bakery, PigFarm, Smokehouse) use Workshop directly.
 */
export function createBuilding(
  type: BuildingType, id: number, x: number, y: number, z: number,
  rotation: BuildingRotation, context: BuildingFactoryContext
): Building {
  const world = context.world;
  switch (type) {
    case BuildingType.Warehouse:
      return new Warehouse(id, x, y, z, rotation, context.devWarehouseCapacity);
    case BuildingType.ForesterHut:
      return new ForesterHut(id, x, y, z, world, rotation);
    case BuildingType.WoodcutterHut:
      return new WoodcutterHut(id, x, y, z, world, rotation);
    case BuildingType.Sawmill:
      return new Sawmill(id, x, y, z, rotation);
    case BuildingType.FishermanHut:
      return new FishermanHut(id, x, y, z, rotation);
    case BuildingType.CaneFarm:
      return new CaneFarm(id, x, y, z, world, rotation);
    case BuildingType.WheatFarm:
      return new WheatFarm(id, x, y, z, world, rotation);
    case BuildingType.Windmill:
      return new Workshop(id, BuildingType.Windmill, x, y, z, rotation);
    case BuildingType.Bakery:
      return new Workshop(id, BuildingType.Bakery, x, y, z, rotation);
    case BuildingType.PigFarm:
      return new Workshop(id, BuildingType.PigFarm, x, y, z, rotation);
    case BuildingType.Smokehouse:
      return new Workshop(id, BuildingType.Smokehouse, x, y, z, rotation);
    case BuildingType.Quarry:
      return new Quarry(id, x, y, z, world, rotation);
    case BuildingType.Distillery:
      return new Distillery(id, x, y, z, rotation);
    case BuildingType.CoalMine:
      return new CoalMine(id, x, y, z, rotation);
    case BuildingType.IronMine:
      return new IronMine(id, x, y, z, world, rotation);
    case BuildingType.Smeltery:
      return new Smeltery(id, x, y, z, rotation);
    case BuildingType.PowderMill:
      return new PowderMill(id, x, y, z, rotation);
    case BuildingType.Mint:
      return new Mint(id, x, y, z, rotation);
    case BuildingType.Tavern:
      return new Tavern(id, x, y, z, rotation);
    case BuildingType.TradingPier:
      return new TradingPier(
        id, x, y, z, rotation,
        findBoardwalkPlan(world.grid, getBuildingDef(type), x, y, z, rotation)
      );
    case BuildingType.FalconetTurret:
      return new FalconetTurret(id, x, y, z, rotation);
    case BuildingType.TownHall:
      return new TownHall(id, x, y, z, rotation);
  }
}
