import { BuildingPlacementPlan } from "../../world/PlacementTypes";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";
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
 * Creates the instance for a building type from its placement plan. Buildings with
 * behaviour of their own get a class; plain timed workshops use Workshop directly.
 */
export function createBuilding(
  type: BuildingType, id: number, plan: BuildingPlacementPlan,
  rotation: BuildingRotation, context: BuildingFactoryContext
): Building {
  const world = context.world;
  const x = plan.x;
  const z = plan.z;
  const elevation = plan.elevation;
  switch (type) {
    case BuildingType.Warehouse:
      return new Warehouse(id, x, z, elevation, rotation, context.devWarehouseCapacity);
    case BuildingType.ForesterHut:
      return new ForesterHut(id, x, z, elevation, world, rotation);
    case BuildingType.WoodcutterHut:
      return new WoodcutterHut(id, x, z, elevation, world, rotation);
    case BuildingType.Sawmill:
      return new Sawmill(id, x, z, elevation, rotation);
    case BuildingType.FishermanHut:
      return new FishermanHut(id, x, z, elevation, rotation);
    case BuildingType.CaneFarm:
      return new CaneFarm(id, x, z, elevation, rotation, world, plan.fields);
    case BuildingType.WheatFarm:
      return new WheatFarm(id, x, z, elevation, rotation, world, plan.fields);
    case BuildingType.Windmill:
      return new Workshop(id, BuildingType.Windmill, x, z, elevation, rotation);
    case BuildingType.Bakery:
      return new Workshop(id, BuildingType.Bakery, x, z, elevation, rotation);
    case BuildingType.PigFarm:
      return new Workshop(id, BuildingType.PigFarm, x, z, elevation, rotation);
    case BuildingType.Smokehouse:
      return new Workshop(id, BuildingType.Smokehouse, x, z, elevation, rotation);
    case BuildingType.Quarry:
      return new Quarry(id, x, z, elevation, world, rotation);
    case BuildingType.Distillery:
      return new Distillery(id, x, z, elevation, rotation);
    case BuildingType.CoalMine:
      return new CoalMine(id, x, z, elevation, rotation);
    case BuildingType.IronMine:
      return new IronMine(id, x, z, elevation, world, rotation);
    case BuildingType.Smeltery:
      return new Smeltery(id, x, z, elevation, rotation);
    case BuildingType.PowderMill:
      return new PowderMill(id, x, z, elevation, rotation);
    case BuildingType.Mint:
      return new Mint(id, x, z, elevation, rotation);
    case BuildingType.Tavern:
      return new Tavern(id, x, z, elevation, rotation);
    case BuildingType.TradingPier:
      return new TradingPier(id, x, z, elevation, rotation, plan.boardwalk);
    case BuildingType.FalconetTurret:
      return new FalconetTurret(id, x, z, elevation, rotation);
    case BuildingType.TownHall:
      return new TownHall(id, x, z, elevation, rotation);
  }
}
