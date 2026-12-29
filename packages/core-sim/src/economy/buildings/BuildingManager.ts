import { BlockType, isSolidBlock } from "../../grid/BlockType";
import { PropType } from "../../grid/PropType";
import { NO_BUILDING, VoxelGrid } from "../../grid/VoxelGrid";
import { RESOURCE_COUNT, ResourceType, createStartStock } from "../resources/Resources";
import { Building } from "./Building";
import {
  CellOccupancy, SpawnCell, findCarrierSpawnCell, isAccessClear
} from "./BuildingAccess";
import { BuildRejectReason, BuildingType, getBuildingDef } from "./BuildingDef";
import { terrainOfBlock } from "./Terrain";
import { Distillery } from "./Distillery";
import { FalconetTurret } from "./FalconetTurret";
import { Quarry } from "./Quarry";
import { Sawmill } from "./Sawmill";
import { TownHall } from "./TownHall";
import { Warehouse } from "./Warehouse";

/**
 * The buildings standing on the island, by id, and the rules for putting up another
 * one: it needs free cells on solid ground, and the warehouse pays for it. The island
 * starts empty; the player places the warehouse and the town hall themselves.
 */
export class BuildingManager {
  private readonly buildings: Building[] = [];
  private readonly byId: Map<number, Building> = new Map<number, Building>();
  private hubBuilding: Warehouse | null = null;
  private townHallBuilding: TownHall | null = null;
  private nextId = 0;

  constructor(private readonly grid: VoxelGrid) {}

  /** The warehouse every delivery starts or ends at, or null until the player builds one. */
  public get hub(): Warehouse | null {
    return this.hubBuilding;
  }

  /** The town hall, siege objective, or null until the player builds one. */
  public get townHall(): TownHall | null {
    return this.townHallBuilding;
  }

  public get count(): number {
    return this.buildings.length;
  }

  public getAll(): readonly Building[] {
    return this.buildings;
  }

  public get(id: number): Building {
    const building = this.byId.get(id);
    if (building === undefined) throw new Error(`No building with id ${id}`);
    return building;
  }

  public tryGet(id: number): Building | null {
    return this.byId.get(id) ?? null;
  }

  /** Units of the resource in the warehouse: the player's stock, zero until one is built. */
  public getStock(resource: ResourceType): number {
    return this.hubBuilding === null ? 0 : this.hubBuilding.getGoodsCount(resource);
  }

  /**
   * Whether a building of the type can go with its corner on the cell, and if not, why.
   * isCellOccupied tells whether a unit stands in a footprint cell.
   */
  public canPlace(
    type: BuildingType,
    x: number,
    y: number,
    z: number,
    isCellOccupied?: CellOccupancy
  ): BuildRejectReason {
    const def = getBuildingDef(type);
    const grid = this.grid;
    if (!def.buildable) return BuildRejectReason.NotBuildable;
    if (def.unique && this.hasType(type)) return BuildRejectReason.AlreadyBuilt;
    if (x < 0 || z < 0 || y < 1 || x + def.size > grid.width || z + def.size > grid.depth || y + 1 >= grid.height) {
      return BuildRejectReason.OutOfBounds;
    }

    for (let dz = 0; dz < def.size; dz++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        const support = grid.blockType[grid.getIndex(cx, y - 1, cz)] as BlockType;
        if (!isSolidBlock(support) || support === BlockType.CliffRock) {
          return BuildRejectReason.NoGround;
        }
        if (!def.allowsTerrain(terrainOfBlock(support))) {
          return BuildRejectReason.TerrainNotAllowed;
        }
        // The body needs its own cells and the ones above them free.
        if (!grid.isCellVacant(cx, y, cz) || !grid.isCellVacant(cx, y + 1, cz)) return BuildRejectReason.Obstructed;
      }
    }

    if (!isAccessClear(grid, def, x, y, z)) return BuildRejectReason.AccessBlocked;

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      const cost = def.buildCost[r];
      if (cost === 0) continue;
      if (this.hubBuilding === null || this.hubBuilding.getGoodsCount(r as ResourceType) < cost) {
        return BuildRejectReason.NotEnoughResources;
      }
    }

    if (isCellOccupied !== undefined) {
      for (let dz = 0; dz < def.size; dz++) {
        for (let dx = 0; dx < def.size; dx++) {
          if (isCellOccupied(x + dx, y, z + dz)) return BuildRejectReason.UnitInWay;
        }
      }
    }
    return BuildRejectReason.None;
  }

  /** Puts the building on the cell (its corner nearest the grid origin) and pays its cost from the warehouse. */
  public place(type: BuildingType, x: number, y: number, z: number): Building | null {
    if (this.canPlace(type, x, y, z) !== BuildRejectReason.None) return null;

    const def = getBuildingDef(type);
    const hub = this.hubBuilding;
    if (hub !== null) {
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        if (def.buildCost[r] > 0) hub.takeGoods(r as ResourceType, def.buildCost[r]);
      }
    }
    const building = this.create(type, this.nextId++, x, y, z);
    this.register(building);
    if (building instanceof Warehouse) {
      this.hubBuilding = building;
      const stock = createStartStock();
      for (let r = 0; r < stock.length; r++) {
        building.receiveGoods(r as ResourceType, stock[r]);
      }
    } else if (building instanceof TownHall) {
      this.townHallBuilding = building;
    }
    return building;
  }

  /** Nearest free passable cell on the building's level, near its entrance and perimeter. */
  public findCarrierSpawnCell(building: Building, isOccupied?: CellOccupancy): SpawnCell | null {
    return findCarrierSpawnCell(
      this.grid, building.def, building.x, building.y, building.z, isOccupied
    );
  }

  /** Clears a building's footprint and removes it from the island; returns it or null if absent. */
  public remove(id: number): Building | null {
    const building = this.byId.get(id);
    if (building === undefined) return null;
    const size = building.def.size;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dz = 0; dz < size; dz++) {
        for (let dx = 0; dx < size; dx++) {
          const idx = this.grid.getIndex(building.x + dx, building.y + dy, building.z + dz);
          this.grid.buildingId[idx] = NO_BUILDING;
        }
      }
    }
    this.byId.delete(id);
    const index = this.buildings.indexOf(building);
    if (index >= 0) this.buildings.splice(index, 1);
    if (this.hubBuilding === building) this.hubBuilding = null;
    if (this.townHallBuilding === building) this.townHallBuilding = null;
    this.grid.touchObstacles();
    return building;
  }

  public step(): void {
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].step();
    }
  }

  private hasType(type: BuildingType): boolean {
    for (let i = 0; i < this.buildings.length; i++) {
      if (this.buildings[i].type === type) return true;
    }
    return false;
  }

  private create(type: BuildingType, id: number, x: number, y: number, z: number): Building {
    switch (type) {
      case BuildingType.Warehouse:
        return new Warehouse(id, x, y, z);
      case BuildingType.Sawmill:
        return new Sawmill(id, x, y, z);
      case BuildingType.Distillery:
        return new Distillery(id, x, y, z);
      case BuildingType.Quarry:
        return new Quarry(id, x, y, z);
      case BuildingType.FalconetTurret:
        return new FalconetTurret(id, x, y, z);
      case BuildingType.TownHall:
        return new TownHall(id, x, y, z);
    }
  }

  /** Marks both levels of the body as the building's and adds it to the list. */
  private register(building: Building): void {
    const size = building.def.size;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dz = 0; dz < size; dz++) {
        for (let dx = 0; dx < size; dx++) {
          const cx = building.x + dx;
          const cy = building.y + dy;
          const cz = building.z + dz;
          const prop = this.grid.getPropType(cx, cy, cz);
          if (prop === PropType.OreVein || prop === PropType.StoneDeposit) {
            this.grid.clearProp(cx, cy, cz);
          }
          this.grid.buildingId[this.grid.getIndex(cx, cy, cz)] = building.id;
        }
      }
    }
    this.grid.touchObstacles();
    this.buildings.push(building);
    this.byId.set(building.id, building);
  }
}
