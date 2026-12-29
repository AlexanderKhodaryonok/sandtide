/** Deterministic binary min-heap for road planning (ties broken by insertion order). */
export class RoadSearchHeap {
  private readonly indices: number[] = [];
  private readonly costs: number[] = [];
  private readonly order: number[] = [];
  private nextOrder = 0;

  public get size(): number {
    return this.indices.length;
  }

  public clear(): void {
    this.indices.length = 0;
    this.costs.length = 0;
    this.order.length = 0;
    this.nextOrder = 0;
  }

  private less(a: number, b: number): boolean {
    return this.costs[a] < this.costs[b] ||
      (this.costs[a] === this.costs[b] && this.order[a] < this.order[b]);
  }

  private swap(a: number, b: number): void {
    const i = this.indices[a];
    const c = this.costs[a];
    const o = this.order[a];
    this.indices[a] = this.indices[b];
    this.costs[a] = this.costs[b];
    this.order[a] = this.order[b];
    this.indices[b] = i;
    this.costs[b] = c;
    this.order[b] = o;
  }

  public push(index: number, cost: number): void {
    let pos = this.indices.length;
    this.indices.push(index);
    this.costs.push(cost);
    this.order.push(this.nextOrder++);
    while (pos > 0) {
      const parent = (pos - 1) >> 1;
      if (!this.less(pos, parent)) break;
      this.swap(pos, parent);
      pos = parent;
    }
  }

  public popIndex(): number {
    const first = this.indices[0];
    const last = this.indices.length - 1;
    if (last > 0) {
      this.indices[0] = this.indices[last];
      this.costs[0] = this.costs[last];
      this.order[0] = this.order[last];
      this.indices.pop();
      this.costs.pop();
      this.order.pop();
      let pos = 0;
      const n = this.indices.length;
      while (true) {
        const left = pos * 2 + 1;
        if (left >= n) break;
        const right = left + 1;
        let child = left;
        if (right < n && this.less(right, left)) child = right;
        if (!this.less(child, pos)) break;
        this.swap(pos, child);
        pos = child;
      }
    } else {
      this.indices.pop();
      this.costs.pop();
      this.order.pop();
    }
    return first;
  }
}
