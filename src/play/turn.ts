import { lettersNeeded } from '../text.ts';
import { Play } from './race.ts';

/** Typing a word on your turn, in Duel and Fuse. The board itself lives in the room. */
export class TurnPlay extends Play {
  typed = '';
  /** Enter was pressed a moment too early. The word is played as soon as the turn starts. */
  private isEager = false;
  private seenMoves = 0;

  /**
   * True on this player's turn, including the pause before it starts, so a quick player can type
   * their word while the last answer is still up. Not while a finished word is being shown, because
   * nobody could see what they're typing.
   */
  get canType(): boolean {
    const { room } = this;
    return room.round === this.round && room.isMyTurn && !room.duel?.revealing(room.elapsed);
  }

  private get longest(): number {
    return this.round.game === 'duel' ? this.round.letters : 15;
  }

  /** True when a word that starts like this exists. */
  isLikely(letter: string): boolean {
    return this.typed.length === this.longest || this.room.bank.book.begins(this.typed + letter, this.round.game === 'duel' ? this.round.letters : undefined);
  }

  /** True when there's a word to play. */
  get isReady(): boolean {
    const { typed, room } = this;
    return this.canType && (room.fuse ? typed.length > room.fuse.letters.length && typed.includes(room.fuse.letters) : typed.length === this.round.letters);
  }

  type(letter: string): void {
    if (!this.canType) return this.wait();
    this.isEager = false;
    if (this.typed.length < this.longest && this.allows(this.typed + letter)) this.typed += letter;
  }

  delete(): void {
    this.isEager = false;
    if (this.allows('<')) this.typed = this.typed.slice(0, -1);
  }

  enter(): void {
    const { room } = this;
    if (!this.canType) return this.wait();
    if (this.isReady && room.turnGame && room.elapsed < room.turnGame.turnStartsAt) {
      this.isEager = true;
      return;
    }
    if (!this.allows(`${this.typed}>`)) return;
    switch (room.play(this.typed)) {
      case null:
        this.typed = '';
        this.seenMoves = this.round.moves.length;
        return;
      case 'notYourTurn':
        return;
      case 'tooShort':
        return this.refuse(this.round.game === 'duel' ? lettersNeeded(this.round.letters) : 'Longer than the letters shown');
      case 'notAWord':
        return this.refuse('Not in the word list');
      case 'alreadyUsed':
        return this.refuse('Already used');
      case 'missingLetters':
        return this.refuse(`Needs ${room.fuse?.letters}`);
    }
  }

  tick(): void {
    const { room } = this;
    if (this.round.moves.length !== this.seenMoves) {
      // The turn has passed, and a half-typed word with it.
      this.seenMoves = this.round.moves.length;
      this.typed = '';
      this.isEager = false;
    } else if (this.isEager && this.canType && room.elapsed >= room.turnGame!.turnStartsAt) {
      this.isEager = false;
      this.enter();
    }
  }
}
