# Vocabrawl on the web

**Play it at [vocabrawl.forfriendsake.com](https://vocabrawl.forfriendsake.com)**

The word games of the Vocabrawl iPhone app, in the browser. Send your friends a link and play them online, share one screen, or take on bots that keep up with you. There's nothing to install and no account.

![Vocabrawl. Eight quick word games.](public/og.png)

| Game | What you do |
|---|---|
| Crack | Find the hidden word in six guesses |
| Duel | Take turns at one hidden word |
| Scramble | Unjumble as many words as you can |
| Grid | Slide through touching letters to make words |
| Ladder | Get to the last word, one letter at a time |
| Fuse | Use the letters in a word before the fuse burns out |
| Blitz | Pick the word that fits the meaning |
| Flock | Sort sixteen words into four groups |

The hidden word in Crack and Duel has four, five or six letters, as you like. Brawl plays three of the games in a row. **How to play**, next to Play, teaches each one in under a minute.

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
| `src/online/` | Rooms that friends join from their own screens |
| `src/play/` | What typing, tapping and dragging do in each game |
| `src/lessons/` | How to play: what the coach says, and what happens on the board. `lessons.json` is the same file as in the app |
| `src/store/` | Results and choices, kept in the browser |
| `src/ui/` | Tiles, keyboard, drawings and movement |
| `src/screens/` | The pages, with one board per game in `boards/` |
| `src/text.ts` | The wording |
| `src/site.ts` | The address, and the title and description of every page |
| `src/privacy.ts` | The privacy policy, for the site and the iPhone app. The App Store links to its page |

Everything up to `src/lessons/` knows nothing about the page, so the rules, whole matches and every lesson can be tested without a browser. `tests/pretend.ts` even has a pretend network, with slow connections and people who vanish.

## Playing online

Nobody runs a server for this. One of the players' pages runs the room: it deals the puzzles, judges the moves and tells the others. If that page goes away, the next in line carries on from the last thing everyone was told.

The pages talk through a [Firebase Realtime Database](https://firebase.google.com/docs/database), in the project named in `src/online/servers.ts`. Each player writes one entry, with the last thing they said, and hears about everyone else's. `src/online/messages.ts` says what they tell each other, and checks everything that arrives.

`database.rules.json` decides who may read and write what: knowing a room's code lets you in, and you can only speak for yourself. Changing that file changes nothing by itself. Paste it into the project's [rules](https://console.firebase.google.com/project/vocabrawl-71b20/database/vocabrawl-71b20-default-rtdb/rules) and press Publish.

Links and codes work for 24 hours. A link says when its room was opened, so an old one is told apart from a mistyped one, also when its code has been used again since. Rooms from before yesterday are cleared away whenever somebody opens a new one. Players sign in anonymously, without noticing, and Firebase forgets them after 30 days.

## The same as the app

A number deals the same puzzle here and on the iPhone, and bots with the same strength play it the same way. `tests/app.json` was written by the app's own code, and `tests/same-as-app.test.ts` compares. If the app's rules, word lists or lessons change, change them here too.

Friends with the app join each other's rooms over the same Wi-Fi, and friends here over the internet, so the two can't play each other yet. A room works the same way on both sides, down to who takes over when somebody leaves, so that could be added to the app later.

## The App Store

`APP_STORE_ID` in `src/site.ts` is the number in the app's App Store link. The site links to the app with it, and Safari on an iPhone offers to open it, except in a friend's room, which the app can't join.

## Keeping it safe

The published pages can only load their own files. They can't run scripts from anywhere else, send anything to anyone but Firebase, or turn text into HTML. That policy is in `vite.config.ts`. The dev server doesn't apply it, so try new features with `npm run build && npm run preview` too.

The deploy only runs actions pinned to an exact commit, and each job gets only the rights it needs. `tests/site.test.ts` fails if any of this is loosened. To report a problem, see [SECURITY.md](SECURITY.md).

## Credits

The dictionary is built from [SCOWL](http://wordlist.aspell.net), collected by Kevin Atkinson. The lettering is [DM Serif Display](https://fonts.google.com/specimen/DM+Serif+Display) and [Nunito](https://fonts.google.com/specimen/Nunito), under the SIL Open Font License. The notices are in `src/notices/`.
