/**
 * The dictionary that decides whether a typed word counts.
 *
 * About 119,000 words stay in the block of bytes they arrived in and are searched in place. That is
 * ready in a few milliseconds on a phone, and doesn't make a string for every word.
 */
export class WordBook {
  /** Where each word begins. */
  private readonly starts: Uint32Array;
  readonly count: number;

  /** `bytes` is sorted, in capitals, with one word on each line. */
  constructor(private readonly bytes: Uint8Array) {
    const starts = new Uint32Array(Math.ceil(bytes.length / 2));
    let count = 0;
    let atStart = true;
    for (let index = 0; index < bytes.length; index++) {
      const isLetter = bytes[index]! >= 65 && bytes[index]! <= 90;
      if (isLetter && atStart) starts[count++] = index;
      atStart = !isLetter;
    }
    this.starts = starts.slice(0, count);
    this.count = count;
  }

  /** True when `word`, in capitals, is in the dictionary. */
  contains(word: string): boolean {
    if (!/^[A-Z]+$/.test(word)) return false;
    let low = 0, high = this.count - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const order = this.compare(this.starts[middle]!, word);
      if (order === 0) return true;
      if (order < 0) low = middle + 1;
      else high = middle - 1;
    }
    return false;
  }

  /** True when some word starts like this, and has `length` letters if that's given. */
  begins(start: string, length?: number): boolean {
    if (!/^[A-Z]+$/.test(start)) return start === '';
    let low = 0, high = this.count;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this.compare(this.starts[middle]!, start) < 0) low = middle + 1;
      else high = middle;
    }
    for (let index = low; index < this.count; index++) {
      const word = this.starts[index]!;
      for (let letter = 0; letter < start.length; letter++) if (this.bytes[word + letter] !== start.charCodeAt(letter)) return false;
      if (length === undefined || this.lengthAt(word) === length) return true;
    }
    return false;
  }

  private ends(at: number): boolean {
    const stored = this.bytes[at] ?? 10;
    return stored < 65 || stored > 90;
  }

  private lengthAt(start: number): number {
    let length = 0;
    while (!this.ends(start + length)) length += 1;
    return length;
  }

  /** Orders the word stored at `start` against `word`: below, at or above zero. */
  private compare(start: number, word: string): number {
    for (let index = 0; ; index++) {
      const stored = this.bytes[start + index] ?? 10;
      const hasEnded = this.ends(start + index);
      if (hasEnded || index === word.length) return hasEnded ? (index === word.length ? 0 : -1) : 1;
      const difference = stored - word.charCodeAt(index);
      if (difference !== 0) return difference;
    }
  }
}
