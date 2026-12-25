import { isTurnBased } from '../games/game.ts';
import type { Room } from '../match/room.ts';
import { h } from '../ui/dom.ts';
import { arrive } from '../ui/motion.ts';
import { HandoffView } from './match/handoff.ts';
import { PlayingView } from './match/playing.ts';
import { ScoresView } from './match/scores.ts';
import type { Screen } from './screen.ts';

/** One part of a match: passing the screen on, playing, or the scores. */
export interface View {
  readonly el: HTMLElement;
  readonly top: Element;
  /** Ten times a second. */
  update?(): void;
  /** As often as the screen is drawn. */
  frame?(now: number): void;
  key?(key: string): boolean;
  close?(): void;
}

export interface MatchActions {
  /** Back to where the match was started. */
  leave: () => void;
  /** Home, after the last scores. */
  done: () => void;
  /** A different part of the match is showing. */
  onView: () => void;
  /** Something else is at the top of the page. */
  onTop: () => void;
}

/** A match, from the first countdown to the last scores. */
export class MatchScreen implements Screen {
  readonly el = h('main', {
    class: 'match',
    // A clicked button doesn't keep the keyboard, or the next Enter or Space would press it again.
    onmousedown: (event: MouseEvent) => (event.target as Element).closest('button') && event.preventDefault(),
  });
  private view!: View;
  private stage = '';
  private ticking: ReturnType<typeof setInterval> | undefined;
  private frame = 0;
  private wakeLock: WakeLockSentinel | undefined;

  constructor(private readonly room: Room, private readonly actions: MatchActions) {
    this.refresh();
  }

  get top(): Element {
    return this.view.top;
  }

  shown(): void {
    document.addEventListener('visibilitychange', this.onVisibility);
    this.run();
  }

  /** Stops while the page is hidden. The room notices the gap and picks up where it left off. */
  private readonly onVisibility = (): void => {
    if (document.hidden) this.rest();
    else this.run();
  };

  private run(): void {
    this.rest();
    this.tick();
    this.ticking = setInterval(() => this.tick(), 100);
    const draw = (now: number) => {
      this.view.frame?.(now);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
    // Thinking about a word isn't a reason for the screen to go dark.
    navigator.wakeLock?.request('screen').then((lock) => (this.wakeLock = lock), () => {});
  }

  private rest(): void {
    clearInterval(this.ticking);
    cancelAnimationFrame(this.frame);
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = undefined;
  }

  private tick(): void {
    this.room.tick();
    this.refresh();
    this.view.update?.();
  }

  /** Changes to the part of the match that should be showing. */
  private refresh(): void {
    const { room, actions } = this;
    const stage = `${room.phase} ${room.round.index} ${room.round.seed} ${isTurnBased(room.round.game) ? '' : room.holder}`;
    if (stage === this.stage) return;
    this.stage = stage;
    const last = this.view as View | undefined;
    last?.close?.();
    const go = (change: () => void) => () => {
      change();
      this.refresh();
    };
    this.view = room.phase === 'handoff' ? new HandoffView(room, actions.leave, go(() => room.takeScreen()))
      : room.phase === 'playing' ? new PlayingView(room, actions.leave, actions.onTop)
      : new ScoresView(room, { leave: actions.leave, done: actions.done, next: go(() => room.next()) });
    this.el.replaceChildren(this.view.el);
    if (last) arrive(this.view.el);
    actions.onView();
  }

  key(key: string): boolean {
    if (this.view.key?.(key)) return true;
    if (key !== 'Escape') return false;
    this.actions.leave();
    return true;
  }

  close(): void {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.rest();
    this.view.close?.();
  }
}
