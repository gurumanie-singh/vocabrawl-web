import type { Progress } from './game.ts';
import type { WordBook } from '../words/book.ts';

/** One entry in a turn-based game's history. */
export interface TurnMove {
  /**
   * `word`: the player whose turn it was played one. `timeout`: they ran out of time. `left`: they
   * left the match, on or off their turn. `stop`: nobody at the table is still playing, so the game
   * ends here.
   */
  kind: 'word' | 'timeout' | 'left' | 'stop';
  player: string;
  word?: string;
  /** Seconds since the start. */
  time: number;
}

/** Why a word can't be played right now. */
export type TurnRejection = 'notYourTurn' | 'tooShort' | 'notAWord' | 'alreadyUsed' | 'missingLetters';

/** A game on one shared board, played a turn at a time. */
export interface TurnGame {
  /** Whose turn it is, or `null` once the game is over. */
  readonly currentPlayer: string | null;
  /** When the turn begins. Later than now while the last result is being shown. */
  readonly turnStartsAt: number;
  readonly turnLength: number;
  readonly isOver: boolean;

  rejection(word: string, player: string, book: WordBook): TurnRejection | null;
  /** Moves that don't fit are ignored. */
  apply(move: TurnMove): void;
  progress(player: string): Progress;
}
