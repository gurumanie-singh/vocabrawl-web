import { type Guess, isAllExact, marksFor, MAX_GUESSES, type Progress, progress, TIME_LIMIT, USUAL_LENGTH, type WordLength } from './game.ts';
import { SeededRandom } from './random.ts';
import type { WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

/**
 * Crack: everyone races to find the same hidden word in six guesses.
 *
 * Fewer guesses and a quicker finish both score, so a careful player and a fast one each have a way
 * to win.
 */
export class CrackGame {
  readonly guesses: Guess[] = [];

  constructor(readonly answer: string) {}

  static deal(seed: number, bank: WordBank, letters: WordLength = USUAL_LENGTH): CrackGame {
    return new CrackGame(new SeededRandom(seed, 'crack.answer').pick(bank.answers(letters)) ?? 'WORDS');
  }

  get letters(): WordLength {
    return this.answer.length as WordLength;
  }

  get isSolved(): boolean {
    return isAllExact(this.guesses.at(-1)?.marks ?? []);
  }

  get isOver(): boolean {
    return this.isSolved || this.guesses.length >= MAX_GUESSES;
  }

  /** Why a word can't be played, or `null` when it can. */
  rejection(word: string, book: WordBook): 'finished' | 'tooShort' | 'alreadyTried' | 'notAWord' | null {
    if (this.isOver) return 'finished';
    if (word.length !== this.letters) return 'tooShort';
    if (this.guesses.some((guess) => guess.word === word)) return 'alreadyTried';
    return word === this.answer || book.contains(word) ? null : 'notAWord';
  }

  /** Plays a word that `rejection` has nothing against. */
  play(word: string): void {
    if (this.isOver || word.length !== this.letters) return;
    this.guesses.push({ word, marks: marksFor(word, this.answer) });
  }

  /** One guess fewer is worth 50 seconds. */
  static points(guesses: number, time: number): number {
    const left = Math.max(0, TIME_LIMIT.crack - Math.max(0, time));
    return 100 * (MAX_GUESSES + 4 - guesses) + Math.trunc(left * 2);
  }

  progress(time: number): Progress {
    return progress({
      score: this.isSolved ? CrackGame.points(this.guesses.length, time) : 0,
      steps: this.guesses.length,
      isSolved: this.isSolved,
      isFinished: this.isOver,
      time,
      marks: this.guesses.map((guess) => guess.marks.join('')).join(''),
    });
  }
}
