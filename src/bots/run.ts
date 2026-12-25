// Bots play a whole race in one go, before it starts, and the result is read back as a timeline. So
// nothing is left running that could stall or go on after a game has closed. They play the same
// puzzles as everyone else, through the same rules.

import { BlitzGame } from '../games/blitz.ts';
import { CrackGame } from '../games/crack.ts';
import type { DuelGame } from '../games/duel.ts';
import type { FuseGame } from '../games/fuse.ts';
import { type Game, type Progress, progress, TIME_LIMIT } from '../games/game.ts';
import { GridGame } from '../games/grid.ts';
import { LadderGame } from '../games/ladder.ts';
import { SeededRandom } from '../games/random.ts';
import { ScrambleGame } from '../games/scramble.ts';
import type { WordBank } from '../words/bank.ts';
import { BotGuesser } from './guesser.ts';
import { blend } from './skill.ts';

/** What a bot's scoreboard shows from `time` onwards. */
export interface Beat {
  time: number;
  progress: Progress;
}

type Race = (seed: number, skill: number, limit: number, bank: WordBank, random: SeededRandom) => Beat[];

export function botBeats(game: Game, seed: number, bot: string, skill: number, bank: WordBank): Beat[] {
  const race = RACES[game];
  return race ? race(seed, skill, TIME_LIMIT[game], bank, new SeededRandom(seed, `bot.${bot}`)) : [];
}

/** The bot's scoreboard at a given time. */
export function beatAt(beats: readonly Beat[], time: number): Progress {
  return beats.findLast((beat) => beat.time <= time)?.progress ?? progress();
}

const crack: Race = (seed, skill, limit, bank, random) => {
  const game = CrackGame.deal(seed, bank);
  const guesser = new BotGuesser(bank.answers, skill);
  const beats: Beat[] = [];
  let time = 0;
  while (!game.isOver) {
    const median = game.guesses.length === 0 ? blend(skill, 8, 4.5) : blend(skill, 23, 10);
    time += Math.max(2.5, random.humanDelay(median));
    if (time >= limit) break;
    game.play(guesser.nextGuess(game.guesses, random));
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const scramble: Race = (seed, skill, limit, bank, random) => {
  const game = ScrambleGame.deal(seed, bank);
  const medians: Record<number, number> = { 4: 4, 5: 6.8, 6: 11, 7: 16.5 };
  const patience = blend(skill, 15, 24);
  const beats: Beat[] = [];
  let time = 0;
  while (game.current && time < limit) {
    const { answer, letters } = game.current;
    const thinking = random.humanDelay((medians[letters.length] ?? 18) * blend(skill, 1.75, 0.6), 0.5);
    if (thinking > patience) {
      time += patience;
      game.skip();
      continue;
    }
    // Finding the word, then tapping the letters.
    time += thinking + 0.2 * letters.length;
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
      : word.length === 4 ? blend(skill, 0.45, 1)
      : word.length === 5 ? blend(skill, 0.1, 0.55)
      : blend(skill, 0.015, 0.28);
  while (remaining.length > 0) {
    time += Math.max(1.2, random.humanDelay(blend(skill, 8.2, 2.9), 0.45));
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
  const medians: Record<number, number> = { 2: 8, 3: 14, 4: 24, 5: 36 };
  const patience = blend(skill, 34, 55);
  const beats: Beat[] = [];
  let time = 0;
  let score = 0;
  for (const { par } of LadderGame.deal(seed, bank).puzzles) {
    const thinking = random.humanDelay((medians[par] ?? 40) * blend(skill, 1.75, 0.6));
    if (thinking > patience) {
      time += patience;
    } else {
      time += Math.max(2, thinking);
      if (time >= limit) break;
      const steps = par + (random.chance(blend(skill, 0.45, 0.95)) ? 0 : 1 + random.int(2));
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
    time += Math.max(1.4, random.humanDelay(blend(skill, 5.4, 2.5), 0.35));
    if (time >= limit) break;
    const accuracy = [blend(skill, 0.72, 0.99), blend(skill, 0.46, 0.94), blend(skill, 0.32, 0.86)][BlitzGame.level(game.index) - 1]!;
    const isRight = random.chance(accuracy);
    game.answer(isRight ? correct : (correct + 1) % options.length);
    // A wrong answer costs everyone the same short pause.
    if (!isRight) time += BlitzGame.WRONG_PAUSE;
    beats.push({ time, progress: game.progress(time) });
  }
  return beats;
};

const RACES: Partial<Record<Game, Race>> = { crack, scramble, grid, ladder, blitz };

/**
 * What a bot does with its turn: play `word` after `delay` seconds, or let the clock run out when
 * `word` is `null`.
 */
export interface BotDecision {
  delay: number;
  word: string | null;
}

export function decideDuel(game: DuelGame, seed: number, bot: string, moveIndex: number, skill: number, bank: WordBank): BotDecision {
  const random = new SeededRandom(seed, `bot.${bot}.${moveIndex}`);
  const word = new BotGuesser(bank.answers, skill).nextGuess(game.round.guesses, random);
  const delay = random.humanDelay(blend(skill, 10, 5.5), 0.35);
  return { delay: Math.min(Math.max(delay, 2.5), game.turnLength - 6), word };
}

export function decideFuse(game: FuseGame, seed: number, bot: string, moveIndex: number, skill: number): BotDecision {
  const random = new SeededRandom(seed, `bot.${bot}.${moveIndex}`);
  const { chunk } = game;
  if (!chunk) return { delay: 0, word: null };
  const [success, effort] = [
    [blend(skill, 0.84, 0.99), 1],
    [blend(skill, 0.58, 0.96), 1.25],
    [blend(skill, 0.36, 0.89), 1.5],
  ][chunk.tier - 1] as [number, number];
  const delay = Math.max(1.3, random.humanDelay(blend(skill, 5.6, 2.3) * effort, 0.35));
  const usable = chunk.examples.filter((word) =>
    word.length > chunk.letters.length && word.includes(chunk.letters) && !game.usedWords.has(word));
  const word = random.chance(success) && delay < game.turnLength - 0.3 ? random.pick(usable) : undefined;
  return word === undefined ? { delay: game.turnLength, word: null } : { delay, word };
}
