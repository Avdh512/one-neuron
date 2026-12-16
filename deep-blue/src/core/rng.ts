/**
 * Small, fast, seedable PRNG (mulberry32).
 * Every stochastic process in DEEP BLUE uses an explicit RNG instance backed by
 * this generator, so an experiment can be replayed exactly from its seed and
 * serialized RNG state.
 */
export class RNG {
  private s: number;

  constructor(seed: number | string = 1) {
    if (typeof seed === 'string') seed = hashString(seed);
    this.s = (seed >>> 0) || 0x9e3779b9;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.min(items.length - 1, Math.floor(this.next() * items.length))];
  }

  /** Approximate standard normal via Box-Muller. */
  gaussian(mean = 0, std = 1): number {
    const u = Math.max(1e-12, this.next());
    const v = this.next();
    return mean + std * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  getState(): number {
    return this.s >>> 0;
  }

  setState(state: number): void {
    this.s = state >>> 0;
  }

  clone(): RNG {
    const r = new RNG(1);
    r.s = this.s;
    return r;
  }
}

export function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function randomSeed(): number {
  return (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
}
