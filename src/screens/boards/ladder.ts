import { LadderGame } from '../../games/ladder.ts';
import type { Room, Round } from '../../match/room.ts';
import { LadderPlay } from '../../play/ladder.ts';
import { h, onPress, setText, svg } from '../../ui/dom.ts';
import { Keyboard } from '../../ui/keyboard.ts';
import { move, replace, shake } from '../../ui/motion.ts';
import type { LadderPuzzle } from '../../words/bank.ts';
import { GameBoard, typeKey } from './board.ts';

/** Where you've been, where you are, and where you're going. */
class Rungs {
  private readonly past = h('div', { class: 'past' });
  private readonly letters: HTMLButtonElement[];
  private readonly word: HTMLElement;
  private readonly steps = h('p', { class: 'steps' });
  readonly el: HTMLElement;

  constructor(private readonly play: LadderPlay, private readonly puzzle: LadderPuzzle, onPick: (position: number) => void) {
    const { target } = puzzle;
    this.letters = Array.from({ length: LadderGame.LETTERS }, (_, index) => h('button', { type: 'button', class: 'letter-tile', ...onPress(() => onPick(index)) }));
    this.word = h('div', { class: 'word' }, ...this.letters);
    this.el = h('div', { class: 'rungs' }, this.past, this.word,
      svg('svg', { class: 'arrow', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: 'M12 4v15m-6-6 6 6 6-6' })),
      h('div', { class: 'target', role: 'img', 'aria-label': `Get to ${target}` }, ...[...target].map((letter) => h('span', { class: 'slot' }, letter))),
      this.steps);
  }

  draw(): void {
    this.show(this.play.game.chain, this.play.selected);
  }

  /** Shows how it ended, on its way out. */
  finish(): void {
    this.show(this.play.lastChain, -1);
  }

  private show(chain: readonly string[], selected: number): void {
    const { target, par } = this.puzzle;
    const word = chain.at(-1) ?? '';
    const taken = chain.length - 1;
    const past = chain.slice(0, -1).slice(-2);
    if (this.past.textContent !== past.join('')) this.past.replaceChildren(...past.map((word) => h('span', {}, word)));
    this.letters.forEach((tile, index) => {
      const letter = word[index] ?? '';
      if (tile.textContent !== '' && tile.textContent !== letter) {
        // A letter that has just changed gives a small hop.
        move(tile, [{ translate: '0 0' }, { translate: '0 -10px', offset: 0.3 }, { translate: '0 0' }], { duration: 340, easing: 'ease-out' });
      }
      setText(tile, letter);
      tile.classList.toggle('sage', letter === target[index]);
      tile.classList.toggle('selected', index === selected);
      tile.setAttribute('aria-pressed', String(index === selected));
    });
    setText(this.steps, taken === 0 ? `Can be done in ${par}` : `${taken} of ${par} steps`);
  }

  shake(): void {
    shake(this.word);
  }
}

export class LadderBoard extends GameBoard<LadderPlay> {
  private readonly actions = {
    letter: (letter: string) => this.act(() => this.play.type(letter)),
    delete: () => this.act(() => this.play.undo()),
  };
  private readonly keyboard = new Keyboard(this.actions);
  private readonly stack = h('div', { class: 'stack' });
  private rungs: Rungs | undefined;
  private shown = -1;
  private refusals = 0;

  constructor(room: Room, round: Round) {
    super(room, round, new LadderPlay(room, round));
    const tool = (name: string, action: () => void) =>
      h('button', { type: 'button', class: 'tool small', onclick: () => this.act(action) }, name);
    this.build([this.stack], [h('div', { class: 'tools' }, tool('Undo', () => this.play.undo()), tool('Skip', () => this.play.skip())), this.keyboard.el]);
    this.update();
  }

  protected draw(): void {
    const { game, refusals } = this.play;
    if (game.index !== this.shown) {
      this.shown = game.index;
      this.rungs?.finish();
      if (game.current) {
        const next = new Rungs(this.play, game.current, (position) => this.act(() => this.play.select(position)));
        if (this.rungs) replace(this.rungs.el, next.el, this.stack, '0 -28px', '0 36px');
        else this.stack.append(next.el);
        this.rungs = next;
      }
    }
    if (game.current) this.rungs!.draw();
    if (refusals > this.refusals) this.rungs!.shake();
    this.refusals = refusals;
  }

  key(key: string): boolean {
    if (key === 'ArrowLeft') this.act(() => this.play.select(this.play.selected - 1));
    else if (key === 'ArrowRight') this.act(() => this.play.select(this.play.selected + 1));
    else return typeKey(key, this.keyboard, this.actions);
    return true;
  }
}
