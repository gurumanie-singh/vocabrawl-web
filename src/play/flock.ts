import { FlockGame } from '../games/flock.ts';
import type { Progress } from '../games/game.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

/** Picking four words that belong together in Flock. */
export class FlockPlay extends RacePlay {
  readonly game: FlockGame;
  /** The words that don't have a group yet, in the order they lie on the board. */
  words: readonly string[];
  /** The words picked so far, in the order they were tapped. */
  picked: readonly string[] = [];

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = FlockGame.deal(round.seed, room.bank);
    this.words = this.game.words;
  }

  get isReady(): boolean {
    return this.picked.length === FlockGame.SIZE;
  }

  /** Picks a word, or puts it back. */
  pick(word: string): void {
    if (!this.canPlay || !this.words.includes(word)) return;
    if (this.picked.includes(word)) {
      if (this.allows('<')) this.picked = this.picked.filter((other) => other !== word);
    } else if (this.isReady) {
      this.show('Four at a time', 'plain');
    } else if (this.allows([...this.picked, word].join(' '))) {
      this.picked = [...this.picked, word];
    }
  }

  clear(): void {
    if (this.canPlay && this.picked.length > 0 && this.allows('<')) this.picked = [];
  }

  /** Moves the words around, which often helps to see something new. */
  mix(): void {
    if (!this.canPlay || !this.allows('~')) return;
    this.words = this.words.map((word) => ({ word, at: Math.random() })).sort((a, b) => a.at - b.at).map(({ word }) => word);
  }

  submit(): void {
    if (!this.canPlay) return;
    if (!this.isReady) return this.refuse('Pick four words');
    if (!this.allows(`${this.picked.join(' ')}>`)) return;
    const outcome = this.game.try(this.picked, this.room.elapsed);
    if (outcome.kind === 'found') {
      this.picked = [];
      this.words = this.words.filter((word) => this.game.left.includes(word));
      this.scored(outcome.points);
    } else if (outcome.kind === 'miss') {
      this.refuse(outcome.isOneAway ? 'One away' : 'Not a group');
      this.report(this.result(this.lastScoreAt));
    } else {
      this.refuse('You tried those four');
    }
    if (this.game.isOver) this.finish();
  }

  protected result(time: number): Progress {
    return this.game.progress(time);
  }
}
