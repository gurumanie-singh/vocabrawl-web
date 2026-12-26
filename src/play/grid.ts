import type { Progress } from '../games/game.ts';
import { GridGame } from '../games/grid.ts';
import type { Room, Round } from '../match/room.ts';
import { RacePlay } from './race.ts';

interface Point {
  x: number;
  y: number;
}

/** Tracing words in Grid, by dragging through the letters or by typing. */
export class GridPlay extends RacePlay {
  readonly game: GridGame;
  /** Squares traced so far, in order. */
  path: number[] = [];
  private isDragging = false;
  private lastPoint: Point | null = null;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.game = GridGame.deal(round.seed, room.bank);
  }

  get word(): string {
    return this.game.word(this.path);
  }

  /**
   * The square at a point, or `null` near a corner between squares. Leaving the corners out is what
   * makes diagonal swipes land where they're meant to.
   */
  static squareAt({ x, y }: Point, side: number): number | null {
    const cell = side / GridGame.SIDE;
    if (x < 0 || y < 0 || x >= side || y >= side) return null;
    const column = Math.floor(x / cell), row = Math.floor(y / cell);
    const reach = Math.hypot(x - (column + 0.5) * cell, y - (row + 0.5) * cell);
    return reach <= cell * 0.46 ? row * GridGame.SIDE + column : null;
  }

  press(point: Point, side: number): void {
    this.path = [];
    this.isDragging = true;
    this.lastPoint = null;
    this.drag(point, side);
  }

  /**
   * Follows the pointer. Fast swipes are only reported every so often, so the line between reports
   * is walked in small steps and no square is skipped.
   */
  drag(point: Point, side: number): void {
    if (!this.isDragging) return;
    const from = this.lastPoint ?? point;
    this.lastPoint = point;
    const steps = Math.max(1, Math.floor(Math.hypot(point.x - from.x, point.y - from.y) / ((side / GridGame.SIDE) * 0.12)));
    for (let step = 1; step <= steps; step++) {
      const part = step / steps;
      const square = GridPlay.squareAt({ x: from.x + (point.x - from.x) * part, y: from.y + (point.y - from.y) * part }, side);
      if (square !== null) this.over(square);
    }
  }

  private over(square: number): void {
    if (!this.canPlay) {
      this.path = [];
      return;
    }
    const last = this.path.at(-1);
    // Sliding back one square undoes the last letter.
    if (last !== undefined && this.path.at(-2) === square) {
      if (this.allows('<')) this.path = this.path.slice(0, -1);
    } else if (last === undefined || (!this.path.includes(square) && GridGame.areNeighbours(last, square))) {
      if (this.allows(this.word + this.game.letters[square])) this.path = [...this.path, square];
    }
  }

  lift(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.lastPoint = null;
    this.submit();
  }

  /** The pointer was taken away, which doesn't count as playing the word. */
  cancel(): void {
    this.isDragging = false;
    this.path = [];
  }

  type(letter: string): void {
    if (!this.canPlay || this.isDragging) return;
    const path = this.game.trace(this.word + letter);
    if (path && this.allows(this.word + letter)) this.path = path;
    else this.refusals += 1;
  }

  delete(): void {
    if (this.isDragging || this.path.length === 0 || !this.allows('<')) return;
    this.path = this.path.slice(0, -1);
  }

  /** Plays the word traced so far. */
  submit(): void {
    const { path, word } = this;
    this.path = [];
    if (!this.canPlay || path.length < 2 || !this.allows(`${word}>`)) return;
    const outcome = this.game.submit(path, this.room.bank.book);
    if (outcome.kind === 'found') this.scored(outcome.points, `${outcome.word}  `);
    else if (outcome.kind === 'alreadyFound') this.show(`${outcome.word} already found`, 'plain');
    else if (outcome.kind === 'notAWord') this.show(`${outcome.word} isn't a word`, 'bad');
    else this.show('Three letters or more', 'plain');
  }

  protected override finish(): void {
    this.path = [];
    super.finish();
  }

  protected result(time: number): Progress {
    return this.game.progress(time);
  }
}
