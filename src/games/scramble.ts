import { type Progress, progress } from './game.ts';
import { SeededRandom } from './random.ts';
import type { WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

export interface ScramblePuzzle {
  answer: string;
  /** The same letters, mixed up. Never itself a word. */
  letters: string[];
}

/** Scramble: unjumble as many words as you can before the clock runs out. */
export class ScrambleGame {
  static readonly COUNT = 40;
  static readonly LONGEST_STREAK = 5;

  index = 0;
  score = 0;
  solved = 0;
  streak = 0;

  constructor(readonly puzzles: readonly ScramblePuzzle[]) {}

  static deal(seed: number, bank: WordBank): ScrambleGame {
    const random = new SeededRandom(seed, 'scramble');
    const pools = new Map<number, string[]>();
    for (const length of [...bank.scramble.keys()].sort()) {
      pools.set(length, random.shuffled([...bank.scramble.get(length)!].sort()));
    }
    const puzzles: ScramblePuzzle[] = [];
    for (let position = 0; position < ScrambleGame.COUNT; position++) {
      const answer = pools.get(ScrambleGame.length(position))?.pop();
      if (answer) puzzles.push({ answer, letters: mix(answer, random, bank.book) });
    }
    return new ScrambleGame(puzzles);
  }

  /** Words get longer as the round goes on. */
  static length(position: number): number {
    if (position < 2) return 4;
    if (position < 6) return 5;
    if (position < 11) return 6;
    return [5, 6, 7][position % 3]!;
  }

  get current(): ScramblePuzzle | undefined {
    return this.puzzles[this.index];
  }

  get isOver(): boolean {
    return this.current === undefined;
  }

  static points(length: number, streak: number): number {
    const base = length <= 4 ? 100 : length === 5 ? 150 : length === 6 ? 220 : 300;
    return base + (base / 10) * Math.min(streak, ScrambleGame.LONGEST_STREAK);
  }

  /**
   * Any dictionary word that uses exactly these letters is right, not only the one the puzzle was
   * made from.
   */
  accepts(word: string, book: WordBook): boolean {
    const { current } = this;
    if (!current || [...word].sort().join() !== [...current.letters].sort().join()) return false;
    return word === current.answer || book.contains(word);
  }

  /** The points won, or `null` when the word is wrong. */
  submit(word: string, book: WordBook): number | null {
    if (!this.accepts(word, book)) {
      this.streak = 0;
      return null;
    }
    const points = ScrambleGame.points(word.length, this.streak);
    this.score += points;
    this.solved += 1;
    this.streak += 1;
    this.index += 1;
    return points;
  }

  skip(): void {
    if (this.isOver) return;
    this.streak = 0;
    this.index += 1;
  }

  progress(time: number): Progress {
    return progress({ score: this.score, steps: this.solved, isSolved: this.solved > 0, isFinished: this.isOver, time });
  }
}

function mix(word: string, random: SeededRandom, book: WordBook): string[] {
  const letters = [...word];
  for (let attempt = 0; attempt < 24; attempt++) {
    const mixed = random.shuffled(letters);
    if (!book.contains(mixed.join(''))) return mixed;
  }
  return letters.reverse();
}
