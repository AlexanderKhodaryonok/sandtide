import { BuildingManager } from "../economy/buildings/BuildingManager";
import { CombatEvent } from "./CombatEvents";
import { EnemyManager } from "./EnemyManager";
import { SiegeConfig } from "./SiegeConfig";
import { SiegeOutcome, SiegePhase } from "./SiegeTypes";

/**
 * Drives the siege flow: a build phase waiting for the player's assault order,
 * a combat phase for every wave in shared-data/siege.json, then a build phase
 * before the next wave. The siege waits until the player has built a town hall;
 * its fall ends the siege immediately, clearing the last wave wins it.
 */
export class SiegeDirector {
  private phaseValue: SiegePhase = SiegePhase.Build;
  private outcomeValue: SiegeOutcome = SiegeOutcome.Ongoing;
  private waveNumberValue = 1;
  private readonly waveCountValue: number;

  constructor(
    private readonly buildings: BuildingManager,
    private readonly enemies: EnemyManager,
    config: SiegeConfig
  ) {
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

  public get isCombatOngoing(): boolean {
    return this.outcomeValue === SiegeOutcome.Ongoing && this.phaseValue === SiegePhase.Combat;
  }

  public get isOngoing(): boolean {
    return this.outcomeValue === SiegeOutcome.Ongoing;
  }

  /** The build-phase skip button: starts the coming wave at once, once a town hall stands. */
  public startAssault(): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing || this.phaseValue !== SiegePhase.Build) return [];
    const townHall = this.buildings.townHall;
    if (townHall === null) return [];
    if (!townHall.isAlive) return this.defeat();
    return this.beginCombat();
  }

  /** Checks the town hall on every 10 Hz world tick; waves only start on START_ASSAULT. */
  public stepWorld(): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing) return [];
    const townHall = this.buildings.townHall;
    if (townHall === null) return [];
    if (!townHall.isAlive) return this.defeat();
    return [];
  }

  /** Checks for defeat or a cleared wave after one 20 Hz combat tick. */
  public afterCombatTick(): CombatEvent[] {
    if (this.outcomeValue !== SiegeOutcome.Ongoing || this.phaseValue !== SiegePhase.Combat) return [];
    const townHall = this.buildings.townHall;
    if (townHall === null || !townHall.isAlive) return this.defeat();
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
    events.push({
      type: "PHASE_CHANGED",
      phase: SiegePhase.Build,
      waveNumber: this.waveNumberValue,
      waveCount: this.waveCountValue
    });
    return events;
  }

  private defeat(): CombatEvent[] {
    this.outcomeValue = SiegeOutcome.Defeat;
    return [{ type: "SIEGE_ENDED", outcome: SiegeOutcome.Defeat, waveNumber: this.waveNumberValue }];
  }

  private beginCombat(): CombatEvent[] {
    this.phaseValue = SiegePhase.Combat;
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
