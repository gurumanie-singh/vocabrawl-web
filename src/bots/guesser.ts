import { type Guess, type Mark } from '../games/game.ts';
import type { SeededRandom } from '../games/random.ts';
import { clamp } from './skill.ts';

/**
 * Picks a bot's next guess in Crack and Duel.
 *
 * It sees only what a player sees: the words tried and their colours. It is never given the answer.
 * Weaker bots sometimes remember just the green letters, the way people do when they're rushing, and
 * stronger ones compare a few candidates and take the one that narrows things down most.
 */
export class BotGuesser {
  private readonly skill: number;

  constructor(private readonly words: readonly string[], skill: number) {
    this.skill = clamp(skill);
  }

  /** Chance of overlooking clues on a guess. Tuned by simulating 20,000 games at each level. */
  private get slipChance(): number {
    return 0.92 * (1 - this.skill) ** 1.9 + 0.015;
  }

  /** How many candidates it weighs up before choosing. */
  private get considered(): number {
    return 1 + Math.trunc(this.skill * this.skill * 11 + 0.5);
  }

  nextGuess(guesses: readonly Guess[], random: SeededRandom): string {
    const { words } = this;
    if (words.length === 0) return 'WORDS';
    if (guesses.length === 0) return this.skill > 0.6 ? this.sharpest(words, random) : words[random.int(words.length)]!;

    const tried = guesses.map(({ word, marks }) => ({ word, marks, seen: asNumber(marks) }));
    const slips = random.chance(this.slipChance);
    const candidates = words.filter((word) => tried.every((guess) => slips
      ? guess.word !== word && guess.marks.every((mark, index) => mark !== 2 || word[index] === guess.word[index])
      : pattern(guess.word, word) === guess.seen));
    if (candidates.length === 0) return words[random.int(words.length)]!;
    if (candidates.length > 2 && this.considered > 1) return this.sharpest(candidates, random);
    return candidates[random.int(candidates.length)]!;
  }

  /**
   * The candidate whose colours would split the remaining words most evenly, out of a small random
   * handful.
   */
  private sharpest(pool: readonly string[], random: SeededRandom): string {
    let best = pool[random.int(pool.length)]!;
    let bestCost = Infinity;
    const sampleSize = Math.min(pool.length, 60);
    for (let attempt = 0; attempt < this.considered; attempt++) {
      const candidate = pool[random.int(pool.length)]!;
      const buckets = new Uint8Array(243);
      for (let sample = 0; sample < sampleSize; sample++) {
        const other = pool.length <= 60 ? pool[sample]! : pool[random.int(pool.length)]!;
        buckets[pattern(candidate, other)]! += 1;
      }
      const cost = buckets.reduce((sum, count) => sum + count * count, 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = candidate;
      }
    }
    return best;
  }
}

const asNumber = (marks: readonly Mark[]): number => marks.reduce<number>((sum, mark) => sum * 3 + mark, 0);

/** The same rules as `marksFor`, packed into one number and without making any objects. */
export function pattern(guess: string, answer: string): number {
  let used = 0, exact = 0;
  for (let index = 0; index < 5; index++) {
    if (guess.charCodeAt(index) === answer.charCodeAt(index)) exact |= 1 << index;
  }
  used = exact;
  let result = 0;
  for (let index = 0; index < 5; index++) {
    let mark = 0;
    if (exact & (1 << index)) {
      mark = 2;
    } else {
      for (let other = 0; other < 5; other++) {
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
