import roadsConfig from "../../../../shared-data/roads.json";
import terrainConfig from "../../../../shared-data/terrain.json";
import { SurfaceType } from "../../terrain/HeightmapGrid";
import { FORESTRY, naturalObjectConfig } from "../../terrain/TerrainConfig";
import { NaturalObjectType } from "../../terrain/TerrainSpecs";
import { forEachRectCell } from "../../world/FootprintMath";
import { isWalkerCell } from "../../world/WorldRules";
import { NO_ENTITY } from "../../world/WorldState";
import { ResourceType } from "../resources/Resources";
import { Building } from "./Building";
import { BuildingRotation, BuildingType } from "./BuildingDef";
import { BuildingWorld } from "./BuildingWorld";

interface PlantCandidate {
  readonly x: number;
  readonly z: number;
  readonly type: NaturalObjectType;
}

const NEIGHBOR_DIRS: readonly { x: number; z: number }[] = [
  { x: -1, z: -1 }, { x: 0, z: -1 }, { x: 1, z: -1 },
  { x: -1, z: 0 }, { x: 1, z: 0 },
  { x: -1, z: 1 }, { x: 0, z: 1 }, { x: 1, z: 1 }
];

/**
 * Forester hut: every cycle picks a random free walkable cell within its work
 * radius and plants a sapling there (forest trees on grass, palms on dry sand).
 */
export class ForesterHut extends Building {
  private timerTicks = 0;
  private working = false;

  constructor(
    id: number, x: number, z: number, elevation: number,
    private readonly world: BuildingWorld,
    rotation: BuildingRotation = BuildingRotation.None
  ) {
    super(id, BuildingType.ForesterHut, x, z, elevation, rotation);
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
    const cfg = naturalObjectConfig(pick.type);
    const state = this.world.state;
    const id = this.world.objects.addFromSpec({
      type: pick.type,
      anchorX: pick.x,
      anchorZ: pick.z,
      footprint: { width: cfg.footprintWidth, depth: cfg.footprintDepth },
      height: state.elevationFlat(state.flatIndex(pick.x, pick.z)),
      maxHp: cfg.maxHp,
      growth: FORESTRY.saplingGrowth
    }, this.def.treeGrowSec);
    return id !== NO_ENTITY;
  }

  private collectCandidates(): PlantCandidate[] {
    const state = this.world.state;
    const objects = this.world.objects;
    const candidates: PlantCandidate[] = [];
    const doors = this.collectDoorCells();
    forEachRectCell(
      state.width, state.depth, this.x, this.z, this.def.size, this.def.size,
      this.def.workRadius,
      (x, z) => {
        if (x <= terrainConfig.forestry.landingZoneMaxX) return;
        const flat = state.flatIndex(x, z);
        if (!state.isLandFlat(flat)) return;
        if (state.surfaceFlat(flat) === SurfaceType.Seabed) return;
        if (state.roadMask[flat] !== 0) return;
        if (state.buildingId[flat] !== NO_ENTITY) return;
        if (state.fieldMask[flat] !== 0) return;
        if (state.accessOwner[flat] !== NO_ENTITY) return;
        if (state.boardwalkOwner[flat] !== NO_ENTITY) return;
        if (this.nearDoor(x, z, doors)) return;
        if (objects.objectAtFlat(flat) !== null) return;
        const surface = state.surfaceFlat(flat);
        let type: NaturalObjectType;
        if (surface === SurfaceType.Grass) type = NaturalObjectType.ForestTree;
        else if (surface === SurfaceType.DrySand) type = NaturalObjectType.PalmTree;
        else return;
        const elevation = state.elevationFlat(flat);
        if (this.countFreeNeighbors(x, z, elevation) < FORESTRY.minFreeNeighbors) return;
        candidates.push({ x, z, type });
      }
    );
    return candidates;
  }

  private countFreeNeighbors(x: number, z: number, elevation: number): number {
    const state = this.world.state;
    const objects = this.world.objects;
    let count = 0;
    for (let i = 0; i < NEIGHBOR_DIRS.length; i++) {
      const nx = x + NEIGHBOR_DIRS[i].x;
      const nz = z + NEIGHBOR_DIRS[i].z;
      if (!state.inBounds(nx, nz)) continue;
      const flat = state.flatIndex(nx, nz);
      if (state.elevationFlat(flat) !== elevation) continue;
      if (isWalkerCell(state, objects, flat)) count++;
    }
    return count;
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
