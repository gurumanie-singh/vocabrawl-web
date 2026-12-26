import { findCode } from './online/code.ts';
import { type Route, ROUTES } from './site.ts';

/**
 * Keeps the address and the page in step, so links, bookmarks and the Back button all work.
 *
 * Every page has an address of its own, such as `/crack/`. A room's code comes after a `#`, which
 * browsers keep to themselves, so nobody else gets to see it.
 */
export class Router {
  private readonly root: string;
  private onUncover: (() => void) | null = null;

  /** `show` draws a page. It's also called when Back is pressed during a match, which leaves it. */
  constructor(private readonly show: (route: Route) => void) {
    const { root = './' } = document.documentElement.dataset;
    this.root = import.meta.env.DEV ? '/' : new URL(root, location.href).pathname;
    addEventListener('popstate', () => {
      const uncover = this.onUncover;
      this.onUncover = null;
      if (uncover) uncover();
      else this.show(this.current);
    });
  }

  get current(): Route {
    const name = location.pathname.slice(this.root.length).replace(/\/.*$/, '');
    return ROUTES.find((route) => route === name) ?? 'home';
  }

  /** The code of the room in the address, if there is one. */
  get code(): string | null {
    return this.current === 'room' ? findCode(location.hash) : null;
  }

  address(route: Route): string {
    return route === 'home' ? this.root : `${this.root}${route}/`;
  }

  /** What friends open to get into a room. */
  link(code: string): string {
    return new URL(`${this.address('room')}#${code}`, location.href).href;
  }

  /** Opens a page on top of this one. */
  open(route: Route): void {
    history.pushState({ below: this.current }, '', this.address(route));
    this.show(route);
  }

  /** Puts a room in the address: on top of this page, or in place of it when it's the one for typing codes. */
  enterRoom(code: string): void {
    if (this.current === 'room') history.replaceState(history.state, '', this.link(code));
    else history.pushState({ below: this.current }, '', this.link(code));
  }

  /** Takes a wrong code out of the address again. */
  leaveCode(): void {
    history.replaceState(history.state, '', this.address('room'));
    this.show('room');
  }

  /** Back to the page this one was opened from, or home when it was opened from somewhere else. */
  close(): void {
    const state = history.state as { below?: Route; isCovered?: boolean } | null;
    // A page that was reloaded with something on top of it is in the history twice.
    if (state?.below) history.go(state.isCovered ? -2 : -1);
    else this.goHome();
  }

  /** Adds a step for something on top of this page, so Back only takes that away. */
  cover(onUncover: () => void): void {
    this.onUncover = onUncover;
    history.pushState({ ...history.state, isCovered: true }, '');
  }

  uncover(): void {
    if (this.onUncover) history.back();
  }

  /** Adds a step for a match, so Back leaves the match and not the site. */
  enterMatch(): void {
    history.pushState({ isMatch: true }, '');
  }

  /** Back to the page the match was started from. */
  leaveMatch(): void {
    history.back();
  }

  /** Home, in place of this page. */
  goHome(): void {
    history.replaceState(null, '', this.address('home'));
    this.show('home');
  }
}
