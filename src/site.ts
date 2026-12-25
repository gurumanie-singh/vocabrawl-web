// The address of the site, and what each of its pages is called. Used by the build too, which writes
// a real page for every address, so links, bookmarks and search engines all work.

import { type Choice, CHOICES, detail, TITLE } from './text.ts';

export const SITE = 'https://vocabrawl.forfriendsake.com/';
export const CONTACT = 'support@forfriendsake.com';

/**
 * The number in the app's App Store link, such as 1234567890. Once it's here, the site links to the
 * app, and Safari on an iPhone offers to open it.
 */
export const APP_STORE_ID = '';
export const APP_STORE_LINK = APP_STORE_ID && `https://apps.apple.com/app/id${APP_STORE_ID}`;

export type Route = 'home' | Choice | 'you' | 'about';
export const ROUTES: readonly Route[] = ['home', ...CHOICES, 'you', 'about'];

export const isChoice = (route: Route): route is Choice => (CHOICES as readonly Route[]).includes(route);

/** What the browser's tab and search engines call a page. */
export function pageTitle(route: Route): string {
  if (route === 'home') return 'Vocabrawl: quick word games';
  return `${isChoice(route) ? TITLE[route] : route === 'you' ? 'Your results' : 'About'} | Vocabrawl`;
}

export function pageDescription(route: Route): string {
  if (route === 'home') return 'Seven quick word games to play against bots, or with friends on the same screen. Free, with no account.';
  if (route === 'you') return 'How you’re doing in each game.';
  if (route === 'about') return 'What Vocabrawl is, what it remembers, and who to thank for the words.';
  return `${detail(route)} Play it in your browser.`;
}
