# How Vocabrawl looks and moves

The site and the iPhone app should feel like one thing. The app came first, so when they disagree, the app is right.

## Rules

- **Everything you can press is a tile.** A flat colour, a slightly thicker lower edge, and it sinks when pressed. The edge is the only shadow there is.
- **The colours come from the icon.** Mustard, sage and coral, split by thick black lines, on cream or near-black. Each game owns one of them, and it fills the screen on the way into that game.
- **Two voices.** DM Serif Display for names and headlines. Nunito for letters, numbers and everything else. Only the keys speak with the device's own voice, because they should feel like its own keyboard.
- **Letters say what they mean without colour.** In the right place, a tile sits square. In the wrong place, it's crooked. Not in the word, it's hollow.
- **Players are punctuation marks.** Bots are named after theirs, and nobody shares a colour.
- **The board is the biggest thing on the screen while you play.** Players on top, news in one line that never moves anything, controls at the bottom.
- **The way out is always in the top left corner.**
- **Say it once.** One rule per game, one button that starts it. Anyone who wants to know more presses How to play, right next to it.

## How things move

Tiles have weight: they drop, settle and lock. The springs in `src/styles/base.css` are the app's, worked out as CSS curves.

- **A tile grows into the page it opens**, and that page grows into the countdown. Only the coloured part takes part, so the rest of the page can be used at once.
- **Letters turn over one after another** and change colour when they're edge-on, so nothing gives the answer away early.
- **The small drawings explain the game.** They play when you point at them, and one of them moves now and then.
- **In a lesson, only what to press next moves.** It's dark, with a ring spreading from it, and everything else steps back.
- **For people who ask their device for less movement, nothing moves** and nothing is lost.

## Screens

| Where | Phone | Wide |
|---|---|---|
| Home | Brawl and the way into a friend's room on top, then the eight games in two columns | Four by three, or three by four on an upright tablet, with Brawl taking four and the way into a room underneath |
| Choosing | The game above, the choices below | Side by side |
| Playing | One column | The same column, bigger on big screens |
| On its side | The board on the left, everything else on the right. Home is five by three, with names and pictures only | |
| Waiting for friends | The game above, then the link, the players and Start | Side by side |
| Scores | The winner above, everyone below | Side by side |
| Learning | The coach on top, the board and its controls below | The same, on a card over the page |

Boards are sized by the space that's left, with container units, so they fit any window without scrolling.

## Decisions worth keeping

- **The keyboard is the phone's own, as far as thumbs can tell.** The same rows, the same distances and the same letters, across the whole width of the screen. A letter pops up over the finger and is typed when the finger lifts, so a near miss can slide onto the right key. The next finger to come down types the one before it, so nobody has to slow down. A touch in a gap goes to the nearest key, and right between two keys to the one that can still make a word. In the last row, where the space bar would be, is Enter, or what else a game needs. Tiles, buttons and answers still act when they're touched.
- **A game never goes deaf.** Typing out of turn shakes the line that says whose turn it is. If a page was asleep, or its clock jumped, the match catches up as soon as it's looked at again, and nothing stays pressed.
- **The clock stops while the page is hidden.** Nobody should lose to a phone call. Online it can't, because the others are playing on.
- **Bots play like people.** They think for as long as a person would, overlook things, and never find a word by magic. Matched ones know how good the player is at each game, from the points they make there, and slow down or hurry up a little during a race to keep it close.
- **In Flock, the words come to the group.** The four that belong together move into one row and turn into a bar with the reason on it. Misses are four small tiles that are knocked out one by one. The groups' colours go from the easiest, mustard, to the hardest.
- **Games are taught by playing them.** A lesson is the real board with puzzles picked for it. The coach says one thing at a time, then waits: nothing else can be pressed, no clock runs out, and nothing counts. Whatever the coach claims about points or words is checked in `tests/lessons.test.ts`.
- **Learning never costs anyone their place.** A lesson opens on top of the page, also in a room, and closes by itself when the match starts.
- **Games on a shared screen don't count as your results.** Nobody knows whose they'd be.
- **A link is a place to meet.** Whoever opens it first waits there, whoever comes late plays from the next round, and it still works after everyone has gone home, for 24 hours. After that it says that it has expired, and offers a new game instead.
- **Nobody has to stay for the others to keep playing.** If whoever opened the room leaves, the next in line runs it.
- **Nobody is left wondering.** When a player leaves, the others read who it was, at the top and in that player's colour, and play on. The last one gets a quiet screen that says everyone left, with one button home. Someone who only goes quiet is waited for first, because their phone may just be locked.
- **Leaving an online match asks first**, because it's the only thing here that spoils somebody else's game.
- **Colour runs to the edge of the glass.** Safari paints behind the clock in the colour of whatever is pinned to the top of the page, so coloured screens are pinned, and pages with a coloured top have a sliver of it (`edge` in `src/ui/theme.ts`).
- **Nothing sits under the camera or the home bar**, upright or sideways. `--above`, `--below` and `--beside` say how much room those take.
- **Leaving a match is one step back**, with the X, Escape or the browser's own button.
- **Every page is a real file**, so links, bookmarks and search engines work without any code.
- `public/og.png` is the picture people see when the site is shared: the icon's black lines across 1200 by 630, and the name.
