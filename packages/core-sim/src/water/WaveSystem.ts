import { BlockDamageCause, BlockEditor } from "../grid/BlockEditor";
import { BlockType, isSolidBlock } from "../grid/BlockType";
import { NO_BUILDING, VoxelGrid } from "../grid/VoxelGrid";
import { CombatEvent } from "../combat/CombatEvents";
import { SquadCombat } from "../combat/SquadCombat";
import { SiegeConfig } from "../combat/SiegeConfig";

// Fixed order in which a sluice looks for the water behind it.
const DIR_X: readonly number[] = [1, -1, 0, 0];
const DIR_Z: readonly number[] = [0, 0, 1, -1];

/** One sluice surge travelling along its flow direction. */
export interface ActiveWave {
  readonly id: number;
  x: number;
  y: number;
  z: number;
  readonly dx: number;
  readonly dz: number;
  readonly hitPlayers: Set<number>;
  readonly hitEnemies: Set<number>;
}

/**
 * Sluice waves: opening a sluice at Y >= 2 with water behind it sends a surge one
 * cell per water tick away from the water. The surge destroys DrySand on its way,
 * hits every squad it passes once and stops at any other block or at the sea.
 */
export class WaveSystem {
  private waves: ActiveWave[] = [];
  private nextId = 0;

  constructor(
    private readonly grid: VoxelGrid,
    private readonly blockEditor: BlockEditor,
    private readonly combat: SquadCombat,
    private readonly config: SiegeConfig
  ) {}

  public getActiveWaves(): readonly ActiveWave[] {
    return this.waves;
  }

  /** Reports a wave when the newly opened sluice has water behind it at its level. */
  public onSluiceOpened(x: number, y: number, z: number): CombatEvent[] {
    if (y < this.config.sluiceWave.minSluiceY) return [];
    if (!this.grid.isInBounds(x, y, z)) return [];
    for (let d = 0; d < DIR_X.length; d++) {
      const wx = x + DIR_X[d];
      const wz = z + DIR_Z[d];
      if (!this.grid.isInBounds(wx, y, wz)) continue;
      if (this.grid.waterLevel[this.grid.getIndex(wx, y, wz)] <= 0) continue;
      const dx = DIR_X[d] === 0 ? 0 : -DIR_X[d];
      const dz = DIR_Z[d] === 0 ? 0 : -DIR_Z[d];
      const wave: ActiveWave = {
        id: this.nextId++,
        x, y, z,
        dx,
        dz,
        hitPlayers: new Set<number>(),
        hitEnemies: new Set<number>()
      };
      this.waves.push(wave);
      return [{
        type: "SLUICE_WAVE_STARTED",
        waveId: wave.id, x, y, z, dx: wave.dx, dz: wave.dz
      }];
    }
    return [];
  }

  /** Advances every active surge by one water tick. */
  public step(): CombatEvent[] {
    const events: CombatEvent[] = [];
    const remaining: ActiveWave[] = [];
    const speed = this.config.sluiceWave.waveSpeedCellsPerWaterTick;
    const grid = this.grid;

    for (let i = 0; i < this.waves.length; i++) {
      const wave = this.waves[i];
      let active = true;
      for (let s = 0; s < speed && active; s++) {
        const nx = wave.x + wave.dx;
        const nz = wave.z + wave.dz;
        if (nx < 0 || nx >= grid.width || nz < 0 || nz >= grid.depth) {
          active = false;
          break;
        }
        if (grid.seaMask[grid.getFlatIndex(nx, nz)] === 1) {
          active = false;
          break;
        }
        const idx = grid.getIndex(nx, wave.y, nz);
        if (grid.buildingId[idx] !== NO_BUILDING || grid.structureMask[idx] !== 0) {
          active = false;
          break;
        }
        const block = grid.blockType[idx] as BlockType;
        if (block === BlockType.DrySand) {
          if (!this.blockEditor.destroyBlock(nx, wave.y, nz, BlockDamageCause.Wave)) {
            active = false;
            break;
          }
        } else if (isSolidBlock(block)) {
          active = false;
          break;
        }

        wave.x = nx;
        wave.z = nz;
        events.push({
          type: "SLUICE_WAVE_FRONT",
          waveId: wave.id, x: nx, y: wave.y, z: nz, dx: wave.dx, dz: wave.dz
        });
        const impact = this.combat.applyWaveImpact(
          nx, wave.y, nz, wave.dx, wave.dz, wave.hitPlayers, wave.hitEnemies
        );
        for (let e = 0; e < impact.length; e++) events.push(impact[e]);
      }
      if (active) remaining.push(wave);
    }

    this.waves = remaining;
    return events;
  }
}
