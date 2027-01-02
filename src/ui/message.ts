import { closeButton } from './controls.ts';
import { h, setVars } from './dom.ts';
import { avatar } from './players.ts';

export interface MessageOptions {
  /** The player's own tile, next to an empty place. */
  mark: number;
  /** The tiles of everyone who has just left. They tip over and drop out of their places, once. */
  gone?: number[];
  title: string;
  text: string;
  /** True while something is being looked for. */
  isBusy?: boolean;
  onClose: () => void;
  actions?: (HTMLElement | false)[];
}

/** A screen with little to say: something is on its way, or something has ended. */
export const message = ({ mark, gone, title, text, isBusy = false, onClose, actions = [] }: MessageOptions): HTMLElement => {
  const places = gone?.map((other) => h('span', { class: 'slot' }, avatar(other, 'gone'))) ?? [h('span', { class: 'slot display' }, '?')];
  const row = h('div', { class: isBusy ? 'pair busy' : 'pair', 'aria-hidden': 'true' }, avatar(mark), ...places);
  setVars(row, { '--count': places.length + 1 });
  return h('section', { class: 'message' },
    closeButton(onClose),
    row,
    h('div', { class: 'words' },
      h('h1', { class: 'display', tabindex: -1 }, title),
      h('p', { role: 'status' }, text),
      actions.length > 0 && h('div', { class: 'go' }, ...actions)));
};
