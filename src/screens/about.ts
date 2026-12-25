import dmSerif from '../notices/dm-serif-display.txt?url';
import nunito from '../notices/nunito.txt?url';
import words from '../notices/words.txt?url';
import type { Router } from '../router.ts';
import { APP_STORE_LINK, CONTACT } from '../site.ts';
import { closeButton } from '../ui/controls.ts';
import { h } from '../ui/dom.ts';
import type { Screen } from './screen.ts';

/** What this is, what it remembers, and the notices that the authors of its parts ask to be shown. */
export class AboutScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;

  constructor(private readonly router: Router) {
    this.el = this.top = h('main', { class: 'page' },
      closeButton(() => router.close()),
      h('div', { class: 'column' },
        h('section', {},
          h('h1', { class: 'display', tabindex: -1 }, 'About'),
          h('p', {}, 'Vocabrawl is seven quick word games. Brawl picks three of them at random. Play with friends, each on your own phone or computer, share one screen, or take on bots that keep up with you.'),
          APP_STORE_LINK && h('p', {}, 'The ', h('a', { href: APP_STORE_LINK }, 'iPhone app'), ' has the same games.')),
        h('section', {},
          h('h2', {}, 'Privacy'),
          h('p', {}, 'There’s no account, no ads and no tracking. Your results and your last choices are kept in this browser and never sent anywhere. Clear the browser’s data for this site and they’re gone.'),
          h('p', {}, 'When you play with friends online, everyone with the room’s link can see your name, your mark and how you’re doing in the game. That goes through Google’s Firebase, under a random number that says nothing about you. Rooms are cleared away once they’re a day old and somebody opens another.'),
          h('p', {}, 'The site is hosted by GitHub, which ', h('a', { href: 'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection' }, 'keeps visitors’ IP addresses'), ' for security. ', h('a', { href: 'https://firebase.google.com/support/privacy' }, 'Firebase does too'), ', for people who play online.')),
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
