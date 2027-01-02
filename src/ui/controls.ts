import { WORD_LENGTHS, type WordLength } from '../games/game.ts';
import { LONGEST_NAME } from '../match/players.ts';
import type { Notice } from '../play/race.ts';
import type { Router } from '../router.ts';
import type { Route } from '../site.ts';
import { h, setVars, svg } from './dom.ts';
import { move, spring } from './motion.ts';

/** Leaves a screen. Always in the same corner. */
export const closeButton = (onclick: () => void): HTMLButtonElement =>
  h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick },
    svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M6 6l12 12M18 6 6 18' })));

/** False for a click that asks for a new tab. */
export const isPlain = (event: MouseEvent): boolean => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0);

/** A few words that lead to another page of the site. */
export const pageLink = (router: Router, route: Route, words: string): HTMLElement =>
  h('a', { href: router.address(route), onclick: (event: MouseEvent) => {
    if (!isPlain(event)) return;
    event.preventDefault();
    router.open(route);
  } }, words);

/** The button that starts things, and the way to learn the game next to it. */
export const startRow = (start: HTMLElement, onTeach: () => void): HTMLElement =>
  h('div', { class: 'start-row' }, h('button', { type: 'button', class: 'button second', onclick: onTeach }, 'How to play'), start);

/** Somewhere to type a name. Nothing here is a login, whatever the browser thinks. */
export const nameField = ({ value, label, placeholder = label, onInput, onEnter = (input) => input.blur() }: {
  value: string; label: string; placeholder?: string; onInput: (name: string) => void; onEnter?: (input: HTMLInputElement) => void;
}): HTMLInputElement => {
  const input = h('input', {
    type: 'text', value, placeholder, 'aria-label': label, maxlength: LONGEST_NAME,
    autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'data-1p-ignore': true, 'data-lpignore': true,
    oninput: () => onInput(input.value),
    onkeydown: (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      // On to whatever is next, and never straight into the game.
      event.preventDefault();
      onEnter(input);
    },
  });
  return input;
};

export interface ChoiceOptions<T> {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly T[];
  title: (option: T) => string;
  selected: T;
  onPick: (option: T) => void;
  /** As small as its options, instead of filling the width. */
  isCompact?: boolean;
}

let groups = 0;

/** A few choices side by side. The highlight slides to the one that's picked. */
export function choiceRow<T>({ label, options, title, selected, onPick, isCompact = false }: ChoiceOptions<T>): HTMLElement {
  const name = `choice-${(groups += 1)}`;
  const highlight = h('i', { class: 'highlight', 'aria-hidden': 'true' });
  const row = h('div', { class: isCompact ? 'choices compact' : 'choices', role: 'radiogroup', 'aria-label': label }, highlight);
  const slide = () => {
    const picked = row.querySelector('label:has(:checked)');
    if (!(picked instanceof HTMLElement) || picked.offsetWidth === 0) return;
    setVars(highlight, { '--x': `${picked.offsetLeft}px`, '--w': `${picked.offsetWidth}px` });
    // It starts out in the right place, and only slides after that.
    if (!highlight.classList.contains('placed')) requestAnimationFrame(() => highlight.classList.add('placed'));
  };
  row.append(...options.map((option) => h('label', {},
    h('input', {
      type: 'radio', name, class: 'sr', checked: option === selected,
      onchange: () => {
        slide();
        onPick(option);
      },
    }),
    h('span', {}, title(option)))));
  // Also places it the first time, once the row has a size.
  new ResizeObserver(slide).observe(row);
  return row;
}

/** How long the hidden word is, for the games that have one. */
export const lettersRow = (selected: WordLength, onPick: (letters: WordLength) => void): HTMLElement =>
  h('div', { class: 'count letters-row' }, h('b', {}, 'Letters'), choiceRow({ label: 'How many letters', options: WORD_LENGTHS, title: String, selected, onPick, isCompact: true }));

/** A few words about what just happened. The space is always kept, so nothing jumps. */
export class NoticeLine {
  readonly el = h('div', { class: 'notice', role: 'status' });
  private shown: Notice | null = null;
  private hiding: ReturnType<typeof setTimeout> | undefined;

  /** `resting` is what the line says when there's nothing new. */
  constructor(private resting: () => { text: string; isStrong?: boolean } = () => ({ text: '' })) {}

  update(notice: Notice | null): void {
    if (notice && notice !== this.shown) {
      this.shown = notice;
      clearTimeout(this.hiding);
      this.hiding = setTimeout(() => {
        this.hiding = undefined;
        this.rest();
      }, 1500);
      this.write(notice.text, notice.tone);
      move(this.el.firstElementChild!, [{ opacity: 0, scale: 0.7 }, {}], spring('quick'));
    } else if (this.hiding === undefined) {
      this.rest();
    }
  }

  private rest(): void {
    const { text, isStrong } = this.resting();
    this.write(text, isStrong ? 'strong' : 'plain');
  }

  private write(text: string, tone: string): void {
    if (this.el.textContent === text && this.el.firstElementChild?.className === tone) return;
    this.el.replaceChildren(h('span', { class: tone }, text));
  }
}
