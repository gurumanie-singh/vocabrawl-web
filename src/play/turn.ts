import { WORD_LENGTH } from '../games/game.ts';
import { Play } from './race.ts';

/** Typing a word on your turn, in Duel and Fuse. The board itself lives in the room. */
export class TurnPlay extends Play {
  typed = '';
  private seenMoves = 0;

  /**
   * True on this player's turn, including the pause before it starts, so a quick player can type
   * their word while the last answer is still up.
   */
  get canType(): boolean {
    return this.room.round === this.round && this.room.isMyTurn;
  }

  type(letter: string): void {
    const longest = this.round.game === 'duel' ? WORD_LENGTH : 15;
    if (this.canType && this.typed.length < longest && this.allows(this.typed + letter)) this.typed += letter;
  }

  delete(): void {
    if (this.allows('<')) this.typed = this.typed.slice(0, -1);
  }

  enter(): void {
    if (!this.canType || !this.allows(`${this.typed}>`)) return;
    switch (this.room.play(this.typed)) {
      case null:
        this.typed = '';
        this.seenMoves = this.round.moves.length;
        return;
      case 'notYourTurn':
        return;
      case 'tooShort':
        return this.refuse(this.round.game === 'duel' ? 'Five letters needed' : 'Longer than the letters shown');
      case 'notAWord':
        return this.refuse('Not in the word list');
      case 'alreadyUsed':
        return this.refuse('Already used');
      case 'missingLetters':
        return this.refuse(`Needs ${this.room.fuse?.letters}`);
    }
  }

  /** Clears a half-typed word once the turn has passed. */
  tick(): void {
    if (this.round.moves.length === this.seenMoves) return;
    this.seenMoves = this.round.moves.length;
    this.typed = '';
  }
}
