import type { Question } from '../../games/blitz.ts';
import { BlitzGame } from '../../games/blitz.ts';
import type { Room, Round } from '../../match/room.ts';
import { BlitzPlay } from '../../play/blitz.ts';
import { capitalized } from '../../text.ts';
import { h, setText } from '../../ui/dom.ts';
import { replace } from '../../ui/motion.ts';
import { GameBoard } from './board.ts';

export class BlitzBoard extends GameBoard<BlitzPlay> {
  private readonly stack = h('div', { class: 'stack' });
  private readonly words: HTMLElement[] = [];
  private readonly options: HTMLButtonElement[];
  private definition: HTMLElement | undefined;
  private shown: Question | undefined;

  constructor(room: Room, round: Round) {
    super(room, round, new BlitzPlay(room, round));
    this.options = Array.from({ length: BlitzGame.OPTIONS }, (_, index) => {
      const word = h('span');
      this.words.push(word);
      return h('button', {
        type: 'button', class: 'option',
        onpointerdown: (event: PointerEvent) => {
          event.preventDefault();
          if (event.button <= 0) this.act(() => this.play.choose(index));
        },
        onclick: (event: MouseEvent) => event.detail === 0 && this.act(() => this.play.choose(index)),
      }, h('kbd', { 'aria-hidden': 'true' }, String(index + 1)), word);
    });
    this.build([this.stack], [h('div', { class: 'options-list' }, ...this.options)]);
    this.update();
  }

  protected draw(): void {
    const { question, answered } = this.play;
    if (question && question !== this.shown) {
      this.shown = question;
      const next = h('p', { class: 'definition display' }, question.definition);
      if (this.definition) replace(this.definition, next, this.stack, '26px 0', '0 0');
      else this.stack.append(next);
      this.definition = next;
      this.words.forEach((word, index) => setText(word, capitalized(question.options[index]!)));
    }
    this.options.forEach((option, index) => {
      const verdict = !answered ? '' : index === answered.question.correct ? 'right' : index === answered.chosen ? 'wrong' : 'passed';
      option.className = `option ${verdict}`;
    });
  }

  key(key: string): boolean {
    const option = '1234'.indexOf(key);
    if (option < 0 || key === '') return false;
    this.act(() => this.play.choose(option));
    return true;
  }
}
