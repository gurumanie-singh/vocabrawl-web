import { type Progress, progress, TIME_LIMIT } from './game.ts';
import { SeededRandom } from './random.ts';
import type { Group, WordBank } from '../words/bank.ts';

export type FlockOutcome =
  | { kind: 'found'; group: Group; points: number }
  | { kind: 'miss'; isOneAway: boolean }
  /** Nothing happens: too few words, or the same four again. */
  | { kind: 'tooFew' | 'alreadyTried' };

/**
 * Flock: sixteen words, four groups of four. Find out which belong together before running out of
 * chances.
 *
 * Every group scores, and more the sooner it's found. Chances that are left at the end score too.
 */
export class FlockGame {
  static readonly SIZE = 4;
  static readonly CHANCES = 4;

  /** Groups found so far, in that order. The last one falls into place by itself. */
  readonly found: Group[] = [];
  misses = 0;
  score = 0;
  private readonly tried = new Set<string>();

  /** `groups` go from easy to hard, and `words` are all of theirs, mixed up. */
  constructor(readonly groups: readonly Group[], readonly words: readonly string[]) {}

  static deal(seed: number, bank: WordBank): FlockGame {
    const random = new SeededRandom(seed, 'flock');
    const groups = random.pick(bank.flocks) ?? [];
    return new FlockGame(groups, random.shuffled(groups.flatMap(({ words }) => words)));
  }

  get isSolved(): boolean {
    return this.groups.length > 0 && this.found.length === this.groups.length;
  }

  get isOver(): boolean {
    return this.isSolved || this.misses >= FlockGame.CHANCES;
  }

  /** The words that don't have a group yet. */
  get left(): string[] {
    return this.words.filter((word) => !this.found.some((group) => group.words.includes(word)));
  }

  /** What a group is worth this long after the start. */
  static points(time: number): number {
    return 100 + Math.trunc(Math.max(0, TIME_LIMIT.flock - Math.max(0, time)) / 2);
  }

  static readonly CHANCE_POINTS = 40;

  try(words: readonly string[], time: number): FlockOutcome {
    if (this.isOver || words.length !== FlockGame.SIZE) return { kind: 'tooFew' };
    const key = [...words].sort().join();
    if (this.tried.has(key)) return { kind: 'alreadyTried' };
    this.tried.add(key);
    const together = this.groups.map((group) => words.filter((word) => group.words.includes(word)).length);
    const most = Math.max(...together);
    if (most < FlockGame.SIZE) {
      this.misses += 1;
      return { kind: 'miss', isOneAway: most === FlockGame.SIZE - 1 };
    }
    const group = this.groups[together.indexOf(most)]!;
    let points = this.take(group, time);
    // There's only one way to put the last four together.
    if (this.found.length === this.groups.length - 1) points += this.take(this.groups.find((other) => !this.found.includes(other))!, time);
    if (this.isSolved) points += this.bonus();
    return { kind: 'found', group, points };
  }

  private take(group: Group, time: number): number {
    this.found.push(group);
    const points = FlockGame.points(time);
    this.score += points;
    return points;
  }

  private bonus(): number {
    const points = (FlockGame.CHANCES - this.misses) * FlockGame.CHANCE_POINTS;
    this.score += points;
    return points;
  }

  progress(time: number): Progress {
    return progress({ score: this.score, steps: this.found.length, isSolved: this.isSolved, isFinished: this.isOver, time });
  }
}
