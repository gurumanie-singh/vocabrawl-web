import { type Progress, progress } from './game.ts';
import { SeededRandom } from './random.ts';
import type { WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

export type GridOutcome =
  | { kind: 'found'; word: string; points: number }
  | { kind: 'alreadyFound' | 'notAWord'; word: string }
  | { kind: 'tooShort' };

/** Grid: trace words through touching letters in a 4 by 4 square. */
export class GridGame {
  static readonly SIDE = 4;
  static readonly SHORTEST = 3;

  readonly found: string[] = [];
  score = 0;

  /**
   * `everydayWords` are hidden in this grid, longest first. Bots pick from these, and the results
   * show the best ones.
   */
  constructor(readonly letters: readonly string[], readonly everydayWords: readonly string[]) {}

  static deal(seed: number, bank: WordBank): GridGame {
    const random = new SeededRandom(seed, 'grid');
    const [letters, ...words] = (random.pick(bank.grids) ?? '').split(' ');
    // Turning or mirroring a grid keeps every word and makes it look new.
    return new GridGame(transform([...letters!], random.int(8)), words);
  }

  static areNeighbours(first: number, second: number): boolean {
    return first !== second
      && Math.abs(Math.floor(first / GridGame.SIDE) - Math.floor(second / GridGame.SIDE)) <= 1
      && Math.abs((first % GridGame.SIDE) - (second % GridGame.SIDE)) <= 1;
  }

  /** True for a path of touching squares that never reuses one. */
  static isValidPath(path: readonly number[]): boolean {
    return new Set(path).size === path.length
      && path.every((square) => Number.isInteger(square) && square >= 0 && square < GridGame.SIDE ** 2)
      && path.every((square, index) => index === 0 || GridGame.areNeighbours(path[index - 1]!, square));
  }

  word(path: readonly number[]): string {
    return path.map((square) => this.letters[square] ?? '').join('');
  }

  /** The squares that spell `word`, or `null` if it can't be traced. For players who type. */
  trace(word: string): number[] | null {
    const walk = (path: number[]): number[] | null => {
      if (path.length === word.length) return path;
      for (let square = 0; square < this.letters.length; square++) {
        if (this.letters[square] !== word[path.length] || path.includes(square)) continue;
        if (path.length > 0 && !GridGame.areNeighbours(path.at(-1)!, square)) continue;
        const whole = walk([...path, square]);
        if (whole) return whole;
      }
      return null;
    };
    return word === '' ? null : walk([]);
  }

  static points(word: string): number {
    return [0, 0, 0, 100, 200, 400, 700, 1000][word.length] ?? 1400;
  }

  submit(path: readonly number[], book: WordBook): GridOutcome {
    if (path.length < GridGame.SHORTEST || !GridGame.isValidPath(path)) return { kind: 'tooShort' };
    const word = this.word(path);
    if (this.found.includes(word)) return { kind: 'alreadyFound', word };
    if (!book.contains(word)) return { kind: 'notAWord', word };
    this.found.push(word);
    const points = GridGame.points(word);
    this.score += points;
    return { kind: 'found', word, points };
  }

  progress(time: number): Progress {
    return progress({ score: this.score, steps: this.found.length, isSolved: this.found.length > 0, time });
  }
}

function transform(letters: readonly string[], variant: number): string[] {
  const side = GridGame.SIDE;
  return letters.map((_, index) => {
    let row = Math.floor(index / side);
    let column = index % side;
    if (variant & 4) column = side - 1 - column;
    for (let turn = 0; turn < (variant & 3); turn++) [row, column] = [column, side - 1 - row];
    return letters[row * side + column]!;
  });
}
