import { BuildingManager } from "../economy/buildings/BuildingManager";
import { Building } from "../economy/buildings/Building";
import { distanceSqToRect } from "../world/FootprintMath";
import { HeightmapPathfinder } from "../world/HeightmapPathfinder";
import { NaturalObject } from "../world/NaturalObject";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { WorldState } from "../world/WorldState";
import { EnemyGoalKind, EnemySquad } from "./EnemySquad";

export interface TargetFootprint {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
}

interface StandChoice {
  readonly x: number;
  readonly z: number;
  readonly pathLength: number;
}

/** Picks reachable entity goals for hostile squads on the heightmap. */
export class EnemyGoals {
  constructor(
    private readonly world: WorldState,
    private readonly objects: NaturalObjectManager,
    private readonly pathfinder: HeightmapPathfinder,
    private readonly buildings: BuildingManager
  ) {}

  /** Musketeers and bombers default to the town hall when it is alive. */
  public chooseTownHallGoal(enemy: EnemySquad): boolean {
    const townHall = this.buildings.townHall;
    if (townHall === null || !townHall.isAlive) return false;
    if (!this.setBuildingGoal(enemy, townHall, EnemyGoalKind.TownHall)) return false;
    return true;
  }

  /** Bombers pick the nearest reachable attackable building, then natural object. */
  public chooseBomberGoal(enemy: EnemySquad): boolean {
    const all = this.buildings.getAll();
    let bestBuilding: Building | null = null;
    let bestPath = Infinity;
    for (let i = 0; i < all.length; i++) {
      const building = all[i];
      if (!building.isAlive || building.maxHp <= 0) continue;
      const stand = this.bestStandCell(enemy, building.x, building.z, building.def.size, building.def.size);
      if (stand === null || stand.pathLength >= bestPath) continue;
      bestPath = stand.pathLength;
      bestBuilding = building;
    }
    if (bestBuilding !== null) return this.setBuildingGoal(enemy, bestBuilding, EnemyGoalKind.Building);

    const objects = this.objects.all();
    let bestObject: NaturalObject | null = null;
    bestPath = Infinity;
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      if (!object.alive || object.maxHp <= 0) continue;
      const stand = this.bestStandCell(
        enemy, object.anchorX, object.anchorZ, object.footprintWidth, object.footprintDepth
      );
      if (stand === null || stand.pathLength >= bestPath) continue;
      bestPath = stand.pathLength;
      bestObject = object;
    }
    if (bestObject === null) return false;
    return this.setObjectGoal(enemy, bestObject);
  }

  public isTargetValid(enemy: EnemySquad): boolean {
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall || enemy.aiGoalKind === EnemyGoalKind.Building) {
      const building = this.buildings.tryGet(enemy.aiTargetId);
      return building !== null && building.isAlive;
    }
    if (enemy.aiGoalKind === EnemyGoalKind.Object) {
      const object = this.objects.get(enemy.aiTargetId);
      return object !== null && object.alive;
    }
    return false;
  }

  public targetFootprint(enemy: EnemySquad): TargetFootprint | null {
    if (enemy.aiGoalKind === EnemyGoalKind.TownHall || enemy.aiGoalKind === EnemyGoalKind.Building) {
      const building = this.buildings.tryGet(enemy.aiTargetId);
      if (building === null) return null;
      return { x: building.x, z: building.z, width: building.def.size, depth: building.def.size };
    }
    if (enemy.aiGoalKind === EnemyGoalKind.Object) {
      const object = this.objects.get(enemy.aiTargetId);
      if (object === null) return null;
      return {
        x: object.anchorX, z: object.anchorZ,
        width: object.footprintWidth, depth: object.footprintDepth
      };
    }
    return null;
  }

  private setBuildingGoal(enemy: EnemySquad, building: Building, kind: EnemyGoalKind): boolean {
    const stand = this.bestStandCell(
      enemy, building.x, building.z, building.def.size, building.def.size
    );
    if (stand === null) return false;
    enemy.aiGoalKind = kind;
    enemy.aiTargetId = building.id;
    enemy.aiStandX = stand.x;
    enemy.aiStandZ = stand.z;
    return true;
  }

  private setObjectGoal(enemy: EnemySquad, object: NaturalObject): boolean {
    const stand = this.bestStandCell(
      enemy, object.anchorX, object.anchorZ, object.footprintWidth, object.footprintDepth
    );
    if (stand === null) return false;
    enemy.aiGoalKind = EnemyGoalKind.Object;
    enemy.aiTargetId = object.id;
    enemy.aiStandX = stand.x;
    enemy.aiStandZ = stand.z;
    return true;
  }

  private bestStandCell(
    enemy: EnemySquad, bx: number, bz: number, width: number, depth: number
  ): StandChoice | null {
    let best: StandChoice | null = null;
    for (let z = bz - 1; z <= bz + depth; z++) {
      for (let x = bx - 1; x <= bx + width; x++) {
        const inside = x >= bx && x < bx + width && z >= bz && z < bz + depth;
        if (inside || !this.world.inBounds(x, z) || !this.pathfinder.isWalkable(x, z)) continue;
        if (distanceSqToRect(x, z, bx, bz, width, depth) > 1 + 1e-9) continue;
        const path = this.pathfinder.findPath(enemy.x, enemy.z, x, z);
        if (path === null) continue;
        if (best === null || path.length < best.pathLength ||
          (path.length === best.pathLength && (z < best.z || (z === best.z && x < best.x)))) {
          best = { x, z, pathLength: path.length };
        }
      }
    }
    return best;
  }
}
