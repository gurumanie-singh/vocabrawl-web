// Whether anyone can see the page.
//
// Browsers say so themselves, but on an iPhone the news sometimes goes missing: after switching apps or
// unlocking the phone, a page can go on believing that it's hidden. A game that waited for that news
// would never start again. So touches, keys and drawn frames count as proof too.

let isAway = document.hidden;
let frames = 0;

/** False while the page is in the background. */
export const isSeen = (): boolean => !isAway || !document.hidden;

const seen = (): void => void (isAway = false);

/** A frame has been drawn, which browsers only do for pages that can be seen. One may still be on its way as the page goes. */
export function drawn(): void {
  frames += 1;
  if (frames > 10) seen();
}

document.addEventListener('visibilitychange', () => {
  isAway = document.hidden;
  frames = 0;
});

/** Things that only happen on a page somebody is looking at. */
export const SIGNS = ['pointerdown', 'touchstart', 'keydown', 'focus', 'pageshow', 'resume'] as const;
for (const sign of SIGNS) addEventListener(sign, seen, { capture: true, passive: true });
