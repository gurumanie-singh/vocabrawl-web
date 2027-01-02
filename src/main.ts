import './styles/base.css';
import './styles/tiles.css';
import './styles/home.css';
import './styles/setup.css';
import './styles/play.css';
import './styles/keyboard.css';
import './styles/scores.css';
import './styles/room.css';
import './styles/lesson.css';
import './styles/pages.css';
import type { Room } from './match/room.ts';
import { forgetRoom } from './online/enter.ts';
import type { OnlineRoom } from './online/room.ts';
import { Router } from './router.ts';
import { AboutScreen } from './screens/about.ts';
import { CodeScreen } from './screens/code.ts';
import { HomeScreen } from './screens/home.ts';
import { InvitationScreen } from './screens/invitation.ts';
import { LessonScreen } from './screens/lesson.ts';
import { MatchScreen } from './screens/match.ts';
import { PrivacyScreen } from './screens/privacy.ts';
import type { Screen } from './screens/screen.ts';
import { SetupScreen } from './screens/setup.ts';
import { YouScreen } from './screens/you.ts';
import { isChoice, pageTitle, type Route } from './site.ts';
import { forget } from './store/record.ts';
import type { Choice } from './text.ts';
import { arrive, morph } from './ui/motion.ts';
import { tintBrowser } from './ui/theme.ts';
import { loadBank } from './words/load.ts';

const stage = document.querySelector('#app')!;
let screen: Screen | undefined;
/** On top of the screen, which carries on underneath. */
let lesson: LessonScreen | undefined;
/** The page the address stands for. A match is played on top of its setup page. */
let page: Route | null = null;
let homeScroll = 0;

const router = new Router(open);

function open(route: Route): void {
  const from = page;
  page = route;
  document.title = pageTitle(route);
  show(make(route, from), route === 'home' ? homeScroll : 0);
}

function make(route: Route, from: Route | null): Screen {
  const close = () => router.close();
  if (isChoice(route)) return new SetupScreen(route, { close, start: startMatch, open: enterRoom, teach });
  if (route === 'room') {
    const { ticket, isTyped } = router;
    if (ticket) return new InvitationScreen(ticket, isTyped, { close, home: () => router.goHome(), retype: () => router.leaveCode(), enter: enterRoom, onView, teach });
    return new CodeScreen(close, (typed) => {
      router.enterRoom(typed, true);
      open('room');
    });
  }
  if (route === 'you') return new YouScreen(router, tint);
  if (route === 'about') return new AboutScreen(router);
  if (route === 'privacy') return new PrivacyScreen(router);
  return new HomeScreen(router, from);
}

function startMatch(room: Room): void {
  router.enterMatch();
  show(new MatchScreen(room, { leave: () => router.leaveMatch(), done: () => router.goHome(), onView, onTop: tint }));
}

/** A room has an address of its own, so a reload goes back into it. */
function enterRoom(room: OnlineRoom): void {
  router.enterRoom(room.ticket);
  page = 'room';
  document.title = pageTitle(page);
  const leave = (go: () => void) => () => {
    forgetRoom();
    go();
  };
  show(new MatchScreen(room, {
    leave: leave(() => router.close()), done: leave(() => router.goHome()), onView, onTop: tint,
    link: router.link(room.ticket), again: () => open('room'), retype: () => router.leaveCode(), teach,
  }));
}

function teach(choice: Choice): void {
  if (lesson) return;
  const from = document.activeElement;
  const next = lesson = new LessonScreen(choice, () => router.uncover());
  router.cover(() => {
    next.close();
    lesson = undefined;
    tint();
    if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true });
  });
  next.shown();
  tint();
}

function show(next: Screen, scroll = 0): void {
  const last = screen;
  if (last instanceof HomeScreen) homeScroll = scrollY;
  screen = next;
  const change = () => {
    last?.close?.();
    // Something else may have been opened before this got its turn.
    if (screen !== next) return;
    stage.replaceChildren(next.el);
    if (last) arrive(next.el);
    scrollTo(0, scroll);
    next.shown?.();
    tint();
    if (last) focus(next.el);
  };
  if (last && hasFace(last) && hasFace(next)) morph(change);
  else change();
}

/** A tile that was pressed, the page it opens, and the countdown all have one. */
const hasFace = ({ el }: Screen): boolean => el.querySelector('.morphing, .banner, .countdown') !== null;

/** A different part of a match is showing. */
function onView(): void {
  if (!screen?.el.isConnected) return;
  // Friends may start while somebody is still learning.
  router.uncover();
  scrollTo(0, 0);
  tint();
  focus(screen.el);
}

/** Tells screen readers where they are, and takes the keyboard off whatever was there before. */
function focus(el: HTMLElement): void {
  const heading = el.querySelector<HTMLElement>('.morphing, h1[tabindex]');
  if (heading) heading.focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur();
}

function tint(): void {
  const on = lesson ?? screen;
  if (on) tintBrowser(on.top);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', tint);

addEventListener('storage', (event) => forget(event.key));

document.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = typedKey(event);
  const target = event.target instanceof Element ? event.target : document.body;
  if (key !== 'Escape') {
    // Someone typing a name, or a control that has the keyboard's attention.
    if (target.closest('input[type="text"]')) return;
    if (/^(Enter| |Arrow.*)$/.test(key) && target.closest(key === 'Enter' ? 'button, a, summary' : 'button, a, input, summary')) return;
    if (event.repeat && key !== 'Backspace') return;
  }
  if ((lesson ?? screen)?.key?.(key)) event.preventDefault();
});

/** With a keyboard that's set to another alphabet, a key still has a place, and that place has a Latin letter. */
function typedKey({ key, code }: KeyboardEvent): string {
  const isForeign = key === 'Process' || key === 'Unidentified' || (key.length === 1 && key > '~');
  return (isForeign && /^Key([A-Z])$/.exec(code)?.[1]) || key;
}

// The address changes without loading a page, and the icon would be looked for in the wrong folder.
for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel*="icon"], link[rel="manifest"]')) link.setAttribute('href', link.href);

open(router.current);
// The words are fetched once the page is up, so they're there before anyone picks a game.
const later = window.requestIdleCallback ?? ((action: () => void) => setTimeout(action, 400));
later(() => void loadBank().catch(() => {}));
