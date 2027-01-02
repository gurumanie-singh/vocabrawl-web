import { type Game, isTurnBased } from '../games/game.ts';

/** How good the bots are. */
export const BOT_LEVELS = ['adaptive', 'easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/**
 * 0 is somebody new to the game, 0.5 plays like most people, and 1 is an expert. The same number means
 * the same in every game. `rating` is what the game has learned about the player so far. Matched bots
 * stay just below that, because there are often two or three of them.
 */
export function skillFor(level: BotLevel, rating: number): number {
  return { adaptive: clamp(rating - 0.07), easy: 0.2, normal: 0.5, hard: 0.78 }[level];
}

export const STARTING_RATING = 0.35;

/** What bots score on average with a skill of 0, 0.25, 0.5, 0.75 and 1. `tests/bots.test.ts` checks it. */
export const TYPICAL: Partial<Record<Game, readonly number[]>> = {
  crack: [480, 640, 755, 845, 895],
  scramble: [580, 890, 1210, 1600, 2090],
  grid: [745, 1120, 1645, 2350, 3315],
  ladder: [845, 1300, 1775, 2365, 3120],
  blitz: [865, 1140, 1540, 2175, 3320],
  flock: [360, 550, 700, 775, 825],
};

/** How strong a bot usually scores this much, or `null` when points don't say. */
export function skillShown(game: Game, score: number): number | null {
  const typical = TYPICAL[game];
  if (!typical) return null;
  const above = typical.findIndex((usual) => usual > score);
  if (above <= 0) return above === 0 ? 0 : 1;
  const from = typical[above - 1]!;
  return (above - 1 + (score - from) / (typical[above]! - from)) / (typical.length - 1);
}

/**
 * What one more round says about the player. In a race their own score does, whoever they played against.
 * In the other games it's the share of bots they beat, and how strong those were. The first few rounds
 * count for more, so nobody has to lose ten times before the bots get easier.
 */
export function updatedRating(rating: number, { game, score, played, share, skill }: {
  game: Game; score: number; played: number; share: number; skill: number | null;
}): number {
  const isNew = played < 3;
  const shown = skillShown(game, score);
  let step = 0;
  if (shown !== null) {
    const most = isNew ? 0.22 : 0.1;
    step = Math.min(Math.max((shown - rating) * (isNew ? 0.6 : 0.3), -most), most);
  } else if (skill !== null && isTurnBased(game)) {
    step = (isNew ? 0.24 : 0.12) * (clamp(share) - 1 / (1 + Math.exp((skill - rating) * 5)));
  }
  return Math.min(Math.max(rating + step, 0.02), 0.98);
}

export const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);

/** A straight line from one value to another as `skill` goes from 0 to 1. */
export const blend = (skill: number, from: number, to: number): number => from + (to - from) * clamp(skill);

/** How long a bot takes over something, compared with most people. */
export const pace = (skill: number): number => 1.75 * (0.57 / 1.75) ** clamp(skill);
