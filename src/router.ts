import { type Route, ROUTES } from './site.ts';

/**
 * Keeps the address and the page in step, so links, bookmarks and the Back button all work.
 *
 * Every page has an address of its own, such as `/crack/`. Where the site is only one file, as in a
 * preview, the page is named after a `#` instead.
 */
export class Router {
  private readonly root: string;
  private readonly isOneFile: boolean;

  /** `show` draws a page. It's also called when Back is pressed during a match, which leaves it. */
  constructor(private readonly show: (route: Route) => void) {
    const { root = './', pages } = document.documentElement.dataset;
    this.root = import.meta.env.DEV ? '/' : new URL(root, location.href).pathname;
    this.isOneFile = pages === 'one';
    addEventListener('popstate', () => this.show(this.current));
  }

  get current(): Route {
    const name = this.isOneFile ? location.hash.slice(1) : location.pathname.slice(this.root.length).replace(/\/.*$/, '');
    return ROUTES.find((route) => route === name) ?? 'home';
  }

  address(route: Route): string {
    if (this.isOneFile) return `#${route}`;
    return route === 'home' ? this.root : `${this.root}${route}/`;
  }

  /** Opens a page on top of this one. */
  open(route: Route): void {
    history.pushState({ below: this.current }, '', this.address(route));
    this.show(route);
  }

  /** Back to the page this one was opened from, or home when it was opened from somewhere else. */
  close(): void {
    if ((history.state as { below?: Route } | null)?.below) history.back();
    else this.goHome();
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
