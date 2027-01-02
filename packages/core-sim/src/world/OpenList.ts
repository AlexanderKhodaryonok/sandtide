/**
 * Binary min-heap of cell indices serving as the A* open list.
 * Order: lower f, then lower h, then lower cell index. It is a total order, so
 * ties always resolve the same way. Outdated duplicates are left in place and
 * skipped by the caller through its closed set.
 */
export class OpenList {
  public count: number = 0;

  private items: Int32Array;
  private fScore: Int32Array;
  private hScore: Int32Array;

  constructor(initialCapacity: number) {
    this.items = new Int32Array(initialCapacity);
    this.fScore = new Int32Array(initialCapacity);
    this.hScore = new Int32Array(initialCapacity);
  }

  public clear(): void {
    this.count = 0;
  }

  public push(item: number, f: number, h: number): void {
    if (this.count === this.items.length) this.grow();
    let i = this.count;
    this.count++;
    this.items[i] = item;
    this.fScore[i] = f;
    this.hScore[i] = h;

    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.isBefore(i, parent)) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  public pop(): number {
    const top = this.items[0];
    this.count--;
    if (this.count > 0) {
      this.copy(this.count, 0);
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let best = i;
        if (left < this.count && this.isBefore(left, best)) best = left;
        if (right < this.count && this.isBefore(right, best)) best = right;
        if (best === i) break;
        this.swap(i, best);
        i = best;
      }
    }
    return top;
  }

  private isBefore(a: number, b: number): boolean {
    if (this.fScore[a] !== this.fScore[b]) return this.fScore[a] < this.fScore[b];
    if (this.hScore[a] !== this.hScore[b]) return this.hScore[a] < this.hScore[b];
    return this.items[a] < this.items[b];
  }

  private swap(a: number, b: number): void {
    const item = this.items[a];
    this.items[a] = this.items[b];
    this.items[b] = item;

    const f = this.fScore[a];
    this.fScore[a] = this.fScore[b];
    this.fScore[b] = f;

    const h = this.hScore[a];
    this.hScore[a] = this.hScore[b];
    this.hScore[b] = h;
  }

  private copy(from: number, to: number): void {
    this.items[to] = this.items[from];
    this.fScore[to] = this.fScore[from];
    this.hScore[to] = this.hScore[from];
  }

  private grow(): void {
    this.items = this.doubled(this.items);
    this.fScore = this.doubled(this.fScore);
    this.hScore = this.doubled(this.hScore);
  }

  private doubled(source: Int32Array): Int32Array {
    const result = new Int32Array(source.length * 2);
    result.set(source);
    return result;
  }
}
