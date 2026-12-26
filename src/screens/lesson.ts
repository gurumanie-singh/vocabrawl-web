import { GAMES } from '../games/game.ts';
import { BRAWL } from '../lessons/lesson.ts';
import { type Choice, TITLE } from '../text.ts';
import { Art } from '../ui/art.ts';
import { closeButton } from '../ui/controls.ts';
import { h } from '../ui/dom.ts';
import { arrive, isStill } from '../ui/motion.ts';
import { GameLesson } from './lesson/game.ts';
import type { Screen } from './screen.ts';

/** How a game is played, on top of whatever was open. Brawl shows the way to all of them. */
export class LessonScreen implements Screen {
  readonly el: HTMLDialogElement;
  readonly top: Element;
  private lesson: GameLesson | null = null;
  private frame = 0;
  private isClosing = false;

  constructor(private readonly choice: Choice, private readonly onClose: () => void) {
    this.el = this.top = h('dialog', {
      class: 'lesson',
      // A clicked button doesn't keep the keyboard, or the next Enter or Space would press it again.
      onmousedown: (event: MouseEvent) => {
        if (event.target === this.el) this.leave();
        else if ((event.target as Element).closest('button')) event.preventDefault();
      },
      // Escape, or Back on Android.
      oncancel: (event: Event) => {
        event.preventDefault();
        this.leave();
      },
      onclose: () => this.leave(),
    });
    this.open(choice);
  }

  private leave(): void {
    if (!this.isClosing) this.onClose();
  }

  private open(choice: Choice): void {
    this.lesson?.close();
    this.lesson = choice === 'brawl' ? null : new GameLesson(choice, () => this.leave(), () => (this.choice === 'brawl' ? this.open('brawl') : this.leave()));
    const content = this.lesson?.el ?? this.list();
    const isFirst = this.el.childElementCount === 0;
    this.el.replaceChildren(content);
    if (isFirst) return;
    arrive(content);
    content.querySelector<HTMLElement>('h1')!.focus();
  }

  private list(): HTMLElement {
    return h('div', { class: 'brawl-lesson' },
      h('header', {}, closeButton(() => this.leave()), h('h1', { class: 'display', tabindex: -1, autofocus: true }, TITLE.brawl), h('p', {}, BRAWL)),
      h('h2', {}, 'How each game works'),
      h('div', { class: 'small-tiles' }, ...GAMES.map((game) =>
        h('button', { type: 'button', class: 'small-tile', 'data-game': game, onclick: () => this.open(game) },
          h('span', { class: 'art-box' }, new Art(game).el), h('span', { class: 'name display' }, TITLE[game])))),
      h('button', { type: 'button', class: 'button', onclick: () => this.leave() }, 'Got it'));
  }

  shown(): void {
    document.body.append(this.el);
    this.el.showModal();
    if (!isStill()) this.el.animate([{ opacity: 0, translate: '0 48px' }, {}], { duration: 260, easing: 'cubic-bezier(0.3, 1, 0.4, 1)' });
    const draw = (now: number) => {
      this.lesson?.frame(now);
      this.frame = requestAnimationFrame(draw);
    };
    this.frame = requestAnimationFrame(draw);
  }

  key(key: string): boolean {
    if (this.lesson?.key(key)) return true;
    if (key === 'Escape' || (key === 'Enter' && !this.lesson)) this.leave();
    else return false;
    return true;
  }

  close(): void {
    this.isClosing = true;
    cancelAnimationFrame(this.frame);
    this.lesson?.close();
    this.el.close();
    this.el.remove();
  }
}
