import type { Game } from '../../games/game.ts';
import { Room, type Round } from '../../match/room.ts';
import type { Play } from '../../play/race.ts';
import { rule, TITLE } from '../../text.ts';
import { MatchBar } from '../../ui/clock.ts';
import { closeButton } from '../../ui/controls.ts';
import { h } from '../../ui/dom.ts';
import { isStill, move, spring } from '../../ui/motion.ts';
import { edge } from '../../ui/theme.ts';
import { BlitzBoard } from '../boards/blitz.ts';
import type { Board } from '../boards/board.ts';
import { CrackBoard } from '../boards/crack.ts';
import { DuelBoard } from '../boards/duel.ts';
import { FlockBoard } from '../boards/flock.ts';
import { FuseBoard } from '../boards/fuse.ts';
import { GridBoard } from '../boards/grid.ts';
import { LadderBoard } from '../boards/ladder.ts';
import { ScrambleBoard } from '../boards/scramble.ts';
import type { View } from '../match.ts';

type PlayBoard = Board & { readonly play: Play };

export const BOARDS: Record<Game, new (room: Room, round: Round) => PlayBoard> = {
  crack: CrackBoard, duel: DuelBoard, scramble: ScrambleBoard, grid: GridBoard, ladder: LadderBoard, fuse: FuseBoard, blitz: BlitzBoard, flock: FlockBoard,
};

/** The clock, the game, and the countdown that covers them until it's time. */
export class PlayingView implements View {
  readonly el: HTMLElement;
  private readonly bar: MatchBar;
  private readonly board: PlayBoard;
  private readonly countdown: Countdown | null;

  constructor(room: Room, onLeave: () => void, onLift: () => void) {
    const { round } = room;
    this.bar = new MatchBar(room, onLeave);
    this.board = new BOARDS[round.game](room, round);
    this.countdown = room.elapsed < 0 ? new Countdown(room, onLeave, onLift) : null;
    this.el = h('div', { class: 'scene' },
      // Letters aren't words to be translated.
      h('div', { class: 'play', 'data-game': round.game, translate: 'no' }, this.bar.el, ...this.board.parts),
      this.countdown?.el);
    this.bar.frame(performance.now());
  }

  get top(): Element {
    return this.countdown && !this.countdown.isLifted ? this.countdown.el : this.el;
  }

  update(): void {
    this.countdown?.update();
    this.board.play.tick();
    this.board.update();
  }

  frame(now: number): void {
    this.bar.frame(now);
    this.board.frame?.(now);
  }

  key(key: string): boolean {
    return this.board.key(key);
  }

  close(): void {
    this.board.close();
  }
}

const TILTS = [0, 0, 7, -9];

/** The game's colour fills the screen while everyone gets ready, then lifts away. */
class Countdown {
  readonly el: HTMLElement;
  private readonly place = h('div', { class: 'number display', 'aria-hidden': 'true' });
  private shown = 0;
  isLifted = false;

  constructor(private readonly room: Room, onLeave: () => void, private readonly onLift: () => void) {
    const { round, games, isSeries } = room;
    this.el = h('div', { class: 'countdown', 'data-game': round.game }, edge(), edge('bottom'),
      h('div', { class: 'above' }, closeButton(onLeave), isSeries && h('b', {}, `Round ${round.index + 1} of ${games.length}`)),
      this.place,
      h('div', { class: 'words', role: 'status' }, h('b', {}, TITLE[round.game]), h('p', { class: 'display' }, rule(round.game, round.letters))));
    this.update();
  }

  update(): void {
    const { elapsed } = this.room;
    if (elapsed >= 0) return this.lift();
    const number = Math.min(3, Math.ceil(-elapsed));
    if (number === this.shown) return;
    const isFirst = this.shown === 0;
    this.shown = number;
    const next = h('span', { class: `at-${number}` }, String(number));
    const old = this.place.firstElementChild;
    old?.classList.add('leaving');
    if (old && !isStill()) {
      old.animate([{}, { opacity: 0, scale: 0.8 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).finished.then(() => old.remove(), () => old.remove());
    } else {
      old?.remove();
    }
    this.place.append(next);
    if (!isFirst) move(next, [{ opacity: 0, scale: 1.35, rotate: `${TILTS[number]}deg` }, { rotate: `${TILTS[number]}deg` }], spring('settle'));
  }

  /** The board underneath answers from the first moment, even while this leaves. */
  private lift(): void {
    if (this.isLifted) return;
    this.isLifted = true;
    this.el.inert = true;
    this.onLift();
    const leaving = this.el.animate(isStill() ? [{}, { opacity: 0 }] : [{}, { translate: '0 -100%' }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    leaving.finished.then(() => this.el.remove(), () => this.el.remove());
  }
}
