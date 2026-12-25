import { closeButton } from './controls.ts';
import { h } from './dom.ts';
import { avatar } from './players.ts';

export interface MessageOptions {
  /** The player's own tile, next to an empty place. */
  mark: number;
  title: string;
  text: string;
  /** True while something is being looked for. */
  isBusy?: boolean;
  onClose: () => void;
  actions?: HTMLElement[];
}

/** A screen with little to say: something is on its way, or something has ended. */
export const message = ({ mark, title, text, isBusy = false, onClose, actions = [] }: MessageOptions): HTMLElement =>
  h('section', { class: 'message' },
    closeButton(onClose),
    h('div', { class: isBusy ? 'pair busy' : 'pair', 'aria-hidden': 'true' }, avatar(mark), h('span', { class: 'slot display' }, '?')),
    h('div', { class: 'words' },
      h('h1', { class: 'display', tabindex: -1 }, title),
      h('p', { role: 'status' }, text),
      actions.length > 0 && h('div', { class: 'go' }, ...actions)));
