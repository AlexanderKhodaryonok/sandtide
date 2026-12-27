/** The island's main objective: a fixed flag standard on the high ground. */
export class FlagStandard {
  private hpValue: number;

  constructor(
    public readonly x: number,
    public readonly y: number,
    public readonly z: number,
    public readonly maxHp: number
  ) {
    this.hpValue = maxHp;
  }

  public get hp(): number {
    return this.hpValue;
  }

  public get isAlive(): boolean {
    return this.hpValue > 0;
  }

  /** Applies damage and returns the hit points actually removed. */
  public takeDamage(amount: number): number {
    if (amount <= 0 || this.hpValue <= 0) return 0;
    const dealt = Math.min(this.hpValue, Math.floor(amount));
    this.hpValue -= dealt;
    return dealt;
  }

  public getCell(): { x: number; y: number; z: number } {
    return { x: this.x, y: this.y, z: this.z };
  }
}
