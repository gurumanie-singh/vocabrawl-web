import { isTurnBased } from '../games/game.ts';
import type { Room } from '../match/room.ts';
import { type Ending, OnlineRoom } from '../online/room.ts';
import { record } from '../store/record.ts';
import type { Choice } from '../text.ts';
import { ask } from '../ui/ask.ts';
import { DepartureNotice } from '../ui/departure.ts';
import { h } from '../ui/dom.ts';
import { message } from '../ui/message.ts';
import { arrive } from '../ui/motion.ts';
import { drawn, isSeen, SIGNS } from '../ui/sight.ts';
import { desertedMessage, endingMessage } from './match/ending.ts';
import { HandoffView } from './match/handoff.ts';
import { LobbyView } from './match/lobby.ts';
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

export interface OnlineActions extends MatchActions {
  /** What friends open to come in. */
  link: string;
  /** Into the same room again. */
  again: () => void;
  /** To type in a code. */
  retype: () => void;
  teach: (choice: Choice) => void;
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
  private readonly notice = new DepartureNotice();
  private stopAsking: (() => void) | undefined;
  private ticking: ReturnType<typeof setInterval> | undefined;
  private tickedAt = 0;
  private frame = 0;
  /** How many times in a row something has gone wrong. */
  private stumbles = 0;
  private wakeLock: WakeLockSentinel | undefined;
  private isClosed = false;

  constructor(room: Room, actions: MatchActions);
  constructor(room: OnlineRoom, actions: OnlineActions);
  constructor(private readonly room: Room, private readonly actions: MatchActions | OnlineActions) {
    this.el.append(this.notice.el);
    this.refresh();
  }

  get top(): Element {
    return this.view.top;
  }

  shown(): void {
    document.addEventListener('visibilitychange', this.wake);
    for (const sign of SIGNS) addEventListener(sign, this.wake, { capture: true, passive: true });
    this.run();
  }

  /** Starts everything that moves the match forward. It never rests until the match is closed. */
  private run(): void {
    clearInterval(this.ticking);
    cancelAnimationFrame(this.frame);
    this.ticking = setInterval(this.tick, 100);
    this.frame = requestAnimationFrame(this.draw);
    this.tick();
    void this.stayAwake();
  }

  /** Browsers stop a page's timers when it's put away, and now and then they forget to start them again. */
  private readonly wake = (): void => {
    if (performance.now() - this.tickedAt > 300) this.run();
    else void this.stayAwake();
  };

  /** Thinking about a word isn't a reason for the screen to go dark. */
  private async stayAwake(): Promise<void> {
    if (this.wakeLock?.released === false || document.hidden) return;
    const lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    if (this.isClosed) void lock?.release();
    else this.wakeLock = lock;
  }

  /** Ten times a second. */
  private readonly tick = (): void => {
    this.tickedAt = performance.now();
    const { room } = this;
    // Nobody should lose to a phone call: the room notices the gap, and picks up where it left off. Online, the others go on.
    if (room.style !== 'online' && !isSeen()) return;
    try {
      room.tick();
      this.refresh();
      this.view.update?.();
      // The last one here is told by the whole screen.
      if (room instanceof OnlineRoom && this.ending === null) this.notice.update(room.departures);
      this.stumbles = 0;
    } catch (problem) {
      this.stumble(problem);
    }
  };

  private readonly draw = (now: number): void => {
    // First, so that nothing below can stop it.
    this.frame = requestAnimationFrame(this.draw);
    drawn();
    if (performance.now() - this.tickedAt > 300) this.tick();
    try {
      this.view.frame?.(now);
    } catch (problem) {
      this.stumble(problem);
    }
  };

  /** Something can't be shown. The match goes on, and if it doesn't pass, the page is built again from what the room knows. */
  private stumble(problem: unknown): void {
    if (this.stumbles === 0) console.error(problem);
    this.stumbles += 1;
    if (this.stumbles % 50 === 0) this.stage = '';
  }

  /** Why the room has closed. The scores stay up for as long as someone wants to look at them. */
  private get ending(): Ending | null {
    const { room } = this;
    return room instanceof OnlineRoom && !(room.ending === 'everyoneLeft' && room.phase === 'scores') ? room.ending : null;
  }

  /** Changes to the part of the match that should be showing. */
  private refresh(): void {
    const { room, ending } = this;
    const stage = `${ending} ${room.phase} ${room.round.index} ${room.round.id} ${room.isPlaying} ${isTurnBased(room.round.game) ? '' : room.holder}`;
    if (stage === this.stage) return;
    const last = this.view as View | undefined;
    this.view = this.make();
    this.stage = stage;
    last?.close?.();
    if (last) last.el.replaceWith(this.view.el);
    else this.el.prepend(this.view.el);
    if (last) arrive(this.view.el);
    if (ending) {
      this.stopAsking?.();
      this.notice.clear();
    }
    this.actions.onView();
  }

  private make(): View {
    const { room, actions, ending } = this;
    const go = (change: () => void) => () => {
      change();
      this.refresh();
      this.view.update?.();
    };
    if (room instanceof OnlineRoom) {
      const online = actions as OnlineActions;
      if (ending === 'everyoneLeft') return still(desertedMessage(room, actions.done));
      if (ending) return still(endingMessage(ending, { ...online, home: actions.done }));
      if (room.phase === 'gathering') return new LobbyView(room, online.link, { leave: actions.leave, start: go(() => room.start()), onTop: actions.onTop, teach: online.teach });
      if (room.phase === 'playing' && !room.isPlaying) {
        return still(message({
          mark: record().mark, title: 'Next round soon', text: 'They’re in the middle of one. You’ll join in when it finishes.', isBusy: true, onClose: actions.leave,
        }));
      }
    }
    if (room.phase === 'handoff') return new HandoffView(room, actions.leave, go(() => room.takeScreen()));
    if (room.phase === 'playing') return new PlayingView(room, this.leave, actions.onTop);
    return new ScoresView(room, {
      leave: this.leave, done: actions.done, next: go(() => room.next()), change: go(() => (room as OnlineRoom).backToLobby()),
    });
  }

  /** Asks first when others are in the middle of a match. */
  private readonly leave = (): void => {
    const { room, actions } = this;
    const isInTheMiddle = room.phase === 'playing' || (room.phase === 'scores' && !room.isLastRound);
    if (!(room instanceof OnlineRoom) || room.ending || !isInTheMiddle || room.company.length === 0) return actions.leave();
    const [other, ...more] = room.company;
    const text = more.length === 0 ? `That ends it for ${other!.name} too.` : 'The others will carry on without you.';
    this.stopAsking = ask({ title: 'Leave this match?', text, yes: 'Leave', no: 'Keep playing', onYes: actions.leave });
  };

  key(key: string): boolean {
    if (this.view.key?.(key)) return true;
    if (key !== 'Escape') return false;
    this.leave();
    return true;
  }

  close(): void {
    this.isClosed = true;
    document.removeEventListener('visibilitychange', this.wake);
    for (const sign of SIGNS) removeEventListener(sign, this.wake, { capture: true });
    clearInterval(this.ticking);
    cancelAnimationFrame(this.frame);
    void this.wakeLock?.release();
    this.view.close?.();
    this.notice.clear();
    this.stopAsking?.();
    if (this.room instanceof OnlineRoom) this.room.leave();
  }
}

/** Something that doesn't change while it's showing. */
const still = (el: HTMLElement): View => ({ el, top: el });
