import { MARK_COLORS, MARKS, type Seat } from '../match/players.ts';
import { LEFT, listed } from '../text.ts';
import { h } from './dom.ts';
import { isStill, move, spring } from './motion.ts';

/** Says who has just left, at the top of the screen, while the game goes on. */
export class DepartureNotice {
  /** Always on the page, or screen readers would miss it. */
  readonly el = h('div', { class: 'departures', role: 'status' });
  private told = 0;
  /** Two can leave at almost the same moment. */
  private shown: Seat[] = [];
  private hiding: ReturnType<typeof setTimeout> | undefined;

  update(departures: readonly Seat[]): void {
    if (departures.length === this.told) return;
    this.shown.push(...departures.slice(this.told));
    this.told = departures.length;
    clearTimeout(this.hiding);
    this.hiding = setTimeout(() => this.hide(), 4000);
    const { mark } = this.shown.at(-1)!;
    // In the colour of whoever it was. A long name is cut short, but never what happened.
    const label = h('p', { 'data-tone': mark % MARK_COLORS },
      h('span', { class: 'display', 'aria-hidden': 'true' }, this.shown.map((other) => MARKS[other.mark]).join(' ')),
      h('b', {}, `${listed(this.shown.map(({ name }) => name))} `), h('b', {}, LEFT));
    this.el.replaceChildren(label);
    move(label, [{ opacity: 0, translate: '0 -56px' }, {}], spring('settle'));
  }

  private hide(): void {
    this.shown = [];
    const label = this.el.firstElementChild;
    if (!label) return;
    if (isStill()) return label.remove();
    label.animate([{}, { opacity: 0, translate: '0 -56px' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }).finished
      .then(() => label.remove(), () => label.remove());
  }

  /** Takes it away at once. */
  clear(): void {
    clearTimeout(this.hiding);
    this.shown = [];
    this.el.replaceChildren();
  }
}
