/** How good the bots are. */
export const BOT_LEVELS = ['adaptive', 'easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/**
 * 0 is hopeless, 1 is an expert. `rating` is what the game has learned about the player so far.
 * Adaptive bots follow it: a little harder after a win, a little easier after a loss.
 */
export function skillFor(level: BotLevel, rating: number): number {
  return { adaptive: clamp(rating), easy: 0.12, normal: 0.5, hard: 0.9 }[level];
}

export const STARTING_RATING = 0.32;
const STEP = 0.14;

/**
 * Moves the rating towards the strength of bots the player beats about half the time. Beating easy
 * bots barely counts, and beating hard ones counts a lot. `share` is the share of bots beaten, and
 * `skill` how strong they were.
 */
export function updatedRating(rating: number, share: number, skill: number): number {
  const expected = 1 / (1 + Math.exp((skill - rating) * 6));
  return Math.min(Math.max(rating + STEP * (clamp(share) - expected), 0.02), 0.98);
}

export const clamp = (value: number): number => Math.min(Math.max(value, 0), 1);

/** A straight line from one value to another as `skill` goes from 0 to 1. */
export const blend = (skill: number, from: number, to: number): number => from + (to - from) * clamp(skill);
