// Bots that play like people: no geniuses, no fools, and matched ones that keep up with the player.

import { describe, expect, test } from 'vitest';
import { beatAt, botBeats, Racer, speedFor } from '../src/bots/run.ts';
import { skillFor, skillShown, STARTING_RATING, TYPICAL, updatedRating } from '../src/bots/skill.ts';
import { CrackGame } from '../src/games/crack.ts';
import { type Game, GAMES, isTurnBased, TIME_LIMIT } from '../src/games/game.ts';
import { bank } from './bank.ts';

const RACES = GAMES.filter((game) => !isTurnBased(game));
const ends = (game: Game, skill: number, count: number, bot = 'Amp') =>
  Array.from({ length: count }, (_, seed) => beatAt(botBeats(game, seed + 1, bot, skill, bank), TIME_LIMIT[game]));
const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

test.each(RACES)('%s: what bots usually score', (game) => {
  TYPICAL[game]!.forEach((usual, index) => {
    const scores = ends(game, index / 4, 900).map(({ score }) => score);
    expect(Math.abs(average(scores) / usual - 1), `skill ${index / 4}`).toBeLessThan(0.05);
  });
});

test('Crack: everyone makes sense, and nobody is a machine', () => {
  const [easy, normal, hard] = (['easy', 'normal', 'hard'] as const).map((level) => ends('crack', skillFor(level, 0), 600));
  const solved = (results: typeof easy) => results!.filter(({ isSolved }) => isSolved);
  expect(solved(easy).length / 600).toBeGreaterThan(0.78);
  expect(solved(easy).length / 600).toBeLessThan(0.93);
  expect(solved(hard).length / 600).toBeGreaterThan(0.96);
  // Most people need about a minute and a half.
  expect(middle(solved(normal).map(({ time }) => time))).toBeGreaterThan(75);
  expect(middle(solved(hard).map(({ time }) => time))).toBeGreaterThan(55);
  for (const { steps } of solved(hard)) expect(steps).toBeGreaterThan(1);
});

test('the same strength is worth about the same number of words in every race', () => {
  const words = (game: Game) => (['easy', 'normal', 'hard'] as const).map((level) => middle(ends(game, skillFor(level, 0), 300).map(({ steps }) => steps)));
  expect(words('scramble')).toEqual([5, 7, 8]);
  expect(words('ladder')).toEqual([4, 5, 6]);
  for (const game of ['grid', 'blitz'] as const) {
    const [easy, normal, hard] = words(game) as [number, number, number];
    expect(easy).toBeGreaterThan(5);
    expect(normal).toBeGreaterThan(easy);
    expect(hard).toBeGreaterThan(normal);
    expect(hard).toBeLessThan(16);
  }
});

describe('a race played back', () => {
  test('as it was worked out', () => {
    for (const game of RACES) {
      const beats = botBeats(game, 7, 'Star', 0.5, bank);
      const racer = new Racer(game, beats);
      for (let time = 0.1; time < TIME_LIMIT[game]; time += 0.1) expect(racer.advance(time)).toEqual(beatAt(beats, time));
    }
  });

  test('slower and faster', () => {
    const beats = botBeats('crack', 11, 'Star', 0.9, bank);
    const last = beats.at(-1)!;
    expect(last.progress.isSolved).toBe(true);
    const slow = new Racer('crack', beats);
    slow.advance(last.time, 0.8);
    expect(slow.progress.steps).toBeLessThan(last.progress.steps);
    const late = slow.advance(last.time * 1.5, 1);
    expect(late.time).toBeGreaterThan(last.time);
    expect(late.time).toBeLessThan(last.time * 1.25);
    // What counts is when it was on the board.
    expect(late.score).toBe(CrackGame.points(late.steps, late.time));
    const fast = new Racer('crack', beats);
    expect(fast.advance(last.time, 1.3).time).toBeCloseTo(last.time / 1.3, 5);
  });

  test('matched bots hurry when they’re behind, within reason', () => {
    expect(speedFor(0)).toBe(1);
    expect(speedFor(0.1)).toBeCloseTo(0.92);
    expect(speedFor(-0.1)).toBeCloseTo(1.08);
    expect([speedFor(2), speedFor(-2)]).toEqual([0.75, 1.3]);
  });
});

describe('getting to know the player', () => {
  test('a score says how good somebody is', () => {
    expect(skillShown('grid', 0)).toBe(0);
    expect(skillShown('grid', TYPICAL.grid![2]!)).toBe(0.5);
    expect(skillShown('grid', 99_999)).toBe(1);
    expect(skillShown('duel', 20)).toBeNull();
  });

  test('a few rounds are enough', () => {
    for (const skill of [0.1, 0.5, 0.9]) {
      let rating = STARTING_RATING;
      for (let seed = 1; seed <= 6; seed++) {
        const { score } = beatAt(botBeats('scramble', seed, 'Player', skill, bank), 75);
        rating = updatedRating(rating, { game: 'scramble', score, played: seed - 1, share: 0, skill: null });
      }
      expect(Math.abs(rating - skill), `skill ${skill}`).toBeLessThan(0.17);
    }
  });

  test('without points, it’s who they beat', () => {
    const round = { game: 'fuse', score: 1100, played: 0 } as const;
    expect(updatedRating(0.5, { ...round, share: 1, skill: 0.8 })).toBeGreaterThan(updatedRating(0.5, { ...round, share: 1, skill: 0.2 }));
    expect(updatedRating(0.5, { ...round, share: 0, skill: 0.5 })).toBeLessThan(0.5);
    // Friends say nothing about bots.
    expect(updatedRating(0.5, { ...round, share: 1, skill: null })).toBe(0.5);
    expect(updatedRating(0.03, { ...round, share: 0, skill: 0 })).toBeGreaterThan(0);
  });
});
