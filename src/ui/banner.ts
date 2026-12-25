import { type Choice, TITLE } from '../text.ts';
import { Art } from './art.ts';
import { closeButton } from './controls.ts';
import { h } from './dom.ts';
import { edge } from './theme.ts';

/** A game's tile, grown to the width of the screen. It's at the top of every page about that game. */
export const banner = (choice: Choice, text: string, onClose: () => void): HTMLElement =>
  h('section', { class: 'banner', 'data-game': choice },
    // The other two are more than one colour along the top.
    choice !== 'brawl' && choice !== 'duel' && edge(),
    h('div', { class: 'face' }, h('span', { class: 'art-box' }, new Art(choice).el), h('h1', { class: 'name display', tabindex: -1 }, TITLE[choice])),
    h('p', {}, text),
    closeButton(onClose));
