import { CODE_LENGTH, findTicket, isInCodes, type Ticket } from '../online/code.ts';
import { closeButton } from '../ui/controls.ts';
import { codeTiles } from '../ui/code.ts';
import { h } from '../ui/dom.ts';
import { Keyboard } from '../ui/keyboard.ts';
import { shake } from '../ui/motion.ts';
import { isLetter } from './boards/board.ts';
import type { Screen } from './screen.ts';

/** Typing in the code from a friend's screen. */
export class CodeScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;
  private typed = '';
  private tiles = codeTiles('');
  private readonly keyboard = new Keyboard({ letter: (letter) => this.type(letter), delete: () => this.delete() });

  constructor(private readonly onClose: () => void, private readonly onTicket: (ticket: Ticket) => void) {
    this.el = this.top = h('main', { class: 'code-page', onmousedown: (event: MouseEvent) => event.preventDefault() },
      closeButton(onClose),
      h('div', { class: 'words' },
        h('h1', { class: 'display', tabindex: -1 }, 'Join a room'),
        h('p', {}, 'Type the six letters on your friend’s screen. If they sent you a link, just open that.')),
      this.tiles,
      this.keyboard.el);
    this.keyboard.dim((letter) => !isInCodes(letter));
  }

  shown(): void {
    document.addEventListener('paste', this.onPaste);
  }

  /** The code, or the whole link. */
  private readonly onPaste = (event: ClipboardEvent): void => {
    const ticket = findTicket(event.clipboardData?.getData('text') ?? '');
    if (ticket) this.write(ticket.code, ticket.openedAt);
    else shake(this.tiles);
  };

  private type(letter: string): void {
    if (this.typed.length === CODE_LENGTH || !isInCodes(letter)) shake(this.tiles);
    else this.write(this.typed + letter);
  }

  private delete(): void {
    this.write(this.typed.slice(0, -1));
  }

  private write(typed: string, openedAt: number | null = null): void {
    if (this.typed.length === CODE_LENGTH) return;
    this.typed = typed;
    const next = codeTiles(typed);
    this.tiles.replaceWith(next);
    this.tiles = next;
    // Long enough to see the last letter land.
    if (typed.length === CODE_LENGTH) setTimeout(() => this.el.isConnected && this.onTicket({ code: typed, openedAt }), 350);
  }

  key(key: string): boolean {
    if (isLetter(key)) {
      this.keyboard.flash(key.toUpperCase());
      this.type(key.toUpperCase());
    } else if (key === 'Backspace') {
      this.keyboard.flash('Delete');
      this.delete();
    } else if (key === 'Escape') {
      this.onClose();
    } else {
      return false;
    }
    return true;
  }

  close(): void {
    document.removeEventListener('paste', this.onPaste);
  }
}
