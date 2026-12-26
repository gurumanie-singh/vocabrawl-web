import { isTurnBased } from '../games/game.ts';
import { MARK_COLORS } from '../match/players.ts';
import type { Room } from '../match/room.ts';
import { clock, TITLE } from '../text.ts';
import { closeButton } from './controls.ts';
import { h, setText, setVars, svg } from './dom.ts';

/** The way out, and how long is left. */
export class MatchBar {
  readonly el: HTMLElement;
  private readonly time = h('span', { class: 'time', role: 'timer' });
  private readonly trouble = h('b', { class: 'trouble', role: 'status' });
  private readonly bar = h('i');
  private readonly fuse: FuseLine | null;

  constructor(private readonly room: Room, onLeave: () => void) {
    this.fuse = room.round.game === 'fuse' ? new FuseLine() : null;
    this.el = h('header', { class: 'match-bar' }, closeButton(onLeave), h('h1', { class: 'display' }, TITLE[room.round.game]), this.trouble, this.time, this.fuse?.el ?? h('div', { class: 'time-bar', 'aria-hidden': 'true' }, this.bar));
  }

  /** Called for every frame. */
  frame(now: number): void {
    const { room } = this;
    const isTurn = isTurnBased(room.round.game);
    const { left, total } = room.clockNow;
    const seconds = Math.ceil(left);
    setText(this.trouble, room.isConnected ? '' : 'Reconnecting');
    setText(this.time, isTurn ? String(seconds) : clock(seconds));
    this.time.classList.toggle('low', seconds <= (isTurn ? 5 : 10));
    if (this.fuse) return this.fuse.draw(left / total, now);
    setVars(this.bar, { '--left': left / total });
    // In a turn-based game the bar takes the colour of whoever is playing.
    const current = room.turnGame?.currentPlayer;
    if (current) this.bar.dataset.tone = String(room.seat(current).mark % MARK_COLORS);
    else this.bar.classList.toggle('low', !isTurn && left <= 10);
  }
}

/** Fuse's clock is the fuse. */
export class FuseLine {
  private readonly rays = [-52, 0, 52].map((angle) => svg('path', { class: 'ray', transform: `rotate(${angle})` }));
  private readonly spark = svg('g', { class: 'spark' }, svg('circle', { class: 'mustard', r: 9 }), ...this.rays);
  private readonly whole = svg('path', { class: 'whole' });
  private readonly unburnt = svg('path', { class: 'unburnt' });
  readonly el = svg('svg', { class: 'fuse-line', 'aria-hidden': 'true' }, this.whole, this.unburnt, this.spark);
  private width = 0;

  constructor() {
    new ResizeObserver(([entry]) => {
      this.width = entry!.contentRect.width;
      this.whole.setAttribute('d', wave(this.width - 22));
    }).observe(this.el);
  }

  draw(left: number, now: number): void {
    if (this.width === 0) return;
    const tip = Math.max(6, (this.width - 22) * left);
    this.unburnt.setAttribute('d', wave(tip));
    this.spark.toggleAttribute('hidden', left <= 0);
    this.spark.setAttribute('transform', `translate(${tip} ${height(tip)})`);
    const reach = 21 + 3 * Math.sin((now / 1000) * 31);
    for (const ray of this.rays) ray.setAttribute('d', `M14 0H${reach}`);
  }
}

const height = (x: number): number => 20 + Math.sin(x / 7.2) * 6;

function wave(end: number): string {
  let path = `M3 ${height(3)}`;
  for (let x = 6; x < end; x += 3) path += `L${x} ${height(x).toFixed(2)}`;
  return `${path}L${end} ${height(end).toFixed(2)}`;
}
