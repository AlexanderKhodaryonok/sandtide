import { CombatEvent } from "./CombatEvents";
import { EnemyManager } from "./EnemyManager";
import { FlagStandard } from "./FlagStandard";
import { SiegeConfig } from "./SiegeConfig";
import { SiegeOutcome, SiegePhase } from "./SiegeTypes";

/**
 * Drives the siege clock: an opening build phase (90 s or skipped), a combat phase
 * for every wave in shared-data/siege.json, then a build phase before the next wave.
 * The flag falling ends the siege immediately; clearing the last wave wins it.
 */
export class SiegeDirector {
  private phaseValue: SiegePhase = SiegePhase.Build;
  private outcomeValue: SiegeOutcome = SiegeOutcome.Ongoing;
  private waveNumberValue = 1;
  private timeLeftMs: number;
  private readonly waveCountValue: number;

  constructor(
    private readonly flag: FlagStandard,
    private readonly enemies: EnemyManager,
    private readonly config: SiegeConfig
  ) {
    this.timeLeftMs = config.buildPhaseMs;
    this.waveCountValue = config.waves.length;
  }

  public get phase(): SiegePhase {
    return this.phaseValue;
  }

  public get outcome(): SiegeOutcome {
    return this.outcomeValue;
  }

  /** 1-based wave being prepared or fought. */
  public get waveNumber(): number {
    return this.waveNumberValue;
  }

  public get waveCount(): number {
    return this.waveCountValue;
  }

  public get phaseTimeLeftMs(): number {
    return this.timeLeftMs;
  }

  public get isCombatOngoing(): boolean {
    return this.outcomeValue === SiegeOutcome.Ongoing && this.phaseValue === SiegePhase.Combat;
  }

  public get isOngoing(): boolean {
    return this.outcomeValue === SiegeOutcome.Ongoing;
  }

  /** The build-phase skip button: starts the coming wave at once. */
  public startAssault(): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing || this.phaseValue !== SiegePhase.Build) return [];
    if (!this.flag.isAlive) {
      this.outcomeValue = SiegeOutcome.Defeat;
      return [{ type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: this.waveNumberValue }];
    }
    return this.beginCombat();
  }

  /** Advances the build timer by one 10 Hz world tick. */
  public stepWorld(tickMs: number): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing) return [];
    if (!this.flag.isAlive) {
      this.outcomeValue = SiegeOutcome.Defeat;
      return [{ type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: this.waveNumberValue }];
    }
    if (this.phaseValue !== SiegePhase.Build) return [];
    this.timeLeftMs -= tickMs;
    if (this.timeLeftMs > 0) return [];
    return this.beginCombat();
  }

  /** Checks for defeat or a cleared wave after one 20 Hz combat tick. */
  public afterCombatTick(): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing || this.phaseValue !== SiegePhase.Combat) return [];
    if (!this.flag.isAlive) {
      this.outcomeValue = SiegeOutcome.Defeat;
      return [{ type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: this.waveNumberValue }];
    }
    if (this.enemies.count > 0) return [];

    const events: CombatEvent[] = [{
      type: "WAVE_CLEARED",
      waveNumber: this.waveNumberValue,
      waveCount: this.waveCountValue
    }];
    if (this.waveNumberValue >= this.waveCountValue) {
      this.outcomeValue = SiegeOutcome.Victory;
      events.push({ type: "SIEGE_ENDED", outcome: SiegeOutcome.Victory, waveNumber: this.waveNumberValue });
      return events;
    }
    this.phaseValue = SiegePhase.Build;
    this.waveNumberValue++;
    this.timeLeftMs = this.config.buildPhaseMs;
    events.push({
      type: "PHASE_CHANGED",
      phase: SiegePhase.Build,
      waveNumber: this.waveNumberValue,
      waveCount: this.waveCountValue
    });
    return events;
  }

  private beginCombat(): CombatEvent[] {
    this.phaseValue = SiegePhase.Combat;
    this.timeLeftMs = 0;
    const spawned = this.enemies.spawnWave(this.waveNumberValue - 1);
    const enemyIds: number[] = [];
    for (let i = 0; i < spawned.enemies.length; i++) enemyIds.push(spawned.enemies[i].id);

    const events: CombatEvent[] = [
      {
        type: "PHASE_CHANGED",
        phase: SiegePhase.Combat,
        waveNumber: this.waveNumberValue,
        waveCount: this.waveCountValue
      },
      {
        type: "WAVE_STARTED",
        waveNumber: this.waveNumberValue,
        waveCount: this.waveCountValue,
        enemyIds
      }
    ];
    for (let i = 0; i < spawned.events.length; i++) events.push(spawned.events[i]);
    return events;
  }
}
