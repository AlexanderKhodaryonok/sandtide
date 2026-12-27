import { TownHall } from "../economy/buildings/TownHall";
import { BlockType, isSolidBlock } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { EnemySquad } from "./EnemySquad";
import { PlayerSquad } from "./PlayerSquad";
import { Squad } from "./Squad";
import { getSquadFacingX, getSquadFacingZ } from "./SquadTypes";

export interface CellPos {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export function distanceSq(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
}

/** Melee and building contact: the eight neighbouring cells on the same or an adjacent level. */
export function isContact(a: CellPos, b: CellPos): boolean {
  return Math.abs(a.x - b.x) <= 1 && Math.abs(a.z - b.z) <= 1 && Math.abs(a.y - b.y) <= 1;
}

/**
 * Straight 3D line of sight between two cell centres; solid blocks and buildings
 * between them block a musket shot.
 */
export function hasLineOfSight(grid: VoxelGrid, from: CellPos, to: CellPos): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) * 4;
  if (steps <= 1) return true;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.round(from.x + dx * t);
    const y = Math.round(from.y + dy * t);
    const z = Math.round(from.z + dz * t);
    if ((x === from.x && y === from.y && z === from.z) || (x === to.x && y === to.y && z === to.z)) continue;
    if (!grid.isInBounds(x, y, z)) return false;
    const idx = grid.getIndex(x, y, z);
    if (grid.buildingId[idx] !== NO_BUILDING) return false;
    if (isSolidBlock(grid.blockType[idx] as BlockType)) return false;
  }
  return true;
}

/** True when the attacker approaches from the arc in front of the target's facing. */
export function isFrontalAttack(target: Squad, attacker: CellPos): boolean {
  const dx = attacker.x - target.x;
  const dz = attacker.z - target.z;
  const length = Math.sqrt(dx * dx + dz * dz);
  if (length < 1e-6) return true;
  const dot = (dx / length) * getSquadFacingX(target.facing) + (dz / length) * getSquadFacingZ(target.facing);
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
  enemy: EnemySquad, players: readonly PlayerSquad[], grid: VoxelGrid
): PlayerSquad | null {
  const range = enemy.def.attackRangeCells;
  if (range <= 0) return null;
  const rangeSq = range * range + 1e-9;
  let best: PlayerSquad | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (!player.isAlive) continue;
    const distance = distanceSq(enemy.x, enemy.y, enemy.z, player.x, player.y, player.z);
    if (distance > rangeSq || distance >= bestDistance) continue;
    if (!isContact(enemy, player) && !hasLineOfSight(grid, enemy, player)) continue;
    bestDistance = distance;
    best = player;
  }
  return best;
}

/** Nearest living enemy in contact with a player squad, or null. */
export function findMeleeEnemy(player: PlayerSquad, enemies: readonly EnemySquad[]): EnemySquad | null {
  let best: EnemySquad | null = null;
  let bestDistance = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i];
    if (!enemy.isAlive || !isContact(player, enemy)) continue;
    const distance = distanceSq(player.x, player.y, player.z, enemy.x, enemy.y, enemy.z);
    if (distance < bestDistance || (distance === bestDistance && (best === null || enemy.id < best.id))) {
      bestDistance = distance;
      best = enemy;
    }
  }
  return best;
}

/** Whether a squad touches the town hall footprint on the hall's level or one above or below. */
export function isAtTownHall(squad: CellPos, townHall: TownHall): boolean {
  const size = townHall.def.size;
  for (let dz = 0; dz < size; dz++) {
    for (let dx = 0; dx < size; dx++) {
      if (isContact(squad, { x: townHall.x + dx, y: townHall.y, z: townHall.z + dz })) return true;
    }
  }
  return false;
}

/** True when a player squad is in contact with a living enemy while the fight is unresolved. */
export function playerInMelee(player: PlayerSquad, enemies: readonly EnemySquad[]): boolean {
  return findMeleeEnemy(player, enemies) !== null;
}
