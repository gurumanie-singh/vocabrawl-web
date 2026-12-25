import { MARK_COLORS, MARKS } from '../../match/players.ts';
import type { Room } from '../../match/room.ts';
import { closeButton } from '../../ui/controls.ts';
import { h } from '../../ui/dom.ts';
import { edge } from '../../ui/theme.ts';
import type { View } from '../match.ts';

/** One screen, several people: who plays next. */
export class HandoffView implements View {
  readonly el: HTMLElement;
  readonly top: Element;

  constructor(room: Room, onLeave: () => void, onReady: () => void) {
    const { name, mark } = room.seat(room.playerHere);
    this.el = this.top = h('div', { class: 'handoff', 'data-tone': mark % MARK_COLORS }, edge(), edge('bottom'),
      h('div', { class: 'above' }, closeButton(onLeave)),
      h('div', { class: 'number display', 'aria-hidden': 'true' }, h('span', { class: 'at-3', 'data-glyph': MARKS[mark] }, MARKS[mark])),
      h('div', { class: 'words' },
        h('b', {}, 'Next up'), h('h1', { class: 'display', tabindex: -1 }, name), h('p', {}, 'Everyone gets the same puzzle, so no peeking.'),
        h('button', { type: 'button', class: 'button', onclick: onReady }, `I’m ${name}`)));
  }
}
