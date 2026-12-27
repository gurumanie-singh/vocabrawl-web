import type { Progress } from '../games/game.ts';
import { LadderGame } from '../games/ladder.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

/** Changing one letter at a time in Ladder. */
export class LadderPlay extends RacePlay {
  readonly game: LadderGame;
  /** The words of the ladder before this one, for the moment it takes to go. */
  lastChain: readonly string[] = [];
  /** The letter that will change next. */
  selected: number;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = LadderGame.deal(round.seed, room.bank);
    this.selected = this.firstDifference;
  }

  /** A helpful place to start: the first letter that isn't right yet. */
  private get firstDifference(): number {
    const target = this.game.current?.target ?? '';
    return Math.max(0, [...this.game.word].findIndex((letter, index) => letter !== target[index]));
  }

  select(position: number): void {
    if (this.canPlay && position >= 0 && position < LadderGame.LETTERS && this.allows(String(position + 1))) this.selected = position;
  }

  type(letter: string): void {
    if (!this.canPlay || !this.allows(letter)) return;
    const { chain } = this.game;
    const outcome = this.game.change(this.selected, letter, this.room.bank.book);
    if (outcome.kind === 'notAWord') return this.refuse('Not a word');
    if (outcome.kind === 'unchanged') return;
    this.selected = this.firstDifference;
    if (outcome.kind === 'climbed') {
      // The last step went onto it before the next ladder started one of its own.
      this.lastChain = chain;
      this.scored(outcome.points, outcome.isUnderPar ? 'Under par  ' : '');
      if (this.game.isOver) this.finish();
    }
  }

  undo(): void {
    if (!this.canPlay || this.game.stepsTaken === 0 || !this.allows('<')) return;
    this.game.undo();
    this.selected = this.firstDifference;
  }

  skip(): void {
    const route = this.game.current?.route;
    if (!this.canPlay || !route || !this.allows('/')) return;
    this.lastChain = this.game.chain;
    this.game.skip();
    this.selected = this.firstDifference;
    this.show(route.join(' › '), 'plain');
    if (this.game.isOver) this.finish();
  }

  protected result(time: number): Progress {
    return this.game.progress(time);
  }
}
