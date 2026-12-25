// A small random generator that deals the same puzzle from the same number, here and in the iPhone app.
//
// It works on 64-bit numbers, which JavaScript doesn't have, so each one is kept as two halves of
// 32 bits. `tests/same-as-app.test.ts` compares the results with the app's own.

/** The upper half of the product of two 32-bit numbers. */
function upper(a: number, b: number): number {
  const aLow = a & 0xffff, aHigh = a >>> 16, bLow = b & 0xffff, bHigh = b >>> 16;
  const first = aHigh * bLow + ((aLow * bLow) >>> 16);
  const second = aLow * bHigh + (first & 0xffff);
  return (aHigh * bHigh + (first >>> 16) + (second >>> 16)) >>> 0;
}

/** A stable fingerprint of some text (64-bit FNV-1a), as its two halves. */
export function fingerprint(text: string): [high: number, low: number] {
  let high = 0xcbf29ce4, low = 0x84222325;
  for (const byte of new TextEncoder().encode(text)) {
    low = (low ^ byte) >>> 0;
    // Times 0x100000001B3, which is 2^40 + 0x1B3.
    high = (Math.imul(high, 0x1b3) + upper(low, 0x1b3) + (low << 8)) >>> 0;
    low = Math.imul(low, 0x1b3) >>> 0;
  }
  return [high, low];
}

export class SeededRandom {
  private high: number;
  private low: number;
  // The last number drawn.
  private outHigh = 0;
  private outLow = 0;

  /**
   * An independent stream for one purpose ("answer", "bot-2"), so adding a draw to one part of a
   * game never changes another part.
   */
  constructor(seed: number, stream: string) {
    const [high, low] = fingerprint(stream);
    this.high = high;
    this.low = (low ^ seed) >>> 0;
    this.next();
  }

  /** SplitMix64. */
  private next(): void {
    const sum = this.low + 0x7f4a7c15;
    this.low = sum >>> 0;
    this.high = (this.high + 0x9e3779b9 + (sum > 0xffffffff ? 1 : 0)) >>> 0;
    let high = this.high, low = this.low;
    [high, low] = this.mix(high, low, 30, 0xbf58476d, 0x1ce4e5b9);
    [high, low] = this.mix(high, low, 27, 0x94d049bb, 0x133111eb);
    this.outHigh = (high ^ (high >>> 31)) >>> 0;
    this.outLow = (low ^ ((low >>> 31) | (high << 1))) >>> 0;
  }

  /** (z ^ (z >> shift)) * by, keeping 64 bits. */
  private mix(high: number, low: number, shift: number, byHigh: number, byLow: number): [number, number] {
    const h = (high ^ (high >>> shift)) >>> 0;
    const l = (low ^ ((low >>> shift) | (high << (32 - shift)))) >>> 0;
    return [(upper(l, byLow) + Math.imul(h, byLow) + Math.imul(l, byHigh)) >>> 0, Math.imul(l, byLow) >>> 0];
  }

  /** A whole number from 0 up to, but not including, `bound`. */
  int(bound: number): number {
    if (bound <= 1) return 0;
    this.next();
    const sum = (Math.imul(this.outHigh, bound) >>> 0) + upper(this.outLow, bound);
    return upper(this.outHigh, bound) + (sum > 0xffffffff ? 1 : 0);
  }

  /** A number from 0 up to, but not including, 1. */
  unit(): number {
    this.next();
    return (this.outHigh * 2 ** 21 + (this.outLow >>> 11)) * 2 ** -53;
  }

  chance(probability: number): boolean {
    return this.unit() < probability;
  }

  pick<T>(items: readonly T[]): T | undefined {
    return items.length === 0 ? undefined : items[this.int(items.length)];
  }

  shuffled<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
      const other = this.int(index + 1);
      [result[index], result[other]] = [result[other]!, result[index]!];
    }
    return result;
  }

  /** A believable human delay: usually near `median`, now and then much longer. */
  humanDelay(median: number, spread = 0.4): number {
    const u = Math.max(this.unit(), 1e-12);
    const normal = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.unit());
    return median * Math.exp(normal * spread);
  }
}
