import { BuildingManager } from "../economy/buildings/BuildingManager";
import { TownHall } from "../economy/buildings/TownHall";
import { blocksMovementType, MAX_WALKABLE_STEP } from "../world/WorldRules";
import { distanceSqToRect } from "../world/FootprintMath";
import { NaturalObjectManager } from "../world/NaturalObjectManager";
import { NO_ENTITY, WorldState } from "../world/WorldState";
import { EnemySquad } from "./EnemySquad";
import { PlayerSquad } from "./PlayerSquad";
import { Squad } from "./Squad";
import { getSquadFacingX, getSquadFacingZ } from "./SquadTypes";

export interface CellPos {
  readonly x: number;
  readonly z: number;
}

export function distanceSq(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz;
}

function elevationDiff(world: WorldState, a: CellPos, b: CellPos): number {
  return Math.abs(
    world.elevationFlat(world.flatIndex(a.x, a.z)) -
    world.elevationFlat(world.flatIndex(b.x, b.z))
  );
}

/** A cell touches another one, including diagonally, on a walkable height difference. */
export function isCellContact(world: WorldState, a: CellPos, b: CellPos): boolean {
  return Math.abs(a.x - b.x) <= 1 && Math.abs(a.z - b.z) <= 1 &&
    elevationDiff(world, a, b) <= MAX_WALKABLE_STEP;
}

export function isContact(world: WorldState, a: CellPos, b: CellPos): boolean {
  return isCellContact(world, a, b);
}

/** True when a cell touches a building or natural-object footprint. */
export function touchesFootprint(
  world: WorldState, cell: CellPos, bx: number, bz: number, width: number, depth: number,
  elevation: number
): boolean {
  if (distanceSqToRect(cell.x, cell.z, bx, bz, width, depth) > 1 + 1e-9) return false;
  const cellElevation = world.elevationFlat(world.flatIndex(cell.x, cell.z));
  return Math.abs(cellElevation - elevation) <= MAX_WALKABLE_STEP;
}

/**
 * Two-dimensional line of sight over the heightmap: terrain, living buildings and
 * blocking natural objects between the cells stop a shot. Height is interpolated
 * between the two ground cells.
 */
export function hasLineOfSight(
  world: WorldState, objects: NaturalObjectManager, buildings: BuildingManager,
  from: CellPos, to: CellPos
): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const steps = Math.max(Math.abs(dx), Math.abs(dz)) * 4;
  if (steps <= 1) return true;
  const fromElevation = world.elevationFlat(world.flatIndex(from.x, from.z));
  const toElevation = world.elevationFlat(world.flatIndex(to.x, to.z));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(from.x + dx * t);
    const z = Math.round(from.z + dz * t);
    if (x === from.x && z === from.z) continue;
    if (x === to.x && z === to.z) continue;
    if (!world.inBounds(x, z)) return false;
    const flat = world.flatIndex(x, z);
    const lineElevation = fromElevation + (toElevation - fromElevation) * t;
    if (world.elevationFlat(flat) > lineElevation + 1e-9) return false;
    const buildingId = world.buildingId[flat];
    if (buildingId !== NO_ENTITY) {
      const building = buildings.tryGet(buildingId);
      if (building !== null && building.isAlive) return false;
    }
    const object = objects.objectAtFlat(flat);
    if (object !== null && blocksMovementType(object.type)) return false;
  }
  return true;
}

/** True when the attacker approaches from the arc in front of the target's facing. */
export function isFrontalAttack(target: Squad, attacker: CellPos): boolean {
  const dx = attacker.x - target.x;
  const dz = attacker.z - target.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 1e-6) return true;
  const dot = (dx / length) * getSquadFacingX(target.facing) +
    (dz / length) * getSquadFacingZ(target.facing);
  return dot >= Math.SQRT1_2 - 1e-9;
}

/** Share of incoming damage that passes a target's frontal shield, in thousandths. */
export function incomingPassPermille(target: Squad, attacker: CellPos): number {
  const block = target.stats.frontDamageBlock;
  if (block <= 0 || !isFrontalAttack(target, attacker)) return 1000;
  return Math.round((1 - block) * 1000);
}

/** Nearest living player squad in musket range and sight, or in contact, or null. */
export function findRangedTarget(
  enemy: EnemySquad, players: readonly PlayerSquad[], world: WorldState,
  objects: NaturalObjectManager, buildings: BuildingManager
): PlayerSquad | null {
  const range = enemy.def.attackRangeCells;
  if (range <= 0) return null;
  const rangeSq = range * range + 1e-9;
  let best: PlayerSquad | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player.isAlive) continue;
    const distance = distanceSq(enemy.x, enemy.z, player.x, player.z);
    if (distance > rangeSq || distance >= bestDistance) continue;
    if (!isContact(world, enemy, player) &&
      !hasLineOfSight(world, objects, buildings, enemy, player)) continue;
    bestDistance = distance;
    best = player;
  }
  return best;
}

/** Nearest living enemy in contact with a player squad, or null. */
export function findMeleeEnemy(
  player: PlayerSquad, enemies: readonly EnemySquad[], world: WorldState
): EnemySquad | null {
  let best: EnemySquad | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (!enemy.isAlive || !isContact(world, player, enemy)) continue;
    const distance = distanceSq(player.x, player.z, enemy.x, enemy.z);
    if (distance < bestDistance || (distance === bestDistance && (best === null || enemy.id < best.id))) {
      bestDistance = distance;
      best = enemy;
    }
  }
  return best;
}

/** Whether a squad touches the town hall footprint on a walkable height difference. */
export function isAtTownHall(squad: CellPos, townHall: TownHall, world: WorldState): boolean {
  return touchesFootprint(
    world, squad, townHall.x, townHall.z, townHall.def.size, townHall.def.size, townHall.elevation
  );
}

/** True when a player squad is in contact with a living enemy while the fight is unresolved. */
export function playerInMelee(
  player: PlayerSquad, enemies: readonly EnemySquad[], world: WorldState
): boolean {
  return findMeleeEnemy(player, enemies, world) !== null;
}
