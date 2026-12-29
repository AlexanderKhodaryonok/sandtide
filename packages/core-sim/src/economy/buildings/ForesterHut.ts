import roadsConfig from "../../../../shared-data/roads.json";
import { BlockType } from "../../grid/BlockType";
import {
  columnHasWater, countFreeNeighbors, findStandableSurface, forEachFootprintCell
} from "../../grid/GridQuery";
import { FORESTRY, getPropMaxHp } from "../../grid/PropConfig";
import { PropType } from "../../grid/PropType";
import { ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";

interface PlantCandidate {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly type: PropType;
}

/**
 * Forester hut: every cycle picks a random free walkable cell within its work
 * radius and plants a sapling there (forest trees on grass, palms on dry sand).
 */
export class ForesterHut extends Building {
  private timerTicks = 0;
  private working = false;

  constructor(
    id: number, x: number, y: number, z: number,
    private readonly world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.ForesterHut, x, y, z, rotation);
  }

  public get isWorking(): boolean {
    return this.working;
  }

  public getGoodsCount(_resource: ResourceType): number {
    return 0;
  }

  public getReceiveRoom(): number {
    return 0;
  }

  public takeGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public receiveGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public returnGoods(_resource: ResourceType, _amount: number): boolean {
    return false;
  }

  public step(): void {
    const cycle = this.def.cycleTicks;
    if (cycle <= 0) return;
    this.timerTicks++;
    if (this.timerTicks < cycle) return;
    this.timerTicks = 0;
    this.working = this.tryPlant();
  }

  private tryPlant(): boolean {
    const candidates = this.collectCandidates();
    if (candidates.length === 0) return false;
    const pick = candidates[this.world.rng.nextInt(0, candidates.length)];
    const planted = this.world.grid.setProp(
      pick.x, pick.y, pick.z, pick.type, getPropMaxHp(pick.type), FORESTRY.saplingGrowth
    );
    if (!planted) return false;
    this.world.growth.track(pick.x, pick.y, pick.z, this.def.treeGrowSec);
    return true;
  }

  private collectCandidates(): PlantCandidate[] {
    const grid = this.world.grid;
    const candidates: PlantCandidate[] = [];
    const doors = this.collectDoorCells();
    forEachFootprintCell(
      grid, this.x, this.z, this.def.size, this.def.workRadius,
      (x, z) => {
        if (x <= FORESTRY.landingZoneMaxX) return;
        if (grid.seaMask[grid.getFlatIndex(x, z)] !== 0) return;
        if (columnHasWater(grid, x, z)) return;
        if (this.world.roads.isCellOnRoad(x, z)) return;
        if (this.nearDoor(x, z, doors)) return;
        const surface = findStandableSurface(grid, x, z);
        if (surface === null) return;
        const { y, ground } = surface;
        let type: PropType;
        if (ground === BlockType.GrassSoil) type = PropType.ForestTree;
        else if (ground === BlockType.DrySand) type = PropType.PalmTree;
        else return;
        const idx = grid.getIndex(x, y, z);
        if (grid.propType[idx] !== PropType.None) return;
        if (countFreeNeighbors(grid, x, y, z) < FORESTRY.minFreeNeighbors) return;
        candidates.push({ x, y, z, type });
      }
    );
    return candidates;
  }

  private collectDoorCells(): { x: number; z: number }[] {
    const deci = roadsConfig.deciPerCell;
    const doors: { x: number; z: number }[] = [];
    const buildings = this.world.buildings.getAll();
    for (let i = 0; i < buildings.length; i++) {
      const door = buildings[i].getDoorPoint();
      doors.push({ x: Math.round(door.x / deci), z: Math.round(door.z / deci) });
    }
    return doors;
  }

  private nearDoor(x: number, z: number, doors: readonly { x: number; z: number }[]): boolean {
    const clearance = FORESTRY.entranceClearanceCells;
    for (let i = 0; i < doors.length; i++) {
      const dx = Math.abs(x - doors[i].x);
      const dz = Math.abs(z - doors[i].z);
      if (Math.max(dx, dz) <= clearance) return true;
    }
    return false;
  }
}
