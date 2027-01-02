import { expect, test } from 'vitest';
import { STARTING_RATING } from '../src/bots/skill.ts';
import { progress } from '../src/games/game.ts';
import { standings } from '../src/games/ranking.ts';
import { people, withBots } from '../src/match/players.ts';
import { played, ratingFor, repaired, withRound, won } from '../src/store/record.ts';

const seats = withBots(0, 2, 0.3, () => 0);
const round = (...scores: number[]) => standings(seats.map(({ id }) => id), new Map(seats.map(({ id }, index) => [id, progress({ score: scores[index]! })])));

test('wins, streaks and bests add up', () => {
  let record = repaired(null);
  record = withRound(record, 'crack', round(900, 500, 100), 'you', seats);
  record = withRound(record, 'crack', round(700, 500, 100), 'you', seats);
  expect(record.totals.crack).toEqual({ played: 2, won: 2, best: 900 });
  expect(record).toMatchObject({ streak: 2, bestStreak: 2 });
  expect(ratingFor(record, 'crack')).toBeGreaterThan(STARTING_RATING);
  const { ratings } = record;
  record = withRound(record, 'grid', round(100, 500, 200), 'you', seats);
  expect(record).toMatchObject({ streak: 0, bestStreak: 2 });
  // Each game is a talent of its own, but the first time, the others are the best guess.
  expect(ratingFor(record, 'grid')).toBeLessThan(ratings.crack!);
  expect(record.ratings.crack).toBe(ratings.crack);
  expect(ratingFor(record, 'blitz')).toBeCloseTo((record.ratings.crack! + record.ratings.grid!) / 2);
  expect([played(record), won(record)]).toEqual([3, 2]);
});

test('playing alone counts as played, and never as won', () => {
  const alone = withBots(0, 0, 0);
  const before = { ...repaired(null), streak: 4, bestStreak: 6 };
  const after = withRound(before, 'blitz', standings(['you'], new Map([['you', progress({ score: 1200 })]])), 'you', alone);
  expect(after.totals.blitz).toEqual({ played: 1, won: 0, best: 1200 });
  expect(after).toMatchObject({ streak: 4, bestStreak: 6 });
  // Even so, it shows how good they are.
  expect(ratingFor(after, 'blitz')).toBeLessThan(STARTING_RATING);
  expect(ratingFor(withRound(before, 'blitz', standings(['you'], new Map([['you', progress({ score: 3000 })]])), 'you', alone), 'blitz')).toBeGreaterThan(STARTING_RATING);
});

test('games with friends count too, but taking turns with them says nothing about the bots', () => {
  const friends = people(['Ann', 'Ben']);
  const before = repaired(null);
  const after = withRound(before, 'duel', standings(['player-1', 'player-2'], new Map([['player-2', progress({ score: 30 })]])), 'player-2', friends);
  expect(after).toMatchObject({ totals: { duel: { played: 1, won: 1, best: 30 } }, streak: 1, ratings: {} });
  // Someone who only watched.
  expect(withRound(after, 'duel', standings(['player-1'], new Map()), 'player-2', friends)).toBe(after);
});

test('a damaged record keeps whatever still makes sense', () => {
  for (const nonsense of [null, 7, 'x', [], { totals: 'many', names: 3, rating: 'good', ratings: 7 }]) {
    const record = repaired(nonsense);
    expect(record).toMatchObject({ totals: {}, streak: 0, way: 'solo', level: 'adaptive', bots: 2, names: ['', ''], name: '' });
  }
  expect(repaired({ mark: 99, rating: 0.7, ratings: { crack: 0.6, grid: 'good', duel: 4 }, streak: -2, bestStreak: 8, bots: 3, way: 'pass', level: 'hard', names: ['Ann', 4, 'Cy'],
    totals: { crack: { played: 3, won: 1, best: 80 }, grid: { played: 'lots' }, chess: { played: 1, won: 1, best: 1 } } }))
    .toMatchObject({ ratings: { crack: 0.6 }, streak: 0, bestStreak: 8, bots: 3, way: 'pass', level: 'hard', names: ['Ann', 'Cy'], totals: { crack: { played: 3, won: 1, best: 80 } } });
  expect(repaired({ totals: { grid: { played: 'lots' } } }).totals).toEqual({});
  expect(repaired({ name: '  Guru\n of words, and much more ', way: 'online' })).toMatchObject({ name: 'Guru of words, and', way: 'online' });
  expect(repaired({ name: 7, way: 'chess' })).toMatchObject({ name: '', way: 'solo' });
});
