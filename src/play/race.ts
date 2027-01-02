import { type Progress, TIME_LIMIT } from '../games/game.ts';
import type { Room, Round } from '../match/room.ts';

/** A few words over the board. A new object each time, so repeats show again. */
export interface Notice {
  text: string;
  tone: 'good' | 'bad' | 'plain';
}

/** In a lesson, everything the player does goes past the coach first. */
export interface Coach {
  /**
   * True for what the lesson is waiting for. `input` is the word so far, or the words that are picked, with
   * `>` once that's played. Or it's a single thing: a letter, the number of a letter to pick, an answer, `~`
   * to mix, `<` to take something back, or `/` to skip.
   */
  accepts(input: string): boolean;
}

/** What every game on this screen has in common. */
export abstract class Play {
  coach: Coach | null = null;
  notice: Notice | null = null;
  /** Goes up when a word is refused, to shake it. */
  refusals = 0;
  /** Goes up when it isn't this player's turn yet, to point at whose it is. */
  waits = 0;
  /** Redraws the board after something that wasn't a tap or a key. */
  onChange: () => void = () => {};
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(protected readonly room: Room, protected readonly round: Round) {}

  /** Called about ten times a second. */
  abstract tick(): void;

  /** Somebody would like to play, but it isn't their turn. */
  wait(): void {
    this.waits += 1;
  }

  /** Always true, except in a lesson. */
  protected allows(input: string): boolean {
    return this.coach?.accepts(input) ?? true;
  }

  protected show(text: string, tone: Notice['tone']): void {
    this.notice = { text, tone };
  }

  protected refuse(text: string): void {
    this.show(text, 'bad');
    this.refusals += 1;
  }

  /** Does something in a moment, unless the game is closed first. */
  protected later(seconds: number, action: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      action();
      this.onChange();
    }, seconds * 1000);
  }

  close(): void {
    clearTimeout(this.timer);
  }
}

/** A race against the clock: no moves before the start or after the end. */
export abstract class RacePlay extends Play {
  isFinished = false;
  protected lastScoreAt = 0;
  private readonly player: string;
  protected readonly limit: number;

  constructor(room: Room, round: Round) {
    super(room, round);
    this.player = room.playerHere;
    this.limit = TIME_LIMIT[round.game];
  }

  get canPlay(): boolean {
    return !this.isFinished && this.isHere && this.room.elapsed >= 0 && this.room.elapsed < this.limit;
  }

  tick(): void {
    if (!this.isFinished && this.isHere && this.room.elapsed >= this.limit) this.finish();
  }

  /** False once the round has moved on. */
  private get isHere(): boolean {
    return this.room.phase === 'playing' && this.room.round === this.round && this.room.playerHere === this.player;
  }

  protected abstract result(time: number): Progress;

  protected scored(points: number, text = ''): void {
    this.lastScoreAt = this.room.elapsed;
    this.show(`${text}+${points}`, 'good');
    this.report(this.result(this.lastScoreAt));
  }

  protected report(result: Progress): void {
    if (this.isHere) this.room.report(result);
  }

  protected finish(): void {
    this.isFinished = true;
    this.report({ ...this.result(this.lastScoreAt), isFinished: true });
  }
}
