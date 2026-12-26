# Vocabrawl on the web

Read `DESIGN.md` before changing anything a player sees, and `README.md` for where things are.

- The rules, words and bots match the iPhone app. `tests/same-as-app.test.ts` checks that against data the app wrote. Change both or neither.
- `npm test` and `npm run build` have to pass. Pushing to `main` publishes the site.
- Try changes with the published rules on: `npm run build && npm run preview`. The dev server is more forgiving.
- Look at every change on a phone (390 by 664), a phone on its side, a tablet and a laptop, in light and dark.
- Everything has to work by touch, by mouse and from the keyboard alone.
- The published pages may only use their own files, talk to nobody but the servers in `src/online/servers.ts`, and never turn text into HTML. If `tests/site.test.ts` fails, change the code, not the rule.
- Never trust what another player sends. `src/online/messages.ts` checks it.
- `Room` never starts timers. `tick()` moves it forward, so tests can play whole matches. That goes for `OnlineRoom` too, with the pretend network in `tests/pretend.ts`.
- Wording lives in `src/text.ts`, and for the lessons in `src/lessons/lessons.json`. It matches the app. It's short and plain.
- Lessons use the real boards. `seed` deals the puzzles that the steps talk about, so changing a lesson's words means finding another one. `tests/lessons.test.ts` says so if it doesn't fit.
- What's saved in the browser has to keep loading. `repaired()` in `src/store/record.ts` takes in anything old or damaged.
- No frameworks and no runtime dependencies.
