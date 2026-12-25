import { GridGame } from '../../games/grid.ts';
import type { Room, Round } from '../../match/room.ts';
import { GridPlay } from '../../play/grid.ts';
import { h, setText, svg } from '../../ui/dom.ts';
import { shake } from '../../ui/motion.ts';
import { GameBoard, isLetter } from './board.ts';

/** True where there's a mouse, and so most likely a keyboard. */
const hasMouse = matchMedia('(hover: hover) and (pointer: fine)');

export class GridBoard extends GameBoard<GridPlay> {
  private readonly cells: HTMLElement[];
  private readonly letters: HTMLElement[];
  private readonly line = svg('polyline');
  private readonly grid: HTMLElement;
  private readonly word = h('div', { class: 'tracing', hidden: true });
  private readonly found = h('div', { class: 'found' });
  private refusals = 0;

  constructor(room: Room, round: Round) {
    super(room, round, new GridPlay(room, round), () => ({
      text: hasMouse.matches && this.play.game.found.length === 0 ? 'Drag through the letters, or type and press enter' : '',
    }));
    const { letters } = this.play.game;
    this.cells = letters.map(() => h('i'));
    this.letters = letters.map((letter) => h('span', {}, letter));
    this.grid = h('div', {
      class: 'letter-grid', role: 'img', 'aria-label': `Letters: ${rows(letters)}`,
      onpointerdown: (event: PointerEvent) => {
        if (event.button > 0) return;
        event.preventDefault();
        this.grid.setPointerCapture(event.pointerId);
        this.act(() => this.play.press(this.point(event), this.grid.offsetWidth));
      },
      onpointermove: (event: PointerEvent) => {
        if (!this.grid.hasPointerCapture(event.pointerId)) return;
        const before = this.play.path;
        for (const step of [...(event.getCoalescedEvents?.() ?? []), event]) this.play.drag(this.point(step), this.grid.offsetWidth);
        if (this.play.path !== before) this.draw();
      },
      onpointerup: () => this.act(() => this.play.lift()),
      onpointercancel: () => this.act(() => this.play.cancel()),
    },
    h('div', { class: 'cells' }, ...this.cells),
    // Over the tiles and under the letters.
    svg('svg', { viewBox: '0 0 4 4', 'aria-hidden': 'true' }, this.line),
    h('div', { class: 'cells' }, ...this.letters));
    this.build([this.grid], [this.found], this.word);
    this.update();
  }

  private point({ clientX, clientY }: PointerEvent): { x: number; y: number } {
    const box = this.grid.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  }

  protected draw(): void {
    const { path, word, game, refusals } = this.play;
    this.cells.forEach((cell, index) => cell.classList.toggle('on', path.includes(index)));
    this.letters.forEach((letter, index) => letter.classList.toggle('on', path.includes(index)));
    this.line.setAttribute('points', path.map((square) =>
      `${(square % GridGame.SIDE) + 0.5},${Math.floor(square / GridGame.SIDE) + 0.5}`).join(' '));
    setText(this.word, word);
    this.word.hidden = path.length === 0;
    this.notice.el.classList.toggle('covered', path.length > 0);
    // The latest finds, newest first, running off the edge.
    const finds = game.found.slice(-14).reverse();
    if (this.found.childElementCount !== finds.length || this.found.firstElementChild?.textContent !== finds[0]) {
      this.found.replaceChildren(...finds.map((find) => h('span', {}, find)));
      this.found.setAttribute('aria-label', `${game.found.length} words found`);
    }
    if (refusals > this.refusals) shake(this.grid);
    this.refusals = refusals;
  }

  key(key: string): boolean {
    if (isLetter(key)) this.act(() => this.play.type(key.toUpperCase()));
    else if (key === 'Backspace') this.act(() => this.play.delete());
    else if (key === 'Enter' || key === ' ') this.act(() => this.play.submit());
    else if (key === 'Escape' && this.play.path.length > 0) this.act(() => this.play.cancel());
    else return false;
    return true;
  }
}

const rows = (letters: readonly string[]): string =>
  [0, 4, 8, 12].map((start) => letters.slice(start, start + 4).join(' ')).join(', ');
