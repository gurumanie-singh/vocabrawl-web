import { CODE_LENGTH } from '../online/code.ts';
import type { Router } from '../router.ts';
import { APP_STORE_LINK, type Route } from '../site.ts';
import { record } from '../store/record.ts';
import { type Choice, CHOICES, RULE, TITLE } from '../text.ts';
import { Art } from '../ui/art.ts';
import { h, setVars } from '../ui/dom.ts';
import { isStill } from '../ui/motion.ts';
import { avatar } from '../ui/players.ts';
import type { Screen } from './screen.ts';

/** Every game, as a wall of tiles. */
export class HomeScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;
  private readonly drawings = new Map<Choice, Art>();
  private stirring: ReturnType<typeof setInterval> | undefined;

  /** `from` is the page being closed, so its tile can take its place. The tiles only drop in on a first visit. */
  constructor(private readonly router: Router, from: Route | null) {
    this.el = this.top = h('main', { class: from ? 'home' : 'home landing' },
      h('header', {},
        h('div', {}, h('h1', { class: 'display' }, 'Vocabrawl'), h('p', {}, 'Quick word games with friends or bots')),
        h('a', { class: 'you', href: router.address('you'), 'aria-label': 'Your results and settings', onclick: this.opens('you') }, avatar(record().mark))),
      h('nav', { class: 'tiles', 'aria-label': 'Games' }, ...CHOICES.map((choice, order) => this.tile(choice, order, choice === from)), this.joinTile()),
      h('footer', {},
        h('a', { href: router.address('about'), onclick: this.opens('about') }, 'About'),
        APP_STORE_LINK && h('a', { href: APP_STORE_LINK }, 'Get the iPhone app')));
  }

  private tile(choice: Choice, order: number, isClosing: boolean): HTMLElement {
    const art = new Art(choice);
    this.drawings.set(choice, art);
    const tile = h('a', {
      class: isClosing ? 'game-tile morphing' : 'game-tile', 'data-game': choice, href: this.router.address(choice),
      // The drawings show how a game works, so pointing at one plays it.
      onpointerenter: (event: PointerEvent) => event.pointerType === 'mouse' && art.play(),
      onclick: (event: MouseEvent) => {
        if (!isPlain(event)) return;
        for (const other of this.el.querySelectorAll('.morphing')) other.classList.remove('morphing');
        tile.classList.add('morphing');
        this.opens(choice)(event);
      },
    }, h('span', { class: 'art-box' }, art.el), h('span', { class: 'name display' }, TITLE[choice]), h('span', { class: 'rule' }, RULE[choice]));
    setVars(tile, { '--order': order });
    return tile;
  }

  /** The way into a friend's room. Not a game, so it isn't a solid tile. */
  private joinTile(): HTMLElement {
    const tile = h('a', { class: 'join-tile', href: this.router.address('room'), onclick: this.opens('room') },
      h('span', { class: 'places', 'aria-hidden': 'true' }, ...Array.from({ length: CODE_LENGTH }, () => h('i'))),
      h('span', { class: 'name display' }, 'Join a room'), h('span', { class: 'rule' }, 'Type the code from a friend’s screen'));
    setVars(tile, { '--order': CHOICES.length });
    return tile;
  }

  /** Opens a page here, unless the click asks for a new tab. */
  private readonly opens = (route: Route) => (event: MouseEvent): void => {
    if (!isPlain(event)) return;
    event.preventDefault();
    this.router.open(route);
  };

  /** Every few seconds, one of the drawings moves. */
  shown(): void {
    let last: Art | undefined;
    this.stirring = setInterval(() => {
      if (isStill() || document.hidden) return;
      const others = [...this.drawings.values()].filter((art) => art !== last);
      last = others[Math.floor(Math.random() * others.length)];
      last?.play();
    }, 3600);
  }

  close(): void {
    clearInterval(this.stirring);
  }
}

const isPlain = (event: MouseEvent): boolean => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button > 0);
