/**
 * Generic object pool. Particles are created once and recycled, so a coin burst
 * allocates nothing and the garbage collector never stalls a frame mid effect.
 */
export class Pool<T> {
  private free: T[] = [];
  private created = 0;

  constructor(
    private readonly factory: () => T,
    private readonly capacity: number,
    prewarm = 0,
  ) {
    for (let i = 0; i < Math.min(prewarm, capacity); i++) {
      this.free.push(this.factory());
      this.created++;
    }
  }

  /** Returns an object, or null when the budget is spent (callers skip the spawn). */
  acquire(): T | null {
    const item = this.free.pop();
    if (item !== undefined) return item;
    if (this.created >= this.capacity) return null;
    this.created++;
    return this.factory();
  }

  release(item: T): void {
    this.free.push(item);
  }

  get size(): number {
    return this.created;
  }

  get inUse(): number {
    return this.created - this.free.length;
  }

  get max(): number {
    return this.capacity;
  }
}
