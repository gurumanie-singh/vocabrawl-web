import dmSerif from '../notices/dm-serif-display.txt?url';
import nunito from '../notices/nunito.txt?url';
import words from '../notices/words.txt?url';
import type { Router } from '../router.ts';
import { APP_STORE_LINK, CONTACT } from '../site.ts';
import { closeButton, pageLink } from '../ui/controls.ts';
import { h } from '../ui/dom.ts';
import type { Screen } from './screen.ts';

/** What this is, how to get in touch, and the notices that the authors of its parts ask to be shown. */
export class AboutScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;

  constructor(private readonly router: Router) {
    this.el = this.top = h('main', { class: 'page' },
      closeButton(() => router.close()),
      h('div', { class: 'column' },
        h('section', {},
          h('h1', { class: 'display', tabindex: -1 }, 'About'),
          h('p', {}, 'Vocabrawl is eight quick word games. Brawl picks three of them at random. Play with friends, each on your own phone or computer, share one screen, or take on bots that keep up with you.'),
          APP_STORE_LINK && h('p', {}, 'There’s an ', h('a', { href: APP_STORE_LINK }, 'iPhone app'), ' too, for playing without internet.')),
        h('section', {},
          h('h2', {}, 'Privacy'),
          h('p', {}, 'There’s no account, no ads and no tracking. The ', pageLink(router, 'privacy', 'privacy policy'), ' says what happens to what you type and play.')),
        h('section', {},
          h('h2', {}, 'Words'),
          h('p', {}, 'The dictionary is built from SCOWL (Spell Checker Oriented Word Lists), collected by Kevin Atkinson. The definitions in Blitz were written for Vocabrawl.'),
          notice('Word list notice', words)),
        h('section', {},
          h('h2', {}, 'Typefaces'),
          h('p', {}, 'Names and headlines are set in DM Serif Display, by Colophon Foundry and Frank Grießhammer. Everything else is Nunito, by Vernon Adams, Cyreal and Jacques Le Bailly.'),
          notice('DM Serif Display notice', dmSerif), notice('Nunito notice', nunito)),
        h('section', {},
          h('h2', {}, 'Contact'),
          h('p', {}, 'Is a word missing, or something not working? Write to ', h('a', { href: `mailto:${CONTACT}?subject=Vocabrawl` }, CONTACT), '.'))));
  }

  key(key: string): boolean {
    if (key !== 'Escape') return false;
    this.router.close();
    return true;
  }
}

/** Long, so it's only fetched when somebody opens it. */
function notice(title: string, address: string): HTMLElement {
  const text = h('pre', {}, 'Loading');
  let isLoaded = false;
  return h('details', {
    ontoggle: async () => {
      if (isLoaded) return;
      try {
        const answer = await fetch(address);
        if (!answer.ok) throw new Error(String(answer.status));
        text.textContent = await answer.text();
        isLoaded = true;
      } catch {
        text.textContent = 'This didn’t load. Close it and open it again to retry.';
      }
    },
  }, h('summary', {}, title), text);
}
