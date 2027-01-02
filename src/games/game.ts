// What all the games share.

/** Every minigame, in the order they're shown. */
export const GAMES = ['crack', 'duel', 'scramble', 'grid', 'ladder', 'fuse', 'blitz', 'flock'] as const;
export type Game = (typeof GAMES)[number];

export const MAX_PLAYERS = 4;

/** Everyone plays on one shared board, a turn at a time. In the other games, everyone races on a copy. */
export const isTurnBased = (game: Game): boolean => game === 'duel' || game === 'fuse';

/** How long a race lasts, in seconds. Turn-based games end by their own rules. */
export const TIME_LIMIT: Record<Game, number> = {
  crack: 180, scramble: 75, grid: 80, ladder: 120, blitz: 60, flock: 180, duel: Infinity, fuse: Infinity,
};

/** Fewest players who can start. Turn-based games need an opponent. */
export const minimumPlayers = (game: Game): number => (isTurnBased(game) ? 2 : 1);

/** How one player is doing in the current game. */
export interface Progress {
  score: number;
  /** Guesses made, words or groups found, ladders climbed or questions answered. */
  steps: number;
  isSolved: boolean;
  isFinished: boolean;
  /** Seconds from the start to the finish, or to the last score. */
  time: number;
  /** In Crack, the colours of the tiles, and never the letters. */
  marks: string;
}

export const progress = (known: Partial<Progress> = {}): Progress => ({
  score: 0, steps: 0, isSolved: false, isFinished: false, time: 0, marks: '', ...known,
});

/** One tile after a guess: not in the word, in the wrong place, or in the right place. */
export type Mark = 0 | 1 | 2;
export const ABSENT = 0, PRESENT = 1, EXACT = 2;

/** How long the hidden word can be in Crack and Duel. */
export const WORD_LENGTHS = [4, 5, 6] as const;
export type WordLength = (typeof WORD_LENGTHS)[number];
export const USUAL_LENGTH: WordLength = 5;
export const hasHiddenWord = (game: Game): boolean => game === 'crack' || game === 'duel';
export const MAX_GUESSES = 6;
/** The most marks there can be. */
export const MAX_MARKS = MAX_GUESSES * Math.max(...WORD_LENGTHS);

export interface Guess {
  word: string;
  marks: Mark[];
}

/**
 * Exact letters are settled first, then misplaced ones, so a repeated letter is never credited more
 * times than the hidden word contains it.
 */
export function marksFor(guess: string, answer: string): Mark[] {
  const pool = [...answer];
  const marks: Mark[] = [...guess].map((letter, index) => {
    if (letter !== pool[index]) return ABSENT;
    pool[index] = '';
    return EXACT;
  });
  [...guess].forEach((letter, index) => {
    if (marks[index] === EXACT) return;
    const found = pool.indexOf(letter);
    if (found < 0) return;
    pool[found] = '';
    marks[index] = PRESENT;
  });
  return marks;
}

export const isAllExact = (marks: readonly Mark[]): boolean => marks.length > 0 && marks.every((mark) => mark === EXACT);

/** The best verdict so far for each letter, for colouring the keyboard. */
export function letterMarks(guesses: readonly Guess[]): Map<string, Mark> {
  const best = new Map<string, Mark>();
  for (const { word, marks } of guesses) {
    [...word].forEach((letter, index) => {
      const mark = marks[index]!;
      if (mark >= (best.get(letter) ?? 0)) best.set(letter, mark);
    });
  }
  return best;
}
