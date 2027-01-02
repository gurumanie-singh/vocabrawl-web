import type { Mark } from '../games/game.ts';
import { h, isEndOfTouch, setText, setVars, svg } from './dom.ts';
import { SPOKEN } from './tiles.ts';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

export interface KeyActions {
  letter(letter: string): void;
  delete(): void;
  enter?(): void;
  /** Two keys of its own under the letters, in place of Enter. */
  tools?: Record<string, () => void>;
  /** Somebody typed while the keyboard was off. */
  wait?(): void;
  /** Whether a letter could come next. It settles touches that land right between two keys. */
  isLikely?(letter: string): boolean;
}

interface Finger {
  key: HTMLButtonElement;
  /** Nothing more happens when it lifts. */
  isDone: boolean;
  x: number;
  y: number;
}

/** How far a finger may roll before it counts as sliding to another key. */
const ROLL = 9;

/**
 * The on-screen keyboard, as close to a phone's own as a page can get.
 *
 * The letter under a finger pops up, and lands when the finger lifts, so a near miss can slide onto the
 * right key. The next finger to come down lands the one before it, so fast typing loses nothing. A touch
 * in a gap goes to the nearest key.
 */
export class Keyboard {
  readonly el: HTMLElement;
  private readonly keys = new Map<string, HTMLButtonElement>();
  private readonly fingers = new Map<number, Finger>();
  private repeating: ReturnType<typeof setTimeout> | undefined;
  private isOn = true;

  constructor(private readonly actions: KeyActions) {
    this.el = h('div', {
      class: 'keyboard', role: 'group', 'aria-label': 'Keyboard',
      onpointerdown: (event: PointerEvent) => this.press(event),
      // Or Safari takes swipes from the edge, and two quick taps, for something else.
      ontouchstart: (event: TouchEvent) => event.cancelable && event.preventDefault(),
      // Only for screen readers and the like. Fingers and mice have already been dealt with.
      onclick: (event: MouseEvent) => !isEndOfTouch(event) && this.fire((event.target as Element).closest('button')),
    });
    ROWS.forEach((letters, row) => [...letters].forEach((letter, index) => this.add(letter, letter, 'letter', { '--row-at': row + 1, '--at': [1, 2, 4][row]! + index * 2 })));
    this.add('Delete', svg('svg', { viewBox: '0 0 27 24', 'aria-hidden': 'true' },
      svg('path', { d: 'M9.6 4.6h11.8a3 3 0 0 1 3 3v8.8a3 3 0 0 1-3 3H9.6a3 3 0 0 1-2.2-1L2.3 13a1.5 1.5 0 0 1 0-2l5.1-5.4a3 3 0 0 1 2.2-1Z' }),
      svg('path', { d: 'm13 9 5.6 6m0-6L13 15' })), 'delete');
    if (actions.enter) this.add('Enter', 'Enter', 'enter');
    for (const name of Object.keys(actions.tools ?? {})) this.add(name, name, 'extra');
  }

  private add(name: string, face: string | Node, kind: string, place: Record<string, number> = {}): void {
    // Reachable for screen readers, but not a stop for the Tab key: whoever has one can just type.
    const key = h('button', { type: 'button', class: `key ${kind}`, 'data-key': name, 'aria-label': name, tabindex: -1 }, h('span', {}, face));
    setVars(key, place);
    this.keys.set(name, key);
    this.el.append(key);
  }

  // Touches

  private press(event: PointerEvent): void {
    if (event.button > 0) return;
    event.preventDefault();
    const key = this.keyAt(event);
    if (!key) return;
    // The finger before this one has made up its mind.
    for (const finger of this.fingers.values()) this.land(finger);
    if (this.fingers.size === 0) this.follow('add');
    const finger = { key, isDone: false, x: event.clientX, y: event.clientY };
    this.fingers.set(event.pointerId, finger);
    this.show(key, event.pointerType);
    if (key.dataset.key !== 'Delete') return;
    // Deleting doesn't wait, and holding it keeps deleting.
    this.land(finger);
    this.repeat(450);
  }

  /** Listens to the whole page, so a finger can't get lost by leaving the keyboard. */
  private follow(how: 'add' | 'remove'): void {
    const change = how === 'add' ? document.addEventListener.bind(document) : document.removeEventListener.bind(document);
    change('pointermove', this.slide, true);
    change('pointerup', this.lift, true);
    change('pointercancel', this.lift, true);
  }

  private readonly slide = (event: PointerEvent): void => {
    const finger = this.fingers.get(event.pointerId);
    if (!finger || finger.isDone || Math.hypot(event.clientX - finger.x, event.clientY - finger.y) < ROLL) return;
    const key = this.keyAt(event);
    if (key === finger.key) return;
    this.hide(finger.key);
    if (key && isLetterKey(key) && isLetterKey(finger.key)) {
      Object.assign(finger, { key, x: -Infinity });
      this.show(key, event.pointerType);
    } else {
      finger.isDone = true;
    }
  };

  private readonly lift = ({ pointerId }: PointerEvent): void => {
    const finger = this.fingers.get(pointerId);
    if (!finger) return;
    this.fingers.delete(pointerId);
    if (this.fingers.size === 0) this.follow('remove');
    this.land(finger);
    // Quick taps are seen too.
    setTimeout(() => [...this.fingers.values()].some(({ key }) => key === finger.key) || this.hide(finger.key), 60);
  };

  private land(finger: Finger): void {
    if (finger.isDone) return;
    finger.isDone = true;
    this.fire(finger.key);
  }

  private show(key: HTMLButtonElement, by: string): void {
    key.classList.add(by === 'mouse' || !isLetterKey(key) ? 'down' : 'popped');
  }

  private hide(key: HTMLButtonElement): void {
    key.classList.remove('down', 'popped');
  }

  private repeat(wait: number): void {
    clearTimeout(this.repeating);
    this.repeating = setTimeout(() => {
      if (!this.el.isConnected || !this.isOn || ![...this.fingers.values()].some(({ key }) => key.dataset.key === 'Delete')) return;
      this.actions.delete();
      this.repeat(100);
    }, wait);
  }

  /** The key a touch is meant for. */
  private keyAt({ clientX, clientY }: { clientX: number; clientY: number }): HTMLButtonElement | null {
    const box = this.el.getBoundingClientRect();
    const x = clientX - box.left, y = clientY - box.top;
    const away = (at: number, start: number, size: number) => Math.max(start - at, at - start - size, 0);
    const near = [...this.keys.values()]
      .map((key) => ({ key, far: Math.hypot(away(x, key.offsetLeft, key.offsetWidth), away(y, key.offsetTop, key.offsetHeight)) }))
      .sort((a, b) => a.far - b.far);
    const { key, far } = near[0]!;
    if (far > 26) return null;
    const { isLikely } = this.actions;
    if (!isLikely || !isLetterKey(key) || isLikely(key.dataset.key!)) return key;
    // Close to the edge of a key that can't be right, the one next to it is meant.
    const reach = key.offsetWidth * 0.16;
    const inside = Math.min(x - key.offsetLeft, key.offsetLeft + key.offsetWidth - x);
    const next = near.slice(1, 4).find((other) => isLetterKey(other.key) && other.key.offsetTop === key.offsetTop && other.far < reach + 7);
    return next && inside < reach && isLikely(next.key.dataset.key!) ? next.key : key;
  }

  private fire(key: HTMLButtonElement | null | undefined): void {
    const name = key?.dataset.key;
    if (!name) return;
    if (!this.isOn) this.actions.wait?.();
    else if (name === 'Enter') this.actions.enter?.();
    else if (name === 'Delete') this.actions.delete();
    else if (isLetterKey(key!)) this.actions.letter(name);
    else this.actions.tools?.[name]?.();
  }

  // What it looks like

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

  /** Colours the keys, lights up Enter once there's a word to play, and dims them all when it isn't your turn. */
  update(marks: ReadonlyMap<string, Mark> | null, { isOn = true, isReady = false } = {}): void {
    if (isOn !== this.isOn) {
      this.isOn = isOn;
      this.el.classList.toggle('off', !isOn);
      this.el.toggleAttribute('aria-disabled', !isOn);
    }
    this.keys.get('Enter')?.classList.toggle('ready', isReady);
    if (!marks) return;
    for (const [name, key] of this.keys) {
      const mark = marks.get(name);
      if (key.dataset.mark === (mark === undefined ? undefined : String(mark))) continue;
      if (mark === undefined) delete key.dataset.mark;
      else key.dataset.mark = String(mark);
      key.setAttribute('aria-label', mark === undefined ? name : `${name}, ${SPOKEN[mark]}`);
    }
  }

  /** What takes the keyboard's place once there's nothing left to type. It needs just as much room. */
  finish(title: string): { update(more: string): void } {
    const more = h('p');
    this.el.classList.add('done');
    this.el.inert = true;
    this.el.after(h('div', { class: 'verdict', role: 'status' }, h('b', { class: 'display' }, title), more));
    return { update: (text) => setText(more, text) };
  }
}

const isLetterKey = (key: HTMLButtonElement): boolean => key.dataset.key!.length === 1;
