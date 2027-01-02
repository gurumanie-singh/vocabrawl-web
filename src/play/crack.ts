import { CrackGame } from '../games/crack.ts';
import { letterMarks, type Mark, type Progress } from '../games/game.ts';
import { lettersNeeded } from '../text.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

/** Typing and guessing in Crack. */
export class CrackPlay extends RacePlay {
  /** How long a row takes to turn over. */
  static readonly REVEAL = 0.75;

  readonly game: CrackGame;
  typed = '';
  /** Rows whose tiles have finished turning over. Keyboard colours wait for them. */
  private revealed = 0;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = CrackGame.deal(round.seed, room.bank, round.letters);
  }

  get letterMarks(): Map<string, Mark> {
    return letterMarks(this.game.guesses.slice(0, this.revealed));
  }

  type(letter: string): void {
    if (this.canPlay && this.typed.length < this.game.letters && this.allows(this.typed + letter)) this.typed += letter;
  }

  /** True when a word that starts like this exists. */
  isLikely(letter: string): boolean {
    const { typed, game: { letters } } = this;
    return typed.length === letters || this.room.bank.book.begins(typed + letter, letters);
  }

  /** True when there's a whole word to play. */
  get isReady(): boolean {
    return this.canPlay && this.typed.length === this.game.letters;
  }

  delete(): void {
    if (this.canPlay && this.allows('<')) this.typed = this.typed.slice(0, -1);
  }

  enter(): void {
    if (!this.canPlay || !this.allows(`${this.typed}>`)) return;
    const problem = this.game.rejection(this.typed, this.room.bank.book);
    if (problem === 'tooShort') return this.refuse(lettersNeeded(this.game.letters));
    if (problem === 'alreadyTried') return this.refuse('Already tried');
    if (problem === 'notAWord') return this.refuse('Not in the word list');
    if (problem) return;
    this.game.play(this.typed);
    this.typed = '';
    if (this.game.isOver) this.isFinished = true;
    this.report(this.game.progress(this.room.elapsed));
    this.later(CrackPlay.REVEAL, () => (this.revealed = this.game.guesses.length));
  }

  protected result(): Progress {
    return this.game.progress(this.limit);
  }
}
