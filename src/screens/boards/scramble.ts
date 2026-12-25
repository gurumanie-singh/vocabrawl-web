import type { Room, Round } from '../../match/room.ts';
import { ScramblePlay } from '../../play/scramble.ts';
import { h, setVars } from '../../ui/dom.ts';
import { replace, shake } from '../../ui/motion.ts';
import { GameBoard, isLetter } from './board.ts';

const LEANS = [-7, 5, -4, 8, -6, 4, -5];

/** Loose letters below, places for them above. Tiles travel between the two. */
export class ScrambleBoard extends GameBoard<ScramblePlay> {
  private readonly stack = h('div', { class: 'stack' });
  private table: HTMLElement | undefined;
  private tiles: HTMLElement[] = [];
  private shown = -1;
  private refusals = 0;

  constructor(room: Room, round: Round) {
    super(room, round, new ScramblePlay(room, round));
    const tool = (name: string, action: () => void) =>
      h('button', { type: 'button', class: 'tool', onclick: () => this.act(action) }, name);
    this.build([this.stack], [h('div', { class: 'tools' },
      tool('Skip', () => this.play.skip()), tool('Mix', () => this.play.mix()), tool('Clear', () => this.play.clear()))]);
    this.update();
  }

  private deal(): void {
    const { letters } = this.play;
    this.tiles = letters.map((letter, index) => {
      const tile = h('button', {
        type: 'button', class: 'letter-tile loose', 'aria-label': letter,
        onpointerdown: (event: PointerEvent) => {
          event.preventDefault();
          if (event.button <= 0) this.act(() => this.play.tap(index));
        },
        onclick: (event: MouseEvent) => event.detail === 0 && this.act(() => this.play.tap(index)),
      }, letter);
      setVars(tile, { '--lean': `${LEANS[index % LEANS.length]}deg` });
      return tile;
    });
    const slots = letters.map((_, index) => {
      const slot = h('span', { class: 'slot' });
      setVars(slot, { '--place': index });
      return slot;
    });
    const table = h('div', { class: 'letters' }, ...slots, ...this.tiles);
    setVars(table, { '--count': Math.max(letters.length, 1) });
    if (this.table) replace(this.table, table, this.stack, '0 24px', '0 -36px');
    else this.stack.append(table);
    this.table = table;
  }

  protected draw(): void {
    const { game, placed, rack, refusals } = this.play;
    if (game.index !== this.shown) {
      this.shown = game.index;
      this.deal();
    }
    this.tiles.forEach((tile, index) => {
      const slot = placed.indexOf(index);
      setVars(tile, { '--place': slot < 0 ? rack.indexOf(index) : slot });
      tile.classList.toggle('placed', slot >= 0);
    });
    if (refusals > this.refusals) shake(this.table!);
    this.refusals = refusals;
  }

  key(key: string): boolean {
    if (isLetter(key)) this.act(() => this.play.type(key.toUpperCase()));
    else if (key === 'Backspace') this.act(() => this.play.delete());
    else if (key === ' ') this.act(() => this.play.mix());
    else return false;
    return true;
  }
}
