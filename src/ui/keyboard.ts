import type { Mark } from '../games/game.ts';
import { h, isEndOfTouch, svg } from './dom.ts';
import { SPOKEN } from './tiles.ts';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export interface KeyActions {
  letter(letter: string): void;
  delete(): void;
  enter?(): void;
}

/**
 * The on-screen keyboard.
 *
 * Keys act the moment they're touched, several fingers can type at once, and a touch in a gap goes
 * to the nearest key, all as on a phone's own keyboard.
 */
export class Keyboard {
  readonly el: HTMLElement;
  private readonly keys = new Map<string, HTMLButtonElement>();
  private readonly rows: HTMLElement[];
  /** The key under each finger. */
  private readonly held = new Map<number, HTMLButtonElement>();
  private repeating: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly actions: KeyActions) {
    this.rows = ROWS.map((letters, index) => h('div', { class: 'keys' },
      index === 2 && (actions.enter ? this.key('Enter', 'enter', 'wide') : h('span', { class: 'wide' })),
      ...[...letters].map((letter) => this.key(letter, letter)),
      index === 2 && this.key('Delete', svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
        svg('path', { d: 'M9.2 4.5h9.3a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H9.2a3 3 0 0 1-2.3-1.1l-4.6-5.5a1.4 1.4 0 0 1 0-1.8l4.6-5.5a3 3 0 0 1 2.3-1.1Z', class: 'body' }),
        svg('path', { d: 'm11.5 9.2 5.6 5.6m0-5.6-5.6 5.6', class: 'cross' })), 'wide')));
    this.el = h('div', {
      class: 'keyboard', role: 'group', 'aria-label': 'Keyboard',
      onpointerdown: (event: PointerEvent) => this.press(event),
      onpointerup: (event: PointerEvent) => this.lift(event.pointerId),
      onpointercancel: (event: PointerEvent) => this.lift(event.pointerId),
      // Only for screen readers and the like. Fingers and mice have already been dealt with.
      onclick: (event: MouseEvent) => !isEndOfTouch(event) && this.fire((event.target as Element).closest('button')),
    }, ...this.rows);
  }

  private key(name: string, face: string | Node, className = ''): HTMLButtonElement {
    // Reachable for screen readers, but not a stop for the Tab key: whoever has one can just type.
    const key = h('button', { type: 'button', class: `key ${className}`, 'data-key': name, 'aria-label': name, tabindex: -1 }, face);
    this.keys.set(name, key);
    return key;
  }

  private press(event: PointerEvent): void {
    if (event.button > 0) return;
    event.preventDefault();
    const key = this.nearest(event);
    if (!key) return;
    this.held.set(event.pointerId, key);
    this.el.setPointerCapture(event.pointerId);
    key.classList.add('down');
    this.fire(key);
    if (key.dataset.key === 'Delete') this.repeat(450);
  }

  /** Holding delete keeps deleting. */
  private repeat(wait: number): void {
    clearTimeout(this.repeating);
    this.repeating = setTimeout(() => {
      if (!this.el.isConnected || ![...this.held.values()].some((key) => key.dataset.key === 'Delete')) return;
      this.actions.delete();
      this.repeat(100);
    }, wait);
  }

  private lift(pointer: number): void {
    this.held.get(pointer)?.classList.remove('down');
    this.held.delete(pointer);
  }

  private nearest({ clientX, clientY }: PointerEvent): HTMLButtonElement | null {
    const away = (box: DOMRect, at: number, start: 'left' | 'top', end: 'right' | 'bottom') => Math.max(box[start] - at, at - box[end], 0);
    const row = this.rows.map((row) => ({ row, far: away(row.getBoundingClientRect(), clientY, 'top', 'bottom') })).sort((a, b) => a.far - b.far)[0]!.row;
    const [key] = [...row.querySelectorAll('button')]
      .map((key) => ({ key, far: away(key.getBoundingClientRect(), clientX, 'left', 'right') })).sort((a, b) => a.far - b.far);
    return key && key.far < 30 ? key.key : null;
  }

  private fire(key: HTMLButtonElement | null | undefined): void {
    const name = key?.dataset.key;
    if (!name || this.el.inert) return;
    if (name === 'Enter') this.actions.enter?.();
    else if (name === 'Delete') this.actions.delete();
    else this.actions.letter(name);
  }

  /** Fades the letters that can't be used. */
  dim(isUseless: (letter: string) => boolean): void {
    for (const [name, key] of this.keys) key.classList.toggle('useless', name.length === 1 && isUseless(name));
  }

  /** Shows a key going down when it's typed on a real keyboard. */
  flash(name: string): void {
    const key = this.keys.get(name);
    if (!key) return;
    key.classList.add('down');
    setTimeout(() => key.classList.remove('down'), 90);
  }

  /** Colours the keys, and dims them all when it isn't your turn. */
  update(marks: ReadonlyMap<string, Mark> | null, isOn = true): void {
    if (this.el.inert === isOn) this.el.inert = !isOn;
    if (!marks) return;
    for (const [name, key] of this.keys) {
      const mark = marks.get(name);
      if (key.dataset.mark === (mark === undefined ? undefined : String(mark))) continue;
      if (mark === undefined) delete key.dataset.mark;
      else key.dataset.mark = String(mark);
      key.setAttribute('aria-label', mark === undefined ? name : `${name}, ${SPOKEN[mark]}`);
    }
  }
}
