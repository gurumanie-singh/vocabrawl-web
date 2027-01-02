// What the players in an online room tell each other. It's the same JSON that iPhones send each other.
//
// Whoever runs the room sends the whole picture, and everyone else sends their own part. Sending
// everything each time is what makes play dependable: a lost or late message can't leave anyone
// stuck, because the next one puts it right.
//
// What arrives was written by somebody else's browser, so every piece is checked before it's used.

import { GAMES, type Game, MAX_MARKS, MAX_PLAYERS, type Progress, USUAL_LENGTH, WORD_LENGTHS, type WordLength } from '../games/game.ts';
import type { Standing } from '../games/ranking.ts';
import type { TurnMove } from '../games/turns.ts';
import { cleanName, MARKS, type Presence } from '../match/players.ts';
import { FINGERPRINT } from '../words/bank.ts';

const VERSION = 2;
/** Different words would be dealt as different puzzles, so everyone in a room needs the same ones. */
export const CONTENT = `${VERSION}.${FINGERPRINT}`;

/** Decides who runs the room when that has to be settled: whoever opened it, or else the lowest roll. */
export interface Rank {
  created: boolean;
  roll: number;
  id: string;
}

export const byRank = (a: Rank, b: Rank): number => Number(b.created) - Number(a.created) || a.roll - b.roll || (a.id < b.id ? -1 : 1);

export interface Setup {
  games: Game[];
  /** A brawl, which is mixed again for every rematch. */
  isMix: boolean;
  /** How long the hidden word is in Crack and Duel. */
  letters: WordLength;
}

/** How a player looks to everyone else. */
export interface Card {
  id: string;
  name: string;
  avatar: number;
}

/** A turn someone would like to take. Whoever runs the room decides whether it counts. */
export interface MoveRequest {
  roundID: string;
  /** How many moves had been played when this was sent. A late request no longer matches, so nobody can move twice. */
  index: number;
  word: string;
}

/** What everyone says who isn't running the room. */
export interface Update {
  card: Card;
  rank: Rank;
  wants: Setup;
  /** Which words and rules the sender has. */
  content: string;
  isReady: boolean;
  roundID?: string | undefined;
  progress?: Progress | undefined;
  move?: MoveRequest | undefined;
  /** The last round whose results this player is done with. */
  readyFor?: string | undefined;
}

export interface SeatState {
  card: Card;
  rank: Rank;
  /** For bots only. */
  botSkill?: number | undefined;
  presence: Presence;
  isReady: boolean;
  points: number;
  wins: number;
}

export interface RoundState {
  id: string;
  index: number;
  game: Game;
  seed: number;
  letters: WordLength;
  players: string[];
  /** Seconds since the start. Below zero during the countdown. */
  elapsed: number;
  progress: Record<string, Progress>;
  moves: Required<TurnMove>[];
  left: string[];
  standings: Standing[];
}

/** Why someone can't come in. */
export type Refusal = 'roomFull' | 'differentVersion';

/** The whole room, as seen by whoever runs it. */
export interface Snapshot {
  /** Goes up when somebody else takes over. */
  term: number;
  revision: number;
  host: Rank;
  seats: SeatState[];
  setup: Setup;
  /** When the room was opened, in milliseconds since 1970. Only rooms that are reached by a link keep this. */
  openedAt?: number | undefined;
  phase: 'gathering' | 'playing' | 'scores';
  round?: RoundState | undefined;
  refused: Record<string, Refusal>;
}

export type Message = { update: Update; snapshot?: never } | { snapshot: Snapshot; update?: never };

export function encode(from: string, { update, snapshot }: Message): string {
  return JSON.stringify({ version: VERSION, from, body: update ? { update: { _0: update } } : { snapshot: { _0: snapshot } } });
}

/** Reads a message, or says why it can't be used: it's nonsense, or it comes from another version of the game. */
export function decode(text: string, from: string): Message | 'nonsense' | 'otherVersion' {
  try {
    const envelope = object(JSON.parse(text));
    if (envelope.from !== from) return 'nonsense';
    if (envelope.version !== VERSION) return 'otherVersion';
    const { update, snapshot } = object(envelope.body);
    return update ? { update: readUpdate(object(update)._0, from) } : { snapshot: readSnapshot(object(snapshot)._0, from) };
  } catch {
    return 'nonsense';
  }
}

// Reading. Each of these returns what it was given if that makes sense, and throws if it doesn't.

type Reader<T> = (value: unknown) => T;

function check(isGood: boolean): asserts isGood {
  if (!isGood) throw new Error('Not something this game would say');
}

const object = (value: unknown): Record<string, unknown> => {
  check(typeof value === 'object' && value !== null && !Array.isArray(value));
  return value as Record<string, unknown>;
};
const text = (longest: number): Reader<string> => (value) => {
  check(typeof value === 'string' && value.length <= longest);
  return value;
};
const number = (least: number, most: number): Reader<number> => (value) => {
  check(typeof value === 'number' && value >= least && value <= most);
  return value;
};
const whole = (most: number): Reader<number> => (value) => {
  check(Number.isInteger(value));
  return number(0, most)(value);
};
const flag: Reader<boolean> = (value) => {
  check(typeof value === 'boolean');
  return value;
};
const oneOf = <T extends string>(options: readonly T[]): Reader<T> => (value) => {
  check(options.includes(value as T));
  return value as T;
};
const list = <T>(item: Reader<T>, most: number): Reader<T[]> => (value) => {
  check(Array.isArray(value) && value.length <= most);
  return (value as unknown[]).map(item);
};
const byPlayer = <T>(item: Reader<T>): Reader<Record<string, T>> => (value) => {
  const entries = Object.entries(object(value));
  check(entries.length <= 100);
  return Object.fromEntries(entries.map(([id, entry]) => [id, item(entry)]));
};
const maybe = <T>(item: Reader<T>): Reader<T | undefined> => (value) => (value === undefined || value === null ? undefined : item(value));
/** An object with these parts. Anything else in it is left behind. */
const shape = <T extends object>(parts: { [Key in keyof Required<T>]: Reader<T[Key]> }): Reader<T> => (value) => {
  const from = object(value);
  return Object.fromEntries(Object.entries<Reader<unknown>>(parts).map(([key, read]) => [key, read(from[key])])) as T;
};

const id: Reader<string> = (value) => {
  check(value !== '');
  return text(64)(value);
};
const word = text(20);
const letters: Reader<WordLength> = (value = USUAL_LENGTH) => {
  check(WORD_LENGTHS.includes(value as WordLength));
  return value as WordLength;
};

const card = shape<Card>({ id, name: (value) => cleanName(text(200)(value), 'Player'), avatar: whole(MARKS.length - 1) });
const rank = shape<Rank>({ created: flag, roll: whole(2 ** 32 - 1), id });
const setup = shape<Setup>({
  games: (value) => {
    const games = list(oneOf(GAMES), GAMES.length)(value);
    check(games.length > 0);
    return games;
  },
  isMix: flag,
  letters,
});
const progress = shape<Progress>({
  score: whole(1_000_000), steps: whole(10_000), isSolved: flag, isFinished: flag, time: number(0, 100_000),
  marks: (value) => {
    const marks = text(MAX_MARKS)(value);
    check(/^[012]*$/.test(marks));
    return marks;
  },
});
const move = shape<Required<TurnMove>>({ kind: oneOf(['word', 'timeout', 'left', 'stop']), player: id, word, time: number(-100, 100_000) });
const standing = shape<Standing>({ id, place: whole(MAX_PLAYERS), progress, points: whole(MAX_PLAYERS), left: flag });

const update = shape<Update>({
  card, rank, wants: setup, content: text(40), isReady: flag, roundID: maybe(id), progress: maybe(progress),
  move: maybe(shape<MoveRequest>({ roundID: id, index: whole(500), word })), readyFor: maybe(id),
});
const seat = shape<SeatState>({
  card, rank, botSkill: maybe(number(0, 1)), presence: oneOf(['here', 'away', 'gone']), isReady: flag, points: whole(1000), wins: whole(1000),
});
const round = shape<RoundState>({
  id, index: whole(GAMES.length - 1), game: oneOf(GAMES), seed: whole(2 ** 32 - 1), letters, players: list(id, MAX_PLAYERS), elapsed: number(-60, 100_000),
  progress: byPlayer(progress), moves: list(move, 500), left: list(id, MAX_PLAYERS), standings: list(standing, MAX_PLAYERS),
});
const snapshot = shape<Snapshot>({
  term: whole(1e6), revision: whole(1e9), host: rank, seats: list(seat, MAX_PLAYERS), setup, openedAt: maybe(number(0, 1e14)), phase: oneOf(['gathering', 'playing', 'scores']),
  round: maybe(round), refused: byPlayer(oneOf(['roomFull', 'differentVersion'])),
});

function readUpdate(value: unknown, from: string): Update {
  const result = update(value);
  // Everyone speaks for themselves only.
  check(result.card.id === from && result.rank.id === from);
  return result;
}

/** Also makes sure that nobody is mentioned who isn't there, so the rest of the code doesn't have to. */
function readSnapshot(value: unknown, from: string): Snapshot {
  const result = snapshot(value);
  const { host, seats, phase, round } = result;
  check(host.id === from);
  const seated = new Set(seats.map((seat) => seat.card.id));
  check(seated.size === seats.length);
  check(phase === 'gathering' || round !== undefined);
  if (!round) return result;
  const players = new Set(round.players);
  check(players.size > 0 && players.size === round.players.length && round.players.every((player) => seated.has(player)));
  check(round.moves.every((move) => players.has(move.player)));
  check([...round.left, ...Object.keys(round.progress)].every((player) => players.has(player)));
  const ranked = new Set(round.standings.map((standing) => standing.id));
  check(ranked.size === round.standings.length && [...ranked].every((player) => players.has(player)));
  check(phase !== 'scores' || ranked.size === players.size);
  return result;
}
