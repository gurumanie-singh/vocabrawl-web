// What happens to what people type and play, in the iPhone app and on the site. The App Store and the app
// link to this, so the build also writes it out for browsers that don't run any code.

import { CONTACT } from './site.ts';

/** Some words, or a link: the words to press and where they lead. */
export type Piece = string | readonly [words: string, address: string];

export interface Passage {
  title: string;
  /** One line for each paragraph. */
  text: readonly (readonly Piece[])[];
}

/** Change this whenever what's below says something new. */
export const CHANGED = '27 December 2026';

export const SUMMARY = 'Vocabrawl has no accounts, no ads and no tracking, in the iPhone app or on this website. This is what happens to what you type and play.';

export const PRIVACY: readonly Passage[] = [
  {
    title: 'The iPhone app',
    text: [
      ['Your name, your mark, your results and your settings are kept on your phone, and in its backups if you make them. None of it is sent to us. It goes when you delete the app, and you can clear your results in your profile.'],
      ['Games against bots, and games on one phone, never leave it.'],
    ],
  },
  {
    title: 'Playing with others in the app',
    text: [
      ['On the same Wi-Fi, your phones talk to each other directly, which is why the app asks about your local network. While your room is open, other devices on that network can see that there is one, but not who’s in it.'],
      ['Online matches go through Apple’s Game Center, under ', ['Apple’s privacy policy', 'https://www.apple.com/legal/privacy/'], '.'],
      ['Either way, the others in your match see your name, your mark and how you’re doing, and in Duel and Fuse the words you play. If you haven’t typed a name, they see your Game Center nickname. We never get any of this, and the app doesn’t keep it after the match.'],
    ],
  },
  {
    title: 'This website',
    text: [
      ['Your name, your mark, your results and your last choices are kept in your browser. Clear the browser’s data for this site and they’re gone.'],
      ['When you play with friends online, everyone with the room’s link can see your name, your mark and how you’re doing in the game. That goes through Google’s Firebase, under a random number that says nothing about you. Rooms are cleared away once they’re a day old and somebody opens another, and the random number is deleted after 30 days.'],
      ['The site is hosted by GitHub, which ', ['keeps visitors’ IP addresses', 'https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection'], ' for security. ', ['Firebase does too', 'https://firebase.google.com/support/privacy'], ', for people who play online.'],
    ],
  },
  {
    title: 'Children',
    text: [
      ['Vocabrawl never asks for an age, an email address or anything else about you, and there’s no chat. The only thing others can read is the name you pick, so leave out your full name.'],
    ],
  },
  {
    title: 'Questions and changes',
    text: [
      ['To ask something, or to have something removed, write to ', [CONTACT, `mailto:${CONTACT}?subject=Privacy`], '.'],
      [`If this page changes, the new version will be here with a new date. It last changed on ${CHANGED}.`],
    ],
  },
];
