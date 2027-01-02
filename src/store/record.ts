import { BOT_LEVELS, type BotLevel, STARTING_RATING, updatedRating } from '../bots/skill.ts';
import { type Game, GAMES, MAX_PLAYERS, USUAL_LENGTH, WORD_LENGTHS, type WordLength } from '../games/game.ts';
import type { Standing } from '../games/ranking.ts';
import { cleanName, MARKS, type Seat } from '../match/players.ts';
import type { Style } from '../match/room.ts';
import { load, save } from './storage.ts';

export interface Totals {
  played: number;
  won: number;
  best: number;
}

/** What the site remembers about the player. Kept in this browser only. */
export interface PlayerRecord {
  /** What friends see online. Empty until it's been typed in somewhere. */
  name: string;
  /** Index into `MARKS`. */
  mark: number;
  /** How strong the matched bots should be, game by game. */
  ratings: Partial<Record<Game, number>>;
  totals: Partial<Record<Game, Totals>>;
  streak: number;
  bestStreak: number;
  /** The choices made last time, offered again next time. */
  way: Style;
  level: BotLevel;
  bots: number;
  names: string[];
  /** How long the hidden word is in Crack and Duel. */
  letters: WordLength;
}

const KEY = 'vocabrawl.record.v1';

const fresh = (): PlayerRecord => ({
  name: '',
  // A mark of their own from the start. They can change it.
  mark: Math.floor(Math.random() * MARKS.length),
  ratings: {}, totals: {}, streak: 0, bestStreak: 0,
  way: 'solo', level: 'adaptive', bots: 2, names: ['', ''], letters: USUAL_LENGTH,
});

const whole = (value: unknown, most: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= most;

/** Keeps whatever still makes sense, so an old or damaged record is never thrown away whole. */
export function repaired(saved: unknown): PlayerRecord {
  const record = fresh();
  if (typeof saved !== 'object' || saved === null) return record;
  const old = saved as Record<string, unknown>;
  if (typeof old.name === 'string') record.name = cleanName(old.name, '');
  if (whole(old.mark, MARKS.length - 1)) record.mark = old.mark;
  if (whole(old.streak, 1e9)) record.streak = old.streak;
  if (whole(old.bestStreak, 1e9)) record.bestStreak = old.bestStreak;
  if (old.way === 'solo' || old.way === 'pass' || old.way === 'online') record.way = old.way;
  if (BOT_LEVELS.includes(old.level as BotLevel)) record.level = old.level as BotLevel;
  if (whole(old.bots, MAX_PLAYERS - 1)) record.bots = old.bots;
  if (WORD_LENGTHS.includes(old.letters as WordLength)) record.letters = old.letters as WordLength;
  if (Array.isArray(old.names)) {
    const names = old.names.filter((name) => typeof name === 'string').slice(0, MAX_PLAYERS);
    if (names.length >= 2) record.names = names;
  }
  for (const game of GAMES) {
    const rating = (old.ratings as Partial<Record<Game, unknown>> | undefined)?.[game];
    if (typeof rating === 'number' && rating >= 0 && rating <= 1) record.ratings[game] = rating;
    const totals = (old.totals as Partial<Record<Game, Partial<Totals>>> | undefined)?.[game];
    if (totals && whole(totals.played, 1e9) && whole(totals.won, 1e9) && whole(totals.best, 1e9)) {
      record.totals[game] = { played: totals.played, won: totals.won, best: totals.best };
    }
  }
  return record;
}

/** Adds one finished round, if this player was in it. */
export function withRound(record: PlayerRecord, game: Game, standings: readonly Standing[], me: string, seats: readonly Seat[]): PlayerRecord {
  const mine = standings.find((standing) => standing.id === me);
  if (!mine) return record;
  const others = standings.filter((standing) => standing !== mine);
  const before = record.totals[game] ?? { played: 0, won: 0, best: 0 };
  const isWin = others.length > 0 && mine.place === 1;
  const next: PlayerRecord = {
    ...record,
    totals: {
      ...record.totals,
      [game]: { played: before.played + 1, won: before.won + (isWin ? 1 : 0), best: Math.max(before.best, mine.progress.score) },
    },
  };
  const share = others.reduce((sum, other) => sum + (other.place > mine.place ? 1 : other.place === mine.place ? 0.5 : 0), 0) / Math.max(others.length, 1);
  const skills = seats.flatMap((seat) => (seat.skill === null ? [] : [seat.skill]));
  const skill = skills.length === 0 ? null : skills.reduce((sum, each) => sum + each, 0) / skills.length;
  const rating = ratingFor(record, game);
  const now = updatedRating(rating, { game, score: mine.progress.score, played: before.played, share, skill });
  if (now !== rating) next.ratings = { ...record.ratings, [game]: now };
  if (others.length === 0) return next;
  next.streak = isWin ? record.streak + 1 : 0;
  next.bestStreak = Math.max(record.bestStreak, next.streak);
  return next;
}

/** How good the player is at a game. Before they've played it, the other ones are the best guess. */
export function ratingFor({ ratings }: PlayerRecord, game: Game): number {
  const known = Object.values(ratings);
  return ratings[game] ?? (known.length === 0 ? STARTING_RATING : known.reduce((sum, rating) => sum + rating, 0) / known.length);
}

export const played = (record: PlayerRecord): number => sum(record, 'played');
export const won = (record: PlayerRecord): number => sum(record, 'won');
const sum = (record: PlayerRecord, key: keyof Totals): number => Object.values(record.totals).reduce((total, game) => total + game[key], 0);

let current: PlayerRecord | undefined;

export function record(): PlayerRecord {
  if (!current) {
    current = repaired(load(KEY));
    save(KEY, current);
  }
  return current;
}

export function update(change: Partial<PlayerRecord>): void {
  current = { ...record(), ...change };
  save(KEY, current);
}

/** Reads it again next time, because the site is open in another tab as well and something was saved there. */
export function forget(key: string | null): void {
  if (key === KEY || key === null) current = undefined;
}

export const resetResults = (): void => update({ totals: {}, streak: 0, bestStreak: 0, ratings: {} });
