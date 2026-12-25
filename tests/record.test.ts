import { expect, test } from 'vitest';
import { STARTING_RATING } from '../src/bots/skill.ts';
import { progress } from '../src/games/game.ts';
import { standings } from '../src/games/ranking.ts';
import { withBots } from '../src/match/players.ts';
import { played, repaired, withRound, won } from '../src/store/record.ts';

const seats = withBots(0, 2, 0.3, () => 0);
const round = (...scores: number[]) => standings(seats.map(({ id }) => id), new Map(seats.map(({ id }, index) => [id, progress({ score: scores[index]! })])));

test('wins, streaks and bests add up', () => {
  let record = repaired(null);
  record = withRound(record, 'crack', round(900, 500, 100), seats);
  record = withRound(record, 'crack', round(700, 500, 100), seats);
  expect(record.totals.crack).toEqual({ played: 2, won: 2, best: 900 });
  expect(record).toMatchObject({ streak: 2, bestStreak: 2 });
  expect(record.rating).toBeGreaterThan(STARTING_RATING);
  const { rating } = record;
  record = withRound(record, 'grid', round(100, 500, 200), seats);
  expect(record).toMatchObject({ streak: 0, bestStreak: 2 });
  expect(record.rating).toBeLessThan(rating);
  expect([played(record), won(record)]).toEqual([3, 2]);
});

test('playing alone counts as played, and never as won', () => {
  const alone = withBots(0, 0, 0);
  const before = { ...repaired(null), streak: 4, bestStreak: 6 };
  const after = withRound(before, 'blitz', standings(['you'], new Map([['you', progress({ score: 1200 })]])), alone);
  expect(after.totals.blitz).toEqual({ played: 1, won: 0, best: 1200 });
  expect(after).toMatchObject({ streak: 4, bestStreak: 6, rating: before.rating });
});

test('a damaged record keeps whatever still makes sense', () => {
  for (const nonsense of [null, 7, 'x', [], { totals: 'many', names: 3, rating: 'good' }]) {
    const record = repaired(nonsense);
    expect(record).toMatchObject({ totals: {}, streak: 0, way: 'solo', level: 'adaptive', bots: 2, names: ['', ''] });
  }
  expect(repaired({ mark: 99, rating: 0.7, streak: -2, bestStreak: 8, bots: 3, way: 'pass', level: 'hard', names: ['Ann', 4, 'Cy'],
    totals: { crack: { played: 3, won: 1, best: 80 }, grid: { played: 'lots' }, chess: { played: 1, won: 1, best: 1 } } }))
    .toMatchObject({ rating: 0.7, streak: 0, bestStreak: 8, bots: 3, way: 'pass', level: 'hard', names: ['Ann', 'Cy'], totals: { crack: { played: 3, won: 1, best: 80 } } });
  expect(repaired({ totals: { grid: { played: 'lots' } } }).totals).toEqual({});
});
