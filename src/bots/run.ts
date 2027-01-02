// Bots play a whole race in one go, before it starts, and the result is read back as a timeline. So
// nothing is left running that could stall or go on after a game has closed. They play the same
// puzzles as everyone else, through the same rules.

import { BlitzGame } from '../games/blitz.ts';
import { CrackGame } from '../games/crack.ts';
import { DuelGame } from '../games/duel.ts';
import type { FuseGame } from '../games/fuse.ts';
import { FlockGame } from '../games/flock.ts';
import { type Game, marksFor, type Progress, progress, TIME_LIMIT, USUAL_LENGTH, type WordLength } from '../games/game.ts';
import { GridGame } from '../games/grid.ts';
import { LadderGame } from '../games/ladder.ts';
import { SeededRandom } from '../games/random.ts';
import { ScrambleGame } from '../games/scramble.ts';
import type { WordBank } from '../words/bank.ts';
import { BotGuesser } from './guesser.ts';
import { blend, pace } from './skill.ts';

/** What a bot's scoreboard shows from `time` onwards. */
export interface Beat {
  time: number;
  progress: Progress;
}

type Race = (seed: number, skill: number, limit: number, bank: WordBank, random: SeededRandom, bot: string, letters: WordLength) => Beat[];

export function botBeats(game: Game, seed: number, bot: string, skill: number, bank: WordBank, letters: WordLength = USUAL_LENGTH): Beat[] {
  const race = RACES[game];
  return race ? race(seed, skill, TIME_LIMIT[game], bank, new SeededRandom(seed, `bot.${bot}`), bot, letters) : [];
}

/** The bot's scoreboard at a given time. */
export function beatAt(beats: readonly Beat[], time: number): Progress {
  return beats.findLast((beat) => beat.time <= time)?.progress ?? progress();
}

/**
 * Plays a bot's race back, faster or slower than it was worked out. That's how matched bots stay close:
 * they hurry when the player is ahead of them, and take their time when they lead.
 */
export class Racer {
  progress = progress();
  private next = 0;
  /** How far into the race the bot is, and the player. */
  private reached = 0;
  private elapsed = 0;

  constructor(private readonly game: Game, private readonly beats: readonly Beat[]) {}

  /** On to this many seconds after the start. `speed` is 1 for a race as it was worked out. */
  advance(elapsed: number, speed = 1): Progress {
    if (elapsed <= this.elapsed) return this.progress;
    const { reached: from, elapsed: since } = this;
    this.elapsed = elapsed;
    this.reached = speed === 1 && from === since ? elapsed : from + (elapsed - since) * speed;
    for (; this.next < this.beats.length && this.beats[this.next]!.time <= this.reached; this.next++) {
      const beat = this.beats[this.next]!;
      this.progress = this.reached === elapsed ? beat.progress : this.at(beat, since + (beat.time - from) / speed);
    }
    return this.progress;
  }

  /** The same, but at another moment, which counts in Crack. */
  private at({ progress: known }: Beat, time: number): Progress {
    return { ...known, time, score: this.game === 'crack' && known.isSolved ? CrackGame.points(known.steps, time) : known.score };
  }
}

/** How fast a matched bot goes, when it leads by a part of what it usually scores, or is behind by as much. */
export const speedFor = (lead: number): number => Math.min(Math.max(1 - 0.8 * lead, 0.75), 1.3);

const crack: Race = (seed, skill, limit, bank, random, bot, letters) => {
  const game = CrackGame.deal(seed, bank, letters);
  const guesser = new BotGuesser(bank.answers(letters), skill, new SeededRandom(seed, `bot.${bot}.words`));
  const beats: Beat[] = [];
  let time = 0;
  while (!game.isOver) {
    const median = game.guesses.length === 0 ? blend(skill, 14, 6) : blend(skill, 33, 14);
    time += Math.max(3, random.humanDelay(median, 0.35));
    if (time >= limit) break;
    game.play(guesser.nextGuess(game.guesses, random));
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const scramble: Race = (seed, skill, limit, bank, random) => {
  const game = ScrambleGame.deal(seed, bank);
  const medians: Record<number, number> = { 4: 5, 5: 9, 6: 15, 7: 22 };
  const patience = blend(skill, 19, 26);
  const beats: Beat[] = [];
  let time = 0;
  while (game.current && time < limit) {
    const { answer, letters } = game.current;
    const thinking = random.humanDelay((medians[letters.length] ?? 23) * pace(skill), 0.4);
    if (thinking > patience) {
      time += patience;
      game.skip();
      continue;
    }
    // Finding the word, then tapping the letters.
    time += thinking + 0.25 * letters.length;
    if (time >= limit) break;
    game.submit(answer, bank.book);
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const grid: Race = (seed, skill, limit, bank, random) => {
  const remaining = [...GridGame.deal(seed, bank).everydayWords];
  const beats: Beat[] = [];
  let time = blend(skill, 3.5, 1.5);
  let score = 0;
  // Short words jump out first, and long ones take a good eye.
  const weight = (word: string): number =>
    word.length === 3 ? 1
      : word.length === 4 ? blend(skill, 0.35, 0.85)
      : word.length === 5 ? blend(skill, 0.06, 0.34)
      : blend(skill, 0.01, 0.12);
  while (remaining.length > 0) {
    time += Math.max(1.5, random.humanDelay(7.1 * pace(skill), 0.35));
    if (time >= limit) break;
    let target = random.unit() * remaining.reduce((sum, word) => sum + weight(word), 0);
    let chosen = remaining.findIndex((word) => (target -= weight(word)) <= 0);
    if (chosen < 0) chosen = remaining.length - 1;
    score += GridGame.points(remaining.splice(chosen, 1)[0]!);
    beats.push({ time, progress: progress({ score, steps: beats.length + 1, isSolved: true, time }) });
  }
  return beats;
};

const ladder: Race = (seed, skill, limit, bank, random) => {
  const medians: Record<number, number> = { 2: 11, 3: 20, 4: 33, 5: 48 };
  const patience = blend(skill, 40, 60);
  const beats: Beat[] = [];
  let time = 0;
  let score = 0;
  for (const { par } of LadderGame.deal(seed, bank).puzzles) {
    const thinking = random.humanDelay((medians[par] ?? 52) * pace(skill), 0.35);
    if (thinking > patience) {
      time += patience;
    } else {
      time += Math.max(2, thinking);
      if (time >= limit) break;
      const steps = par + (random.chance(blend(skill, 0.5, 0.92)) ? 0 : 1 + random.int(2));
      score += LadderGame.points(par, steps);
      beats.push({ time, progress: progress({ score, steps: beats.length + 1, isSolved: true, time }) });
    }
    if (time >= limit) break;
  }
  return beats;
};

const blitz: Race = (seed, skill, limit, bank, random) => {
  const game = BlitzGame.deal(seed, bank);
  const beats: Beat[] = [];
  let time = 0;
  while (game.current) {
    const { correct, options } = game.current;
    time += Math.max(1.6, random.humanDelay(4.2 * blend(skill, 1.45, 0.66), 0.3));
    if (time >= limit) break;
    const accuracy = [blend(skill, 0.84, 0.99), blend(skill, 0.66, 0.96), blend(skill, 0.5, 0.88)][BlitzGame.level(game.index) - 1]!;
    const isRight = random.chance(accuracy);
    game.answer(isRight ? correct : (correct + 1) % options.length);
    // A wrong answer costs everyone the same short pause.
    if (!isRight) time += BlitzGame.WRONG_PAUSE;
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const flock: Race = (seed, skill, limit, bank, random) => {
  const game = FlockGame.deal(seed, bank);
  const beats: Beat[] = [];
  let time = blend(skill, 7, 3);
  while (!game.isOver) {
    const { left, groups, found } = game;
    // The easy ones are seen first, and it goes faster with fewer words in the way.
    const group = groups.find((other) => !found.includes(other))!;
    time += Math.max(4, random.humanDelay((left.length + 8 * groups.indexOf(group)) * 1.25 * pace(skill), 0.35));
    if (time >= limit) break;
    const isRight = random.chance(blend(skill, 0.62, 0.94) - 0.04 * groups.indexOf(group));
    // Mostly there, apart from one word that belongs to something else.
    const stray = random.pick(left.filter((word) => !group.words.includes(word)))!;
    const wrong = random.int(group.words.length);
    game.try(isRight ? group.words : group.words.map((word, index) => (index === wrong ? stray : word)), time);
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const RACES: Partial<Record<Game, Race>> = { crack, scramble, grid, ladder, blitz, flock };

/**
 * What a bot does with its turn: play `word` after `delay` seconds, or let the clock run out when
 * `word` is `null`.
 */
export interface BotDecision {
  delay: number;
  word: string | null;
}

/** The more players there are, the less time each bot takes. Otherwise somebody who plays against three of them mostly waits. */
const hurry = (players: number): number => (players <= 2 ? 1 : players === 3 ? 0.72 : 0.58);

export function decideDuel(game: DuelGame, seed: number, bot: string, moveIndex: number, skill: number, bank: WordBank): BotDecision {
  const random = new SeededRandom(seed, `bot.${bot}.${moveIndex}`);
  const { guesses } = game.round;
  const guesser = new BotGuesser(bank.answers(game.letters), skill, new SeededRandom(seed, `bot.${bot}.words`));
  const word = guesser.nextGuess(guesses, random, (guess, answer) => DuelGame.points(guess, marksFor(guess, answer), guesses));
  const delay = random.humanDelay(blend(skill, 11, 5.5) * hurry(game.active.size), 0.3);
  return { delay: Math.min(Math.max(delay, 2), game.turnLength - 6), word };
}

export function decideFuse(game: FuseGame, seed: number, bot: string, moveIndex: number, skill: number): BotDecision {
  const random = new SeededRandom(seed, `bot.${bot}.${moveIndex}`);
  const { chunk } = game;
  if (!chunk) return { delay: 0, word: null };
  const alive = game.order.filter((player) => game.livesOf(player) > 0).length;
  const [success, effort] = [
    [blend(skill, 0.89, 0.99), 1],
    [blend(skill, 0.74, 0.95), 1.2],
    [blend(skill, 0.56, 0.87), 1.4],
  ][chunk.tier - 1] as [number, number];
  const delay = Math.max(1.3, random.humanDelay(blend(skill, 5.4, 2.8) * effort * hurry(alive), 0.3));
  const usable = chunk.examples.filter((word) =>
    word.length > chunk.letters.length && word.includes(chunk.letters) && !game.usedWords.has(word));
  const word = random.chance(success) && delay < game.turnLength - 0.3 ? random.pick(usable) : undefined;
  return word === undefined ? { delay: game.turnLength, word: null } : { delay, word };
}
