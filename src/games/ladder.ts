import { type Progress, progress } from './game.ts';
import { SeededRandom } from './random.ts';
import type { LadderPuzzle, WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

export type LadderOutcome =
  /** A good step. The ladder continues. */
  | { kind: 'step' }
  /** The target was reached and the next ladder is showing. */
  | { kind: 'climbed'; points: number; isUnderPar: boolean }
  | { kind: 'notAWord' }
  /** That letter is already there. */
  | { kind: 'unchanged' };

/** Ladder: turn one word into another, one letter at a time. Climb as many as you can. */
export class LadderGame {
  static readonly COUNT = 24;
  static readonly LETTERS = 4;

  index = 0;
  /** Words so far on the current ladder, starting word first. */
  chain: string[];
  score = 0;
  climbed = 0;

  constructor(readonly puzzles: readonly LadderPuzzle[]) {
    this.chain = this.current ? [this.current.start] : [];
  }

  static deal(seed: number, bank: WordBank): LadderGame {
    const random = new SeededRandom(seed, 'ladder');
    const pools = new Map<number, LadderPuzzle[]>();
    for (const par of [...bank.ladders.keys()].sort()) pools.set(par, random.shuffled(bank.ladders.get(par)!));
    const puzzles: LadderPuzzle[] = [];
    for (let position = 0; position < LadderGame.COUNT; position++) {
      const puzzle = pools.get(LadderGame.par(position))?.pop();
      if (puzzle) puzzles.push(puzzle);
    }
    return new LadderGame(puzzles);
  }

  /** Ladders get taller as the round goes on. */
  static par(position: number): number {
    if (position === 0) return 2;
    if (position < 4) return 3;
    if (position < 7) return 4;
    return position % 2 === 0 ? 5 : 4;
  }

  get current(): LadderPuzzle | undefined {
    return this.puzzles[this.index];
  }

  get word(): string {
    return this.chain.at(-1) ?? '';
  }

  get stepsTaken(): number {
    return Math.max(0, this.chain.length - 1);
  }

  get isOver(): boolean {
    return this.current === undefined;
  }

  static points(par: number, steps: number): number {
    return par * 100 + (steps <= par ? 100 : 0) + (steps < par ? 100 : 0);
  }

  /** Changes one letter of the current word. */
  change(position: number, letter: string, book: WordBook): LadderOutcome {
    const { current, word } = this;
    if (!current || word[position] === undefined || word[position] === letter) return { kind: 'unchanged' };
    const next = word.slice(0, position) + letter + word.slice(position + 1);
    if (!current.route.includes(next) && !book.contains(next)) return { kind: 'notAWord' };

    // Stepping back onto an earlier word takes the detour off the ladder.
    const earlier = this.chain.indexOf(next);
    if (earlier >= 0) this.chain.length = earlier + 1;
    else this.chain.push(next);
    if (next !== current.target) return { kind: 'step' };

    const steps = this.stepsTaken;
    const points = LadderGame.points(current.par, steps);
    this.score += points;
    this.climbed += 1;
    this.advance();
    return { kind: 'climbed', points, isUnderPar: steps < current.par };
  }

  undo(): void {
    if (this.chain.length > 1) this.chain.pop();
  }

  skip(): void {
    if (!this.isOver) this.advance();
  }

  private advance(): void {
    this.index += 1;
    this.chain = this.current ? [this.current.start] : [];
  }

  progress(time: number): Progress {
    return progress({ score: this.score, steps: this.climbed, isSolved: this.climbed > 0, isFinished: this.isOver, time });
  }
}
