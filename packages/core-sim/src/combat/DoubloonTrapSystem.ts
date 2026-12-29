import { BuildingManager } from "../economy/buildings/BuildingManager";
import { ResourceType } from "../economy/resources/Resources";
import { BlockType } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { DoubloonConfig } from "./SiegeConfig";
import { EnemyManager } from "./EnemyManager";
import {
  DoubloonFiredEvent, DoubloonLinkRejectedEvent, DoubloonLinkedEvent, DoubloonPlacedEvent,
  DoubloonPressedEvent, DoubloonRearmedEvent, DoubloonRejectedEvent, TrapEvent, TrapRejectReason
} from "./TrapEvents";

export enum DoubloonState {
  Armed = 0,
  /** An enemy stepped on the plate; the fuse counts down in combat ticks. */
  Pressed = 1,
  /** The linked sluice has fired; the plate rearms when the cooldown runs out. */
  Cooldown = 2
}

/** One pressure plate hidden on the sand: its state, fuse/cooldown timer and linked sluice. */
export class DoubloonTrap {
  /** Grid cell index of the linked sluice, or -1 while unlinked. */
  public sluiceIndex = -1;
  public state: DoubloonState = DoubloonState.Armed;
  public timerTicks = 0;

  constructor(
    public readonly x: number,
    public readonly y: number,
    public readonly z: number,
    public readonly cellIndex: number
  ) {}

  public get isLinked(): boolean {
    return this.sluiceIndex >= 0;
  }
}

/**
 * Doubloon pressure plates: the player places them for planks, links each to a sluice,
 * and an enemy squad stepping on one starts a 0.5 s fuse that opens the linked sluice.
 * The plate then cools down for 15 s. Timers run in 50 ms combat ticks.
 */
export class DoubloonTrapSystem {
  private readonly traps: DoubloonTrap[] = [];

  constructor(
    private readonly grid: VoxelGrid,
    private readonly buildings: BuildingManager,
    private readonly enemies: EnemyManager,
    private readonly config: DoubloonConfig,
    private readonly isCellOccupied: (x: number, y: number, z: number) => boolean
  ) {}

  public get count(): number {
    return this.traps.length;
  }

  public getAll(): readonly DoubloonTrap[] {
    return this.traps;
  }

  public getAt(x: number, y: number, z: number): DoubloonTrap | null {
    if (!this.grid.isInBounds(x, y, z)) return null;
    const idx = this.grid.getIndex(x, y, z);
    for (let i = 0; i < this.traps.length; i++) {
      if (this.traps[i].cellIndex === idx) return this.traps[i];
    }
    return null;
  }

  public canPlace(x: number, y: number, z: number): TrapRejectReason {
    const grid = this.grid;
    if (!grid.isInBounds(x, y, z) || y < 1) return TrapRejectReason.OutOfBounds;
    const idx = grid.getIndex(x, y, z);
    if (this.getAt(x, y, z) !== null) return TrapRejectReason.Occupied;
    if (grid.blockType[idx] !== BlockType.Air) return TrapRejectReason.Occupied;
    if (grid.buildingId[idx] !== NO_BUILDING) return TrapRejectReason.Occupied;
    if (!grid.hasSolidBlock(x, y - 1, z)) return TrapRejectReason.NoGround;
    if (this.isCellOccupied(x, y, z)) return TrapRejectReason.Occupied;
    if (this.buildings.getStock(ResourceType.Planks) < this.config.costPlanks) {
      return TrapRejectReason.NotEnoughResources;
    }
    return TrapRejectReason.None;
  }

  /** Buys and arms a new plate on the cell; the grid cell must be free air above solid ground. */
  public place(x: number, y: number, z: number): TrapEvent[] {
    const reason = this.canPlace(x, y, z);
    if (reason !== TrapRejectReason.None) {
      const rejected: DoubloonRejectedEvent = { type: "DOUBLOON_REJECTED", x, y, z, reason };
      return [rejected];
    }
    const cost = this.config.costPlanks;
    const hub = this.buildings.hub;
    if (cost > 0 && hub !== null) hub.takeGoods(ResourceType.Planks, cost);
    this.grid.setBlock(x, y, z, BlockType.Doubloon);
    this.traps.push(new DoubloonTrap(x, y, z, this.grid.getIndex(x, y, z)));
    const placed: DoubloonPlacedEvent = { type: "DOUBLOON_PLACED", x, y, z, costPlanks: cost };
    return [placed];
  }

  /** Forgets the plate on the cell and refunds half of its cost. True when a plate was there. */
  public removeAt(x: number, y: number, z: number): boolean {
    const trap = this.getAt(x, y, z);
    if (trap === null) return false;
    this.traps.splice(this.traps.indexOf(trap), 1);
    const refund = Math.floor(this.config.costPlanks / 2);
    const hub = this.buildings.hub;
    if (refund > 0 && hub !== null) hub.returnGoods(ResourceType.Planks, refund);
    return true;
  }

  /** Links a plate to a sluice cell; re-linking replaces the previous sluice. */
  public link(x: number, y: number, z: number, sluiceX: number, sluiceY: number, sluiceZ: number): TrapEvent[] {
    const reject = (reason: TrapRejectReason): DoubloonLinkRejectedEvent => ({
      type: "DOUBLOON_LINK_REJECTED", x, y, z, sluiceX, sluiceY, sluiceZ, reason
    });
    const trap = this.getAt(x, y, z);
    if (trap === null) return [reject(TrapRejectReason.NotADoubloon)];
    if (!this.grid.isInBounds(sluiceX, sluiceY, sluiceZ)) return [reject(TrapRejectReason.NotASluice)];
    const sluiceIndex = this.grid.getIndex(sluiceX, sluiceY, sluiceZ);
    const target = this.grid.blockType[sluiceIndex] as BlockType;
    if (target !== BlockType.SluiceClosed && target !== BlockType.SluiceOpen) {
      return [reject(TrapRejectReason.NotASluice)];
    }
    trap.sluiceIndex = sluiceIndex;
    const linked: DoubloonLinkedEvent = {
      type: "DOUBLOON_LINKED", x, y, z, sluiceX, sluiceY, sluiceZ
    };
    return [linked];
  }

  /** Advances every plate by one 50 ms combat tick. */
  public step(): TrapEvent[] {
    const events: TrapEvent[] = [];
    this.sync();
    const grid = this.grid;
    for (let i = 0; i < this.traps.length; i++) {
      const trap = this.traps[i];
      if (trap.state === DoubloonState.Armed) {
        if (!trap.isLinked) continue;
        if (grid.blockType[trap.sluiceIndex] !== BlockType.SluiceClosed) continue;
        if (!this.hasEnemyOnTrap(trap)) continue;
        trap.state = DoubloonState.Pressed;
        trap.timerTicks = this.config.delayTicks;
        const sx = grid.getX(trap.sluiceIndex);
        const sy = grid.getY(trap.sluiceIndex);
        const sz = grid.getZ(trap.sluiceIndex);
        const pressed: DoubloonPressedEvent = {
          type: "DOUBLOON_PRESSED", x: trap.x, y: trap.y, z: trap.z,
          sluiceX: sx, sluiceY: sy, sluiceZ: sz, delayTicks: this.config.delayTicks
        };
        events.push(pressed);
        continue;
      }
      if (trap.state === DoubloonState.Pressed) {
        trap.timerTicks--;
        if (trap.timerTicks > 0) continue;
        const linked = trap.sluiceIndex;
        const sx = linked >= 0 ? grid.getX(linked) : 0;
        const sy = linked >= 0 ? grid.getY(linked) : 0;
        const sz = linked >= 0 ? grid.getZ(linked) : 0;
        const opened = linked >= 0 && grid.blockType[linked] === BlockType.SluiceClosed;
        trap.state = DoubloonState.Cooldown;
        trap.timerTicks = this.config.cooldownTicks;
        const fired: DoubloonFiredEvent = {
          type: "DOUBLOON_FIRED", x: trap.x, y: trap.y, z: trap.z,
          sluiceX: sx, sluiceY: sy, sluiceZ: sz, opened
        };
        events.push(fired);
        continue;
      }
      trap.timerTicks--;
      if (trap.timerTicks <= 0) {
        trap.timerTicks = 0;
        trap.state = DoubloonState.Armed;
        const rearmed: DoubloonRearmedEvent = {
          type: "DOUBLOON_REARMED", x: trap.x, y: trap.y, z: trap.z
        };
        events.push(rearmed);
      }
    }
    return events;
  }

  /** Drops plates whose block was overwritten or removed outside the trap commands. */
  private sync(): void {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const trap = this.traps[i];
      if (this.grid.blockType[trap.cellIndex] !== BlockType.Doubloon) this.traps.splice(i, 1);
    }
  }

  private hasEnemyOnTrap(trap: DoubloonTrap): boolean {
    const squads = this.enemies.getAll();
    for (let i = 0; i < squads.length; i++) {
      const enemy = squads[i];
      if (enemy.isAlive && enemy.x === trap.x && enemy.y === trap.y && enemy.z === trap.z) return true;
    }
    return false;
  }
}
