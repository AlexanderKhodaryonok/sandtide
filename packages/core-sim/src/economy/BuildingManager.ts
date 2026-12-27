import economyConfig from "../../../shared-data/economy.json";
import { VoxelGrid } from "../grid/VoxelGrid";
import { Building } from "./Building";
import { BuildRejectReason, BuildingType, RESOURCE_COUNT, ResourceType, createStartStock, getBuildingDef } from "./EconomyConfig";
import { Distillery } from "./Distillery";
import { Quarry } from "./Quarry";
import { Sawmill } from "./Sawmill";
import { Warehouse } from "./Warehouse";

/**
 * The buildings standing on the island, by id, and the rules for putting up another
 * one: it needs free cells on solid ground, and the warehouse pays for it. The first
 * building is always the warehouse everything else is carried to and from.
 */
export class BuildingManager {
  private readonly buildings: Building[] = [];
  private readonly hubBuilding: Warehouse;

  constructor(private readonly grid: VoxelGrid) {
    const start = economyConfig.startWarehouse;
    this.hubBuilding = new Warehouse(0, start.x, start.y, start.z);
    this.register(this.hubBuilding);

    const stock = createStartStock();
    for (let r = 0; r < stock.length; r++) {
      this.hubBuilding.receiveGoods(r as ResourceType, stock[r]);
    }
  }

  /** The warehouse every delivery starts or ends at. */
  public get hub(): Warehouse {
    return this.hubBuilding;
  }

  public get count(): number {
    return this.buildings.length;
  }

  public getAll(): readonly Building[] {
    return this.buildings;
  }

  public get(id: number): Building {
    return this.buildings[id];
  }

  /** Units of the resource in the warehouse: the player's stock. */
  public getStock(resource: ResourceType): number {
    return this.hubBuilding.getGoodsCount(resource);
  }

  /** Whether a building of the type can go with its corner on the cell, and if not, why. */
  public canPlace(type: BuildingType, x: number, y: number, z: number): BuildRejectReason {
    const def = getBuildingDef(type);
    const grid = this.grid;
    if (x < 0 || z < 0 || y < 1 || x + def.size > grid.width || z + def.size > grid.depth || y + 1 >= grid.height) {
      return BuildRejectReason.OutOfBounds;
    }

    for (let dz = 0; dz < def.size; dz++) {
      for (let dx = 0; dx < def.size; dx++) {
        const cx = x + dx;
        const cz = z + dz;
        if (!grid.hasSolidBlock(cx, y - 1, cz)) return BuildRejectReason.NoGround;
        // The body needs its own cells and the ones above them free.
        if (!grid.isCellVacant(cx, y, cz) || !grid.isCellVacant(cx, y + 1, cz)) return BuildRejectReason.Obstructed;
      }
    }

    for (let r = 0; r < RESOURCE_COUNT; r++) {
      if (this.hubBuilding.getGoodsCount(r as ResourceType) < def.cost[r]) return BuildRejectReason.NotEnoughResources;
    }
    return BuildRejectReason.None;
  }

  /** Puts the building on the cell (its corner nearest the grid origin) and pays its cost from the warehouse. */
  public place(type: BuildingType, x: number, y: number, z: number): Building | null {
    if (this.canPlace(type, x, y, z) !== BuildRejectReason.None) return null;

    const def = getBuildingDef(type);
    for (let r = 0; r < RESOURCE_COUNT; r++) {
      this.hubBuilding.takeGoods(r as ResourceType, def.cost[r]);
    }
    const building = this.create(type, this.buildings.length, x, y, z);
    this.register(building);
    return building;
  }

  public step(): void {
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].step();
    }
  }

  private create(type: BuildingType, id: number, x: number, y: number, z: number): Building {
    switch (type) {
      case BuildingType.Sawmill:
        return new Sawmill(id, x, y, z);
      case BuildingType.Distillery:
        return new Distillery(id, x, y, z);
      case BuildingType.Quarry:
        return new Quarry(id, x, y, z);
      default:
        return new Warehouse(id, x, y, z);
    }
  }

  /** Marks the footprint as the building's and adds it to the list. */
  private register(building: Building): void {
    const size = building.def.size;
    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        this.grid.buildingId[this.grid.getIndex(building.x + dx, building.y, building.z + dz)] = building.id;
      }
    }
    this.buildings.push(building);
  }
}
