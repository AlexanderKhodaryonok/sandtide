import terrainConfig from "../../../shared-data/terrain.json";
import { NaturalObjectSpec, NaturalObjectType } from "../terrain/TerrainSpecs";
import { distanceSqBetweenFootprints, footprintCells } from "./FootprintMath";
import { blocksMovementType, isTreeNaturalType } from "./WorldRules";
import { EventLog } from "../utils/EventLog";
import { NaturalObject } from "./NaturalObject";
export { NaturalObject } from "./NaturalObject";
import { DamageCause } from "./DamageCause";
import { NaturalObjectEvent } from "./WorldEvents";
import { NO_ENTITY, WorldState } from "./WorldState";

const MATURE_GROWTH = terrainConfig.forestry.matureGrowth;
const DEFAULT_GROW_SEC = terrainConfig.forestry.defaultTreeGrowSec;

export interface NaturalObjectAccept {
  (object: NaturalObject): boolean;
}

/**
 * Registry of whole natural entities (trees, boulders, ore veins, deposits).
 * Each entity occupies every cell of its footprint in the world's object mask.
 */
export class NaturalObjectManager {
  private readonly items: Map<number, NaturalObject> = new Map<number, NaturalObject>();
  private readonly changes = new EventLog<NaturalObjectEvent>();
  private nextId = 1;

  constructor(
    private readonly world: WorldState
  ) {}

  public get count(): number {
    return this.items.size;
  }

  public get(id: number): NaturalObject | null {
    return this.items.get(id) ?? null;
  }

  public all(): NaturalObject[] {
    return Array.from(this.items.values());
  }

  public addFromSpecs(specs: readonly NaturalObjectSpec[]): number[] {
    const ids: number[] = [];
    for (let i = 0; i < specs.length; i++) ids.push(this.addFromSpec(specs[i]));
    return ids;
  }

  public addFromSpec(spec: NaturalObjectSpec, growSec = DEFAULT_GROW_SEC): number {
    if (
      spec.type < NaturalObjectType.PalmTree ||
      spec.type > NaturalObjectType.GraniteDeposit ||
      !this.footprintInBounds(
        spec.anchorX, spec.anchorZ, spec.footprint.width, spec.footprint.depth
      )
    ) return NO_ENTITY;
    if (spec.footprint.width < 1 || spec.footprint.depth < 1) return NO_ENTITY;
    const id = this.nextId;
    const cells = footprintCells(
      this.world.width, this.world.depth,
      spec.anchorX, spec.anchorZ, spec.footprint.width, spec.footprint.depth
    );
    if (cells.length !== spec.footprint.width * spec.footprint.depth) return NO_ENTITY;
    if (!this.world.reserveObjectCells(id, cells)) return NO_ENTITY;
    this.nextId++;
    const growth = Math.max(0, Math.min(MATURE_GROWTH, spec.growth));
    const tree = isTreeNaturalType(spec.type);
    const duration = tree && Number.isFinite(growSec) && growSec > 0
      ? growSec
      : tree ? DEFAULT_GROW_SEC : 0;
    this.items.set(id, new NaturalObject(
      id, spec.type, spec.anchorX, spec.anchorZ,
      spec.footprint.width, spec.footprint.depth, spec.height,
      spec.maxHp, spec.maxHp, growth, duration
    ));
    this.changes.push({
      type: "OBJECT_ADDED", objectId: id, objectType: spec.type,
      x: spec.anchorX, z: spec.anchorZ, hp: spec.maxHp, maxHp: spec.maxHp
    });
    return id;
  }

  private footprintInBounds(x: number, z: number, width: number, depth: number): boolean {
    return (
      x >= 0 && z >= 0 && width >= 1 && depth >= 1 &&
      x + width <= this.world.width && z + depth <= this.world.depth
    );
  }

  public objectAtFlat(flat: number): NaturalObject | null {
    if (flat < 0 || flat >= this.world.totalCells) return null;
    const id = this.world.objectId[flat];
    if (id === NO_ENTITY) return null;
    return this.items.get(id) ?? null;
  }

  public objectAt(x: number, z: number): NaturalObject | null {
    if (!this.world.inBounds(x, z)) return null;
    return this.objectAtFlat(this.world.flatIndex(x, z));
  }

  public blocksCellFlat(flat: number): boolean {
    const object = this.objectAtFlat(flat);
    return object !== null && blocksMovementType(object.type);
  }

  public blocksCell(x: number, z: number): boolean {
    const object = this.objectAt(x, z);
    return object !== null && blocksMovementType(object.type);
  }

  public objectsInFootprint(
    bx: number, bz: number, width: number, depth: number,
    accept?: NaturalObjectAccept
  ): NaturalObject[] {
    const found: Set<number> = new Set<number>();
    for (let dz = 0; dz < depth; dz++) {
      for (let dx = 0; dx < width; dx++) {
        const x = bx + dx;
        const z = bz + dz;
        if (!this.world.inBounds(x, z)) continue;
        const id = this.world.objectId[this.world.flatIndex(x, z)];
        if (id !== NO_ENTITY) found.add(id);
      }
    }
    const ids = Array.from(found).sort((a, b) => a - b);
    const result: NaturalObject[] = [];
    for (let i = 0; i < ids.length; i++) {
      const object = this.items.get(ids[i]);
      if (object === undefined || object.alive !== true) continue;
      if (accept !== undefined && !accept(object)) continue;
      result.push(object);
    }
    return result;
  }

  public findNearestForFootprint(
    bx: number, bz: number, width: number, depth: number,
    radius: number, accept: NaturalObjectAccept
  ): NaturalObject | null {
    const radiusSq = radius < 0 ? Number.POSITIVE_INFINITY : radius * radius;
    let best: NaturalObject | null = null;
    let bestDistanceSq = Number.POSITIVE_INFINITY;
    for (const object of this.items.values()) {
      if (!object.alive || !accept(object)) continue;
      const distanceSq = distanceSqBetweenFootprints(
        bx, bz, width, depth,
        object.anchorX, object.anchorZ,
        object.footprintWidth, object.footprintDepth
      );
      if (distanceSq > radiusSq) continue;
      if (distanceSq < bestDistanceSq ||
        (distanceSq === bestDistanceSq && best !== null && object.id < best.id)) {
        best = object;
        bestDistanceSq = distanceSq;
      }
    }
    return best;
  }

  public drainEvents(): NaturalObjectEvent[] {
    return this.changes.drain();
  }

  public clearEvents(): void {
    this.changes.clear();
  }

  public damage(id: number, amount: number, cause = DamageCause.Work): boolean {
    const object = this.items.get(id);
    if (object === undefined || amount <= 0 || object.hp <= 0) return false;
    object.hp = Math.max(0, object.hp - amount);
    this.changes.push({
      type: "OBJECT_DAMAGED", objectId: id, objectType: object.type,
      x: object.anchorX, z: object.anchorZ, hp: object.hp, maxHp: object.maxHp, cause
    });
    if (object.hp > 0) return false;
    return this.removeInternal(object, cause);
  }

  public chop(id: number, cause = DamageCause.Work): boolean {
    const object = this.items.get(id);
    if (object === undefined || !isTreeNaturalType(object.type)) return false;
    return this.removeInternal(object, cause);
  }

  public remove(id: number, cause = DamageCause.Work): boolean {
    const object = this.items.get(id);
    if (object === undefined) return false;
    return this.removeInternal(object, cause);
  }

  private removeInternal(object: NaturalObject, cause: DamageCause): boolean {
    const cells = footprintCells(
      this.world.width, this.world.depth,
      object.anchorX, object.anchorZ, object.footprintWidth, object.footprintDepth
    );
    this.world.releaseObjectCells(object.id, cells);
    object.alive = false;
    object.hp = 0;
    this.items.delete(object.id);
    this.changes.push({
      type: "OBJECT_REMOVED", objectId: object.id, objectType: object.type,
      x: object.anchorX, z: object.anchorZ, cause
    });
    return true;
  }

  public clearTreesInCells(cells: readonly number[] | Int32Array): number {
    const ids: Set<number> = new Set<number>();
    for (let i = 0; i < cells.length; i++) {
      const object = this.objectAtFlat(cells[i]);
      if (object !== null && isTreeNaturalType(object.type)) ids.add(object.id);
    }
    let removed = 0;
    for (const id of ids) {
      if (this.chop(id)) removed++;
    }
    return removed;
  }

  public advanceGrowth(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    for (const object of this.items.values()) {
      if (!isTreeNaturalType(object.type)) continue;
      if (object.growth >= MATURE_GROWTH) continue;
      object.growthElapsed += deltaSeconds;
      if (object.growthElapsed >= object.growSec) {
        object.growth = MATURE_GROWTH;
        continue;
      }
      const span = MATURE_GROWTH - object.growthStart;
      object.growth = Math.min(
        MATURE_GROWTH,
        Math.floor(object.growthStart + span * object.growthElapsed / object.growSec)
      );
    }
  }
}
