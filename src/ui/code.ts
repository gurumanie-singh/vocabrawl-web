import { CODE_LENGTH } from '../online/code.ts';
import { h } from './dom.ts';
import { letterTile } from './tiles.ts';

/** A room's code, or as much of it as has been typed. In two halves, so it's easier to read out. */
export const codeTiles = (code: string): HTMLElement =>
  h('div', { class: 'code', role: 'img', 'aria-label': code === '' ? 'Empty' : [...code].join(' ') },
    ...Array.from({ length: CODE_LENGTH }, (_, index) => (code[index] ? letterTile(code[index]) : h('span', { class: 'slot' }))));
