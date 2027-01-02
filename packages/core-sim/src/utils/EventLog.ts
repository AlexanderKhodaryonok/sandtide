/** Small FIFO of typed change events, drained by the simulation owner once per step. */
export class EventLog<T> {
  private readonly items: T[] = [];

  public push(event: T): void {
    this.items.push(event);
  }

  public drain(): T[] {
    const drained = this.items.slice();
    this.items.length = 0;
    return drained;
  }

  public clear(): void {
    this.items.length = 0;
  }
}
