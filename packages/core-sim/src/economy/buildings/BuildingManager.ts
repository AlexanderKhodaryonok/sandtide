import { Pathfinder } from "../../grid/Pathfinder";
import { PropGrowthSystem } from "../../grid/PropGrowthSystem";
import { PropType } from "../../grid/PropType";
import { RoadGraph } from "../../grid/RoadGraph";
import { NO_BUILDING, VoxelGrid } from "../../grid/VoxelGrid";
import { SeededRandom } from "../../math/SeededRandom";
import { RESOURCE_COUNT, ResourceType, createStartStock } from "../resources/Resources";
import { Building } from "./Building";
import { CellOccupancy, SpawnCell, findCarrierSpawnCell } from "./BuildingAccess";
import { BuildRejectReason, BuildingRotation, BuildingType, getBuildingDef } from "./BuildingDef";
import { createBuilding } from "./BuildingFactory";
import { canPlaceBuilding } from "./BuildingPlacement";
import { BuildingWorld } from "./BuildingWorld";
import { Tavern } from "./Tavern";
import { TownHall } from "./TownHall";
import { Warehouse } from "./Warehouse";

/** The buildings standing on the island, by id, and the rules for placing them. */
export class BuildingManager {
  private readonly buildings: Building[] = [];
  private readonly byId: Map<number, Building> = new Map<number, Building>();
  private hubBuilding: Warehouse | null = null;
  private townHallBuilding: TownHall | null = null;
  private tavernBuilding: Tavern | null = null;
  private nextId = 0;
  private readonly growth: PropGrowthSystem;
  private readonly world: BuildingWorld;
  private readonly devStock: boolean;
  private readonly devWarehouseCapacity: number;

  constructor(
    private readonly grid: VoxelGrid,
    rng: SeededRandom = new SeededRandom(1),
    roads: RoadGraph = new RoadGraph(),
    devStock = false,
    pathfinder?: Pathfinder
  ) {
    this.growth = new PropGrowthSystem(grid);
    const sharedPathfinder = pathfinder ?? new Pathfinder(grid);
    this.world = {
      grid, rng, roads, buildings: this, growth: this.growth, pathfinder: sharedPathfinder
    };
    this.devStock = devStock;
    let devCapacity = -1;
    if (devStock) {
      const stock = createStartStock(true);
      let total = 0;
      for (let r = 0; r < stock.length; r++) total += stock[r];
      devCapacity = total + getBuildingDef(BuildingType.Warehouse).outputBufferMax;
    }
    this.devWarehouseCapacity = devCapacity;
  }

  /** The warehouse every delivery starts or ends at, or null until the player builds one. */
  public get hub(): Warehouse | null {
    return this.hubBuilding;
  }

  /** The town hall, siege objective, or null until the player builds one. */
  public get townHall(): TownHall | null {
    return this.townHallBuilding;
  }

  /** The tavern where squads and extra carriers are hired, or null until built. */
  public get tavern(): Tavern | null {
    return this.tavernBuilding;
  }

  public get count(): number {
    return this.buildings.length;
  }

  /** Shared world services for buildings and tests that exercise one building directly. */
  public get worldContext(): BuildingWorld {
    return this.world;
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

  /** Whether the building can go with its corner on the cell, and if not, why. */
  public canPlace(
    type: BuildingType,
    x: number,
    y: number,
    z: number,
    isCellOccupied?: CellOccupancy,
    rotation: BuildingRotation = BuildingRotation.None
  ): BuildRejectReason {
    return canPlaceBuilding(
      this.grid, this.world.roads, this.buildings, this.hubBuilding,
      type, x, y, z, isCellOccupied, rotation
    );
  }

  /** Puts the building on the cell (its corner nearest the grid origin) and pays its cost from the warehouse. */
  public place(
    type: BuildingType, x: number, y: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ): Building | null {
    if (this.canPlace(type, x, y, z, undefined, rotation) !== BuildRejectReason.None) return null;

    const def = getBuildingDef(type);
    const hub = this.hubBuilding;
    if (hub !== null) {
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        if (def.buildCost[r] > 0) hub.takeGoods(r as ResourceType, def.buildCost[r]);
      }
    }
    const building = this.create(type, this.nextId++, x, y, z, rotation);
    this.register(building);
    if (building instanceof Warehouse) {
      this.hubBuilding = building;
      const stock = createStartStock(this.devStock);
      for (let r = 0; r < stock.length; r++) {
        building.receiveGoods(r as ResourceType, stock[r]);
      }
    } else if (building instanceof TownHall) {
      this.townHallBuilding = building;
    } else if (building instanceof Tavern) {
      this.tavernBuilding = building;
    }
    return building;
  }

  /** Nearest free passable cell on the building's level, near its entrance and perimeter. */
  public findCarrierSpawnCell(building: Building, isOccupied?: CellOccupancy): SpawnCell | null {
    return findCarrierSpawnCell(
      this.grid, building.def, building.x, building.y, building.z, isOccupied, building.rotation,
      building.getDoorPoint()
    );
  }

  /** Clears a building's footprint and removes it from the island; returns it or null if absent. */
  public remove(id: number): Building | null {
    const building = this.byId.get(id);
    if (building === undefined) return null;
    building.onRemoved();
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
    if (this.tavernBuilding === building) this.tavernBuilding = null;
    this.grid.touchObstacles();
    return building;
  }

  public step(): void {
    this.growth.step();
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].step();
    }
  }

  private create(
    type: BuildingType, id: number, x: number, y: number, z: number, rotation: BuildingRotation
  ): Building {
    return createBuilding(type, id, x, y, z, rotation, {
      world: this.world, devWarehouseCapacity: this.devWarehouseCapacity
    });
  }

  /** Marks both levels of the body as the building's and adds it to the list. */
  private register(building: Building): void {
    const size = building.def.size;
    // Trees are not construction obstacles: clear them under the body and its access.
    for (let dz = 0; dz < size; dz++) {
      for (let dx = 0; dx < size; dx++) {
        this.grid.clearTreeColumn(building.x + dx, building.z + dz);
      }
    }
    const access = building.getAccessFootprintCells();
    for (let i = 0; i < access.length; i++) {
      this.grid.clearTreeColumn(access[i].x, access[i].z);
    }
    for (let dy = 0; dy <= 1; dy++) {
      for (let dz = 0; dz < size; dz++) {
        for (let dx = 0; dx < size; dx++) {
          const cx = building.x + dx;
          const cy = building.y + dy;
          const cz = building.z + dz;
          const prop = this.grid.getPropType(cx, cy, cz);
          if (prop === PropType.OreVein) {
            this.grid.clearProp(cx, cy, cz);
          }
          this.grid.buildingId[this.grid.getIndex(cx, cy, cz)] = building.id;
        }
      }
    }
    this.grid.touchObstacles();
    this.buildings.push(building);
    this.byId.set(building.id, building);
    building.onPlaced();
  }
}
