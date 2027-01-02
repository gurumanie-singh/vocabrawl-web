// The address of the site, and what each of its pages is called. Used by the build too, which writes
// a real page for every address, so links, bookmarks and search engines all work.

import { type Choice, CHOICES, detail, TITLE } from './text.ts';

export const SITE = 'https://vocabrawl.forfriendsake.com/';
export const CONTACT = 'support@forfriendsake.com';

/**
 * The number in the app's App Store link. Without it the site doesn't mention the store. With it the
 * site links to the app, and Safari on an iPhone offers to open it.
 */
export const APP_STORE_ID = '6781948877';
export const APP_STORE_LINK = APP_STORE_ID && `https://apps.apple.com/app/id${APP_STORE_ID}`;

export type Route = 'home' | Choice | 'room' | 'you' | 'about' | 'privacy';
export const ROUTES: readonly Route[] = ['home', ...CHOICES, 'room', 'you', 'about', 'privacy'];
/** Pages that mean nothing to a search engine. */
export const PRIVATE: readonly Route[] = ['room', 'you'];

export const isChoice = (route: Route): route is Choice => (CHOICES as readonly Route[]).includes(route);

/** What the browser's tab and search engines call a page. */
export function pageTitle(route: Route): string {
  if (route === 'home') return 'Vocabrawl: quick word games';
  return `${isChoice(route) ? TITLE[route] : { room: 'Join the game', you: 'Your results', about: 'About', privacy: 'Privacy policy' }[route]} | Vocabrawl`;
}

export function pageDescription(route: Route): string {
  if (route === 'home') return 'Eight quick word games to play with friends online, or against bots. Free, with no account.';
  if (route === 'room') return 'A friend has a room open and is waiting for you. Quick word games in your browser, with no account.';
  if (route === 'you') return 'How you’re doing in each game.';
  if (route === 'about') return 'What Vocabrawl is, how to get in touch, and who to thank for the words.';
  if (route === 'privacy') return 'What happens to what you type and play, in the iPhone app and on the website.';
  return `${detail(route)} Play it in your browser.`;
}
