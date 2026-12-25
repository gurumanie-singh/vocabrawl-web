import { type Progress, progress } from './game.ts';
import { SeededRandom } from './random.ts';
import type { Meaning, WordBank } from '../words/bank.ts';

export interface Question {
  definition: string;
  options: string[];
  correct: number;
}

/** Blitz: read what a word means and tap the right one, fast. */
export class BlitzGame {
  static readonly COUNT = 40;
  static readonly OPTIONS = 4;
  static readonly LONGEST_STREAK = 5;
  /** Seconds the right answer stays on screen after a miss. */
  static readonly WRONG_PAUSE = 1.1;

  index = 0;
  score = 0;
  correct = 0;
  streak = 0;

  constructor(readonly questions: readonly Question[]) {}

  static deal(seed: number, bank: WordBank): BlitzGame {
    const random = new SeededRandom(seed, 'blitz');
    const pools = new Map<number, Meaning[]>();
    for (const level of [1, 2, 3]) pools.set(level, random.shuffled(bank.meanings.filter((meaning) => meaning.level === level)));
    const take = (level: number) => pools.get(level)?.pop();
    const questions: Question[] = [];
    for (let position = 0; position < BlitzGame.COUNT; position++) {
      const meaning = take(BlitzGame.level(position)) ?? take(2) ?? take(1);
      if (!meaning) break;
      const question = ask(meaning, bank.meanings, random);
      if (question) questions.push(question);
    }
    return new BlitzGame(questions);
  }

  /** Starts gently, then mixes in harder words. */
  static level(position: number): number {
    if (position < 3) return 1;
    if (position < 10) return position % 3 === 2 ? 1 : 2;
    return position % 3 === 0 ? 3 : 2;
  }

  get current(): Question | undefined {
    return this.questions[this.index];
  }

  get isOver(): boolean {
    return this.current === undefined;
  }

  static points(streak: number): number {
    return 100 + 20 * Math.min(streak, BlitzGame.LONGEST_STREAK);
  }

  /** The points won, or `null` for a wrong answer. */
  answer(option: number): number | null {
    const { current } = this;
    if (!current) return null;
    this.index += 1;
    if (option !== current.correct) {
      this.streak = 0;
      return null;
    }
    const points = BlitzGame.points(this.streak);
    this.score += points;
    this.correct += 1;
    this.streak += 1;
    return points;
  }

  progress(time: number): Progress {
    return progress({ score: this.score, steps: this.correct, isSolved: this.correct > 0, isFinished: this.isOver, time });
  }
}

function ask(meaning: Meaning, all: readonly Meaning[], random: SeededRandom): Question | null {
  // Same part of speech, similar difficulty, and never a near-synonym.
  const rivals = all.filter((other) =>
    other.kind === meaning.kind && other.word !== meaning.word
    && (other.group === '' || other.group !== meaning.group)
    && Math.abs(other.level - meaning.level) <= 1);
  const options = [meaning.word];
  const usedGroups = new Set([meaning.group]);
  for (const rival of random.shuffled(rivals)) {
    if (options.length >= BlitzGame.OPTIONS) break;
    if (rival.group !== '') {
      if (usedGroups.has(rival.group)) continue;
      usedGroups.add(rival.group);
    }
    options.push(rival.word);
  }
  if (options.length < BlitzGame.OPTIONS) return null;
  const mixed = random.shuffled(options);
  return { definition: meaning.definition, options: mixed, correct: mixed.indexOf(meaning.word) };
}
