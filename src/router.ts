import { findTicket, type Ticket, ticketText } from './online/code.ts';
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
  /** True from taking away what was on top until the browser has followed. */
  private isStepping = false;

  /** `show` draws a page. It's also called when Back is pressed during a match, which leaves it. */
  constructor(private readonly show: (route: Route) => void) {
    const { root = './' } = document.documentElement.dataset;
    this.root = import.meta.env.DEV ? '/' : new URL(root, location.href).pathname;
    addEventListener('popstate', () => {
      const { onUncover, isStepping } = this;
      this.onUncover = null;
      this.isStepping = false;
      if (onUncover) onUncover();
      // What was on top has already gone.
      else if (!isStepping) this.show(this.current);
    });
  }

  get current(): Route {
    const name = location.pathname.slice(this.root.length).replace(/\/.*$/, '');
    return ROUTES.find((route) => route === name) ?? 'home';
  }

  /** What's in the address to get into a room, if anything. */
  get ticket(): Ticket | null {
    return this.current === 'room' ? findTicket(location.hash) : null;
  }

  /** True when the player typed the code in the address, instead of opening a link. */
  get isTyped(): boolean {
    return (history.state as { isTyped?: boolean } | null)?.isTyped === true;
  }

  address(route: Route): string {
    return route === 'home' ? this.root : `${this.root}${route}/`;
  }

  /** What friends open to get into a room. */
  link(ticket: Ticket): string {
    return new URL(`${this.address('room')}#${ticketText(ticket)}`, location.href).href;
  }

  /** Opens a page on top of this one. */
  open(route: Route): void {
    history.pushState({ below: this.current }, '', this.address(route));
    this.show(route);
  }

  /** Puts a room in the address: on top of this page, or in place of it when it's the one for typing codes. */
  enterRoom(ticket: Ticket, isTyped = false): void {
    if (this.current === 'room') history.replaceState({ ...history.state, isTyped }, '', this.link(ticket));
    else history.pushState({ below: this.current }, '', this.link(ticket));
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

  /** Takes it away at once, and then the step. Otherwise it would hide a match that has started, if the browser took its time. */
  uncover(): void {
    const uncover = this.onUncover;
    if (!uncover) return;
    this.onUncover = null;
    this.isStepping = true;
    uncover();
    history.back();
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
