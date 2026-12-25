/** Everyone plays as a punctuation mark, and bots are named after theirs. Marks four apart share a colour. */
export const MARKS = ['&', '?', '!', '*', '~', '#', '%', '¶'] as const;
export const MARK_COLORS = 4;
export const BOT_NAMES = ['Amp', 'Query', 'Bang', 'Star', 'Tilde', 'Hash', 'Percy', 'Pilcrow'] as const;

export const LONGEST_NAME = 18;

export interface Seat {
  readonly id: string;
  readonly name: string;
  /** Index into `MARKS`. */
  readonly mark: number;
  /** How well it plays, for bots only. */
  skill: number | null;
  /** Match points across the rounds so far. */
  points: number;
  wins: number;
}

export const seat = (id: string, name: string, mark: number, skill: number | null = null): Seat => ({
  id, name, mark, skill, points: 0, wins: 0,
});

/** One line, not too long, and never empty. */
export const cleanName = (typed: string, otherwise: string): string =>
  [...typed.replace(/\s+/g, ' ').trim()].slice(0, LONGEST_NAME).join('').trim() || otherwise;

/** A small spread, so two bots at the same level don't play alike. */
export const botSkill = (skill: number, index: number): number => Math.min(Math.max(skill + [0, -0.06, 0.06][index % 3]!, 0), 1);

/** You and some bots, each with a mark of its own in a colour nobody else has. */
export function withBots(mark: number, count: number, skill: number, roll: () => number = Math.random): Seat[] {
  const colors = Array.from({ length: MARK_COLORS }, (_, color) => color).filter((color) => color !== mark % MARK_COLORS);
  const seats = [seat('you', 'You', mark)];
  for (let index = 0; index < count && colors.length > 0; index++) {
    const [color] = colors.splice(Math.floor(roll() * colors.length), 1);
    const own = roll() < 0.5 ? color! : color! + MARK_COLORS;
    seats.push(seat(`bot-${own}`, BOT_NAMES[own]!, own, botSkill(skill, index)));
  }
  return seats;
}

/** People sharing this screen. */
export const people = (names: readonly string[]): Seat[] =>
  names.map((name, index) => seat(`player-${index + 1}`, cleanName(name, `Player ${index + 1}`), index));
