import { load, save } from '../store/storage.ts';
import { h } from './dom.ts';

/** `auto` follows the device. */
export const APPEARANCES = ['auto', 'light', 'dark'] as const;
export type Appearance = (typeof APPEARANCES)[number];

// `public/theme.js` reads this as well, before anything is drawn.
const KEY = 'vocabrawl.theme';

export function appearance(): Appearance {
  const saved = load(KEY);
  return APPEARANCES.find((option) => option === saved) ?? 'auto';
}

export function setAppearance(chosen: Appearance): void {
  save(KEY, chosen);
  if (chosen === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = chosen;
}

/** Lets the edges of the browser take the colour of whatever is at the top of the page. Safari wants an `edge` instead. */
export function tintBrowser(top: Element): void {
  document.querySelector('meta[name="theme-color"]')!.setAttribute('content', getComputedStyle(top).backgroundColor);
}

/**
 * Since iOS 26, Safari paints behind the clock and its own buttons in the colour of whatever is pinned
 * to that edge of the page, unless it's as big as the page. So this is a sliver of its parent's colour.
 */
export const edge = (side: 'top' | 'bottom' = 'top'): HTMLElement => h('i', { class: `edge ${side}`, 'aria-hidden': 'true' });
