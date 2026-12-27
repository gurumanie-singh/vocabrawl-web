import type { Progress } from '../games/game.ts';
import { ScrambleGame } from '../games/scramble.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

/** Which tile lies where. */
export interface Layout {
  /** The order the letter tiles are shown in, as positions in the puzzle. */
  rack: number[];
  /** Tiles placed so far, in the order they were tapped. */
  placed: number[];
}

/** Tapping letters into place in Scramble. */
export class ScramblePlay extends RacePlay implements Layout {
  readonly game: ScrambleGame;
  rack: number[] = [];
  placed: number[] = [];
  /** How the puzzle before this one was left, for the moment it takes to go. */
  last: Layout = { rack: [], placed: [] };
  /** True for the moment a wrong word stays up before its letters go back. */
  private isClearing = false;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = ScrambleGame.deal(round.seed, room.bank);
    this.deal();
  }

  get letters(): readonly string[] {
    return this.game.current?.letters ?? [];
  }

  /** The letters placed so far. */
  get word(): string {
    return this.placed.map((tile) => this.letters[tile]).join('');
  }

  override get canPlay(): boolean {
    return super.canPlay && !this.isClearing;
  }

  private deal(): void {
    this.last = { rack: this.rack, placed: this.placed };
    this.rack = this.letters.map((_, index) => index);
    this.placed = [];
  }

  /** Places a letter, or takes it back if it was already placed. */
  tap(tile: number): void {
    if (!this.canPlay || this.letters[tile] === undefined) return;
    if (this.placed.includes(tile)) {
      if (this.allows('<')) this.placed = this.placed.filter((other) => other !== tile);
      return;
    }
    if (!this.allows(this.word + this.letters[tile])) return;
    this.placed = [...this.placed, tile];
    if (this.placed.length === this.letters.length) this.check();
  }

  type(letter: string): void {
    const tile = this.rack.find((index) => this.letters[index] === letter && !this.placed.includes(index));
    if (tile !== undefined) this.tap(tile);
  }

  delete(): void {
    if (this.canPlay && this.allows('<')) this.placed = this.placed.slice(0, -1);
  }

  clear(): void {
    if (this.canPlay && this.allows('<')) this.placed = [];
  }

  /** Mixes the letters, which often helps a word jump out. */
  mix(): void {
    if (!this.canPlay || !this.allows('~')) return;
    const before = this.rack.join();
    // Mixing into the same order would look like a broken button.
    for (let attempt = 0; attempt < 5 && this.rack.join() === before; attempt++) {
      this.rack = this.rack.map((tile) => ({ tile, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ tile }) => tile);
    }
  }

  skip(): void {
    const answer = this.game.current?.answer;
    if (!this.canPlay || !answer || !this.allows('/')) return;
    this.game.skip();
    this.show(`It was ${answer}`, 'plain');
    this.deal();
    if (this.game.isOver) this.finish();
  }

  private check(): void {
    const points = this.game.submit(this.word, this.room.bank.book);
    if (points === null) {
      this.refusals += 1;
      this.isClearing = true;
      this.later(0.4, () => {
        this.placed = [];
        this.isClearing = false;
      });
      return;
    }
    this.scored(points);
    this.deal();
    if (this.game.isOver) this.finish();
  }

  protected result(time: number): Progress {
    return this.game.progress(time);
  }
}
