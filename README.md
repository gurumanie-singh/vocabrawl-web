# Vocabrawl on the web

**Play it at [vocabrawl.forfriendsake.com](https://vocabrawl.forfriendsake.com)**

The word games of the Vocabrawl iPhone app, in the browser. Play against bots that keep up with you, or share one screen with friends. There's nothing to install and no account.

![Vocabrawl. Seven quick word games.](public/og.png)

| Game | What you do |
|---|---|
| Crack | Find the hidden word in six guesses |
| Duel | Take turns at one hidden word |
| Scramble | Unjumble as many words as you can |
| Grid | Slide through touching letters to make words |
| Ladder | Get to the last word, one letter at a time |
| Fuse | Use the letters in a word before the fuse burns out |
| Blitz | Pick the word that fits the meaning |

Brawl plays three of them in a row.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev      # play it at localhost:5173
npm test         # check the rules, the bots, whole matches and what gets published
npm run build    # make the version that gets published
```

Every push to `main` is tested and published to GitHub Pages by `.github/workflows/deploy.yml`.

## Where things are

| Folder | What it does |
|---|---|
| `src/games/` | The rules of each game, and the random numbers that deal the puzzles |
| `src/bots/` | How bots think, and how good they are |
| `src/words/` | The dictionary and the puzzles. The same files as in the app |
| `src/match/` | Players, rounds, clocks and scores |
| `src/play/` | What typing, tapping and dragging do in each game |
| `src/store/` | Results and choices, kept in the browser |
| `src/ui/` | Tiles, keyboard, drawings and movement |
| `src/screens/` | The pages, with one board per game in `boards/` |
| `src/text.ts` | The wording |
| `src/site.ts` | The address, and the title and description of every page |

Nothing below `play/` in that list knows about the page, so the rules and whole matches can be tested without a browser.

## The same as the app

A number deals the same puzzle here and on the iPhone, and bots with the same strength play it the same way. `tests/app.json` was written by the app's own code, and `tests/same-as-app.test.ts` compares. If the app's rules or word lists change, change them here too.

The app can also be played online through Game Center. Browsers can't use that, so here it's bots and one screen.

## When the app is in the App Store

Put the number from its link in `APP_STORE_ID` in `src/site.ts`. The site then links to the app, and Safari on an iPhone offers to open it.

## Keeping it safe

The published pages can only load their own files. They can't run scripts from anywhere else, send anything out, or turn text into HTML. That policy is in `vite.config.ts`. The dev server doesn't apply it, so try new features with `npm run build && npm run preview` too.

The deploy only runs actions pinned to an exact commit, and each job gets only the rights it needs. `tests/site.test.ts` fails if any of this is loosened. To report a problem, see [SECURITY.md](SECURITY.md).

## Credits

The dictionary is built from [SCOWL](http://wordlist.aspell.net), collected by Kevin Atkinson. The lettering is [DM Serif Display](https://fonts.google.com/specimen/DM+Serif+Display) and [Nunito](https://fonts.google.com/specimen/Nunito), under the SIL Open Font License. The notices are in `src/notices/`.
