import type { Guess, Mark } from '../games/game.ts';
import type { SeededRandom } from '../games/random.ts';
import { blend, clamp } from './skill.ts';

/** What a guess is worth if a word turns out to be the hidden one. */
type Worth = (guess: string, answer: string) => number;

/**
 * Picks a bot's next guess in Crack and Duel.
 *
 * It sees only what a player sees: the words tried and their colours. It is never given the answer.
 * It makes the mistakes people make: some words don't come to mind, and now and then it overlooks what
 * an earlier word said, though never a green letter. Stronger bots compare a few words and take the one
 * that tells them most, or earns them most.
 */
export class BotGuesser {
  private readonly skill: number;
  /** The words that would come to mind. */
  private readonly words: readonly string[];

  /** `memory` is the same for the whole game, so a word that doesn't come to mind never does. */
  constructor(private readonly all: readonly string[], skill: number, memory: SeededRandom) {
    this.skill = clamp(skill);
    const known = 1 - 0.24 * (1 - this.skill) ** 1.6;
    this.words = this.skill === 1 ? all : all.filter(() => memory.chance(known));
  }

  /** How many words it weighs up before choosing. */
  private get considered(): number {
    return 1 + Math.trunc(this.skill * this.skill * 9 + 0.5);
  }

  nextGuess(guesses: readonly Guess[], random: SeededRandom, worth?: Worth): string {
    if (this.words.length === 0) return this.all[0] ?? 'WORDS';
    if (guesses.length === 0) return this.skill > 0.6 ? this.best(this.words, random, worth) : random.pick(this.words)!;

    const overlooks = 0.34 * (1 - this.skill) ** 1.3 + 0.01;
    const tried = guesses.map(({ word, marks }) => ({ word, marks, seen: asNumber(marks), isOverlooked: random.chance(overlooks) }));
    const fits = (word: string): boolean => tried.every((guess) => (guess.isOverlooked
      ? guess.word !== word && guess.marks.every((mark, index) => mark !== 2 || word[index] === guess.word[index])
      : pattern(guess.word, word) === guess.seen));
    const candidates = this.words.filter(fits);
    // Nothing comes to mind. After a good look, something often does.
    if (candidates.length === 0) return (random.chance(blend(this.skill, 0.3, 0.9)) ? this.all.find(fits) : undefined) ?? random.pick(this.words)!;
    return candidates.length > 2 && this.considered > 1 ? this.best(candidates, random, worth) : random.pick(candidates)!;
  }

  /**
   * The most useful of a small random handful: the one that's worth most, or whose colours would split the
   * remaining words most evenly.
   */
  private best(pool: readonly string[], random: SeededRandom, worth?: Worth): string {
    let best = pool[random.int(pool.length)]!;
    let bestScore = -Infinity;
    const sampleSize = Math.min(pool.length, 60);
    for (let attempt = 0; attempt < this.considered; attempt++) {
      const candidate = pool[random.int(pool.length)]!;
      const buckets = new Map<number, number>();
      let score = 0;
      for (let sample = 0; sample < sampleSize; sample++) {
        const other = pool.length <= 60 ? pool[sample]! : pool[random.int(pool.length)]!;
        if (worth) {
          score += worth(candidate, other);
        } else {
          const seen = pattern(candidate, other), count = buckets.get(seen) ?? 0;
          buckets.set(seen, count + 1);
          // The sum of the squares, one word at a time. Fewer together is better.
          score -= 2 * count + 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }
}

const asNumber = (marks: readonly Mark[]): number => marks.reduce<number>((sum, mark) => sum * 3 + mark, 0);

/** The same rules as `marksFor`, packed into one number and without making any objects. */
export function pattern(guess: string, answer: string): number {
  const { length } = guess;
  let used = 0, exact = 0;
  for (let index = 0; index < length; index++) {
    if (guess.charCodeAt(index) === answer.charCodeAt(index)) exact |= 1 << index;
  }
  used = exact;
  let result = 0;
  for (let index = 0; index < length; index++) {
    let mark = 0;
    if (exact & (1 << index)) {
      mark = 2;
    } else {
      for (let other = 0; other < length; other++) {
        if (used & (1 << other) || guess.charCodeAt(index) !== answer.charCodeAt(other)) continue;
        used |= 1 << other;
        mark = 1;
        break;
      }
    }
    result = result * 3 + mark;
  }
  return result;
}
