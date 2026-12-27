import { h } from './dom.ts';
import { move, spring } from './motion.ts';

/** Asks before doing something that can't be taken back. What it returns takes the question away again. */
export function ask({ title, text, yes, no, onYes }: { title: string; text: string; yes: string; no: string; onYes: () => void }): () => void {
  const dialog = h('dialog', {
    class: 'ask', 'aria-label': title,
    // The page underneath listens for keys too.
    onkeydown: (event: KeyboardEvent) => event.stopPropagation(),
    onclose: () => {
      dialog.remove();
      if (dialog.returnValue === 'yes') onYes();
    },
    // A click next to it.
    onclick: (event: MouseEvent) => event.target === dialog && dialog.close(),
  }, h('div', {},
    h('h2', { class: 'display' }, title),
    h('p', {}, text),
    h('button', { type: 'button', class: 'button', onclick: () => dialog.close('yes') }, yes),
    h('button', { type: 'button', class: 'quiet-button', autofocus: true, onclick: () => dialog.close() }, no)));
  document.body.append(dialog);
  dialog.showModal();
  move(dialog, [{ opacity: 0, scale: 0.94 }, {}], spring('quick'));
  return () => dialog.close();
}
