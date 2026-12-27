import { type Piece, PRIVACY, SUMMARY } from '../privacy.ts';
import type { Router } from '../router.ts';
import { closeButton } from '../ui/controls.ts';
import { h } from '../ui/dom.ts';
import type { Screen } from './screen.ts';

/** The privacy policy, for the site and the iPhone app. */
export class PrivacyScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;

  constructor(private readonly router: Router) {
    this.el = this.top = h('main', { class: 'page' },
      closeButton(() => router.close()),
      h('div', { class: 'column' },
        h('section', {}, h('h1', { class: 'display', tabindex: -1 }, 'Privacy'), h('p', {}, SUMMARY)),
        ...PRIVACY.map(({ title, text }) => h('section', {}, h('h2', {}, title), ...text.map((line) => h('p', {}, ...line.map(written)))))));
  }

  key(key: string): boolean {
    if (key !== 'Escape') return false;
    this.router.close();
    return true;
  }
}

const written = (piece: Piece): Node | string => (typeof piece === 'string' ? piece : h('a', { href: piece[1] }, piece[0]));
