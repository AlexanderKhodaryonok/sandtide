import gridConfig from "../../../../shared-data/grid.json";
import { SeededRandom } from "../../math/SeededRandom";
import { cellsToFlatIndices } from "../../world/FootprintMath";
import { HeightmapPathfinder } from "../../world/HeightmapPathfinder";
import { HeightmapRoadGraph } from "../../world/HeightmapRoadGraph";
import { NaturalObjectManager } from "../../world/NaturalObjectManager";
import { BuildingPlacementPlan, PlaceRejectReason } from "../../world/PlacementTypes";
import { checkBuildingPlacement, PlacementCheck } from "./BuildingPlacementCheck";
import { WorldState } from "../../world/WorldState";
import { EventLog } from "../../utils/EventLog";
import { DamageCause } from "../../world/DamageCause";
import { BuildingEvent } from "../../world/WorldEvents";
import { RESOURCE_COUNT, ResourceType, createStartStock } from "../resources/Resources";
import { Building } from "./Building";
import { SpawnCell, findCarrierSpawnCell as findSpawnCell } from "./BuildingAccess";
import { BuildingRotation, BuildingType, getBuildingDef } from "./BuildingDef";
import { createBuilding } from "./BuildingFactory";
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
  private readonly changes = new EventLog<BuildingEvent>();
  private readonly world: BuildingWorld;
  private readonly devStock: boolean;
  private readonly devWarehouseCapacity: number;

  constructor(
    private readonly state: WorldState,
    private readonly objects: NaturalObjectManager,
    rng: SeededRandom = new SeededRandom(1),
    roads: HeightmapRoadGraph = new HeightmapRoadGraph(state, objects),
    devStock = false
  ) {
    const sharedPathfinder = new HeightmapPathfinder(state, objects);
    this.world = {
      state, objects, rng, roads, buildings: this, pathfinder: sharedPathfinder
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

  public get hub(): Warehouse | null { return this.hubBuilding; }
  public get townHall(): TownHall | null { return this.townHallBuilding; }
  public get tavern(): Tavern | null { return this.tavernBuilding; }
  public get count(): number { return this.buildings.length; }
  /** Shared world services for buildings and tests that exercise one building directly. */
  public get worldContext(): BuildingWorld { return this.world; }

  public getAll(): readonly Building[] {
    return this.buildings;
  }

  public get(id: number): Building {
    const building = this.byId.get(id);
    if (building === undefined) throw new Error(`No building with id ${id}`);
    return building;
  }

  public tryGet(id: number): Building | null { return this.byId.get(id) ?? null; }

  public getStock(resource: ResourceType): number { return this.hubBuilding === null ? 0 : this.hubBuilding.getGoodsCount(resource); }

  /** Whether the building can go with its corner on the cell, and if not, why. */
  public canPlace(
    type: BuildingType, x: number, z: number,
    isCellOccupied?: (x: number, z: number) => boolean,
    rotation: BuildingRotation = BuildingRotation.None
  ): PlaceRejectReason {
    return checkBuildingPlacement(
      this.state, this.objects, getBuildingDef(type), type, x, z,
      isCellOccupied, rotation, this.buildings, this.hubBuilding
    ).reason;
  }

  /** Puts the building on the cell and pays its cost from the warehouse. */
  public place(
    type: BuildingType, x: number, z: number,
    rotation: BuildingRotation = BuildingRotation.None
  ): Building | null {
    const check: PlacementCheck = checkBuildingPlacement(
      this.state, this.objects, getBuildingDef(type), type, x, z,
      undefined, rotation, this.buildings, this.hubBuilding
    );
    if (check.reason !== PlaceRejectReason.None || check.plan === null) return null;
    const plan = check.plan;
    const building = this.create(type, this.nextId, plan, rotation);
    if (!this.register(building, plan)) return null;
    this.nextId++;
    const hub = this.hubBuilding;
    if (hub !== null) {
      for (let r = 0; r < RESOURCE_COUNT; r++) {
        if (plan.def.buildCost[r] > 0) hub.takeGoods(r as ResourceType, plan.def.buildCost[r]);
      }
    }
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
    this.changes.push({
      type: "BUILDING_PLACED", buildingId: building.id, building: type,
      x, z, elevation: building.elevation, rotation
    });
    return building;
  }

  /** Nearest free passable cell near the building's entrance. */
  public findCarrierSpawnCell(
    building: Building, isOccupied?: (x: number, z: number) => boolean
  ): SpawnCell | null {
    return findSpawnCell(
      this.state, this.objects, building.def, building.x, building.z,
      isOccupied, building.rotation, building.getDoorPoint()
    );
  }

  public drainEvents(): BuildingEvent[] {
    return this.changes.drain();
  }

  public clearEvents(): void {
    this.changes.clear();
  }

  /** Applies damage to a whole building; destruction removes it from the world. */
  public damage(id: number, amount: number, cause: DamageCause): number {
    const building = this.byId.get(id);
    if (building === undefined || amount <= 0 || !building.isAlive) return 0;
    const dealt = building.takeDamage(amount);
    if (dealt <= 0) return 0;
    this.changes.push({
      type: "BUILDING_DAMAGED", buildingId: building.id, building: building.type,
      x: building.x, z: building.z, hp: building.hp, maxHp: building.maxHp, cause
    });
    if (!building.isAlive) this.dispose(building, cause, true);
    return dealt;
  }

  /** Releases the building's footprint, access, fields and boardwalk cells. */
  public remove(id: number): Building | null {
    const building = this.byId.get(id);
    if (building === undefined) return null;
    return this.dispose(building, DamageCause.Work, false);
  }

  private dispose(building: Building, cause: DamageCause, destroyed: boolean): Building {
    building.onRemoved();
    this.state.releaseBuildingCells(building.id, building.footprint);
    if (building.def.waterFootprint) {
      this.state.releaseBoardwalkCells(
        building.id, cellsToFlatIndices(this.state, building.getAccessFootprintCells())
      );
    } else {
      this.state.releaseAccessCells(
        building.id, cellsToFlatIndices(this.state, building.getAccessFootprintCells())
      );
    }
    this.world.roads.detachBuilding(building.id);
    this.byId.delete(building.id);
    const index = this.buildings.indexOf(building);
    if (index >= 0) this.buildings.splice(index, 1);
    if (this.hubBuilding === building) this.hubBuilding = null;
    if (this.townHallBuilding === building) this.townHallBuilding = null;
    if (this.tavernBuilding === building) this.tavernBuilding = null;
    this.world.roads.revalidate();
    if (destroyed) {
      this.changes.push({
        type: "BUILDING_DESTROYED", buildingId: building.id, building: building.type,
        x: building.x, z: building.z, cause
      });
    } else {
      this.changes.push({
        type: "BUILDING_REMOVED", buildingId: building.id, building: building.type,
        x: building.x, z: building.z
      });
    }
    return building;
  }

  public step(): void {
    this.objects.advanceGrowth(gridConfig.economyTickMs / 1000);
    for (let i = 0; i < this.buildings.length; i++) {
      this.buildings[i].step();
    }
  }

  private create(
    type: BuildingType, id: number, plan: BuildingPlacementPlan, rotation: BuildingRotation
  ): Building {
    return createBuilding(type, id, plan, rotation, {
      world: this.world, devWarehouseCapacity: this.devWarehouseCapacity
    });
  }

  /** Reserves the footprint, clears trees, attaches access and runs onPlaced. */
  private register(building: Building, plan: BuildingPlacementPlan): boolean {
    const state = this.state;
    this.objects.clearTreesInCells(plan.cells);
    if (!state.reserveBuildingCells(building.id, plan.cells, building.def.waterFootprint)) {
      return false;
    }
    const accessCells = cellsToFlatIndices(state, building.getAccessFootprintCells());
    this.objects.clearTreesInCells(accessCells);
    let reserved = false;
    if (building.def.waterFootprint) {
      const boardwalkCells = plan.boardwalk === null
        ? [] : cellsToFlatIndices(state, plan.boardwalk.cells);
      this.objects.clearTreesInCells(boardwalkCells);
      reserved = state.reserveBoardwalkCells(building.id, boardwalkCells);
    } else {
      reserved = state.reserveAccessCells(building.id, accessCells);
    }
    if (!reserved) {
      state.releaseBuildingCells(building.id, plan.cells);
      return false;
    }
    building.footprint = plan.cells;
    this.buildings.push(building);
    this.byId.set(building.id, building);
    this.world.roads.attachBuilding(building.id, building.getRoadAccessCells());
    building.onPlaced();
    this.world.roads.revalidate();
    return true;
  }
}
