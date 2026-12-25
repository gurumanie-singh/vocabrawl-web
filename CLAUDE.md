# Vocabrawl on the web

Read `DESIGN.md` before changing anything a player sees, and `README.md` for where things are.

- The rules, words and bots match the iPhone app. `tests/same-as-app.test.ts` checks that against data the app wrote. Change both or neither.
- `npm test` and `npm run build` have to pass. Pushing to `main` publishes the site.
- Try changes with the published rules on: `npm run build && npm run preview`. The dev server is more forgiving.
- Look at every change on a phone (390 by 664), a phone on its side, a tablet and a laptop, in light and dark.
- Everything has to work by touch, by mouse and from the keyboard alone.
- The published pages may only use their own files, and never turn text into HTML. If `tests/site.test.ts` fails, change the code, not the rule.
- `Room` never starts timers. `tick()` moves it forward, so tests can play whole matches.
- Wording lives in `src/text.ts` and matches the app. It's short and plain.
- What's saved in the browser has to keep loading. `repaired()` in `src/store/record.ts` takes in anything old or damaged.
- No frameworks and no runtime dependencies.
