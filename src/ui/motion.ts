// How things move. Tiles have a little weight: they drop, settle and lock. The curves are in
// `base.css`, so the style sheet and the code share them.

const still = matchMedia('(prefers-reduced-motion: reduce)');

/** True for people who have asked their device for less movement. */
export const isStill = (): boolean => still.matches;

type Curve = 'settle' | 'quick' | 'drop';
const curves = new Map<Curve, { easing: string; duration: number }>();

/** One of the springs in `base.css`, for movements that start in code. */
export function spring(name: Curve): { easing: string; duration: number } {
  let curve = curves.get(name);
  if (!curve) {
    const style = getComputedStyle(document.documentElement);
    curve = { easing: style.getPropertyValue(`--${name}`).trim(), duration: parseFloat(style.getPropertyValue(`--${name}-time`)) };
    curves.set(name, curve);
  }
  return curve;
}

/** Plays a movement, or does nothing for people who asked for less. */
export function move(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  return isStill() ? null : element.animate(frames, options);
}

/** A refused word shakes its head. */
export const shake = (element: Element): void =>
  void move(element, [0, -9, 9, -6, 4, 0].map((x) => ({ translate: `${x}px 0` })), { duration: 320 });

/** Swaps one thing for the next in the same place: the old one leaves while the new one arrives. */
export function replace(old: HTMLElement | undefined, next: HTMLElement, parent: HTMLElement, from: string, to: string): void {
  if (old && !isStill()) {
    old.classList.add('leaving');
    old.animate([{}, { opacity: 0, translate: to }], { duration: 180, easing: 'ease-out', fill: 'forwards' }).finished
      .then(() => old.remove(), () => old.remove());
  } else {
    old?.remove();
  }
  parent.append(next);
  move(next, [{ opacity: 0, translate: from }, {}], spring('quick'));
}

/** Something new appears. */
export const arrive = (element: Element): void => void move(element, [{ opacity: 0 }, {}], { duration: 200, easing: 'ease-out' });

/**
 * Changes the page while its coloured face grows from one place to the other, where the browser can
 * do that. Only the face is held still meanwhile. Everything else can be used straight away.
 */
export function morph(change: () => void): void {
  if (!document.startViewTransition || isStill() || document.hidden) return change();
  document.startViewTransition(change);
}
