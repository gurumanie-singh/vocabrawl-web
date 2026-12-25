# Security

Found a way to misuse Vocabrawl? Please [report it privately](https://github.com/gurumanie-singh/vocabrawl-web/security/advisories/new) instead of opening an issue.

The site is a set of static files. There is no account, no cookie and no tracking, and results stay in your own browser.

Online rooms go through a Firebase database. The key in `src/online/servers.ts` isn't a secret: it only says which project to use. What anyone can do there is decided by `database.rules.json`. Whoever knows a room's code can come in, so codes are random and rooms can't be listed. Everything that arrives from another player is checked before it's used, and only ever shown as text.
