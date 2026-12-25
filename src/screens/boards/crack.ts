import type { Room, Round } from '../../match/room.ts';
import { CrackPlay } from '../../play/crack.ts';
import { capitalized } from '../../text.ts';
import { h } from '../../ui/dom.ts';
import { Keyboard } from '../../ui/keyboard.ts';
import { WordBoard } from '../../ui/tiles.ts';
import { GameBoard, typeKey } from './board.ts';

export class CrackBoard extends GameBoard<CrackPlay> {
  private readonly actions = {
    letter: (letter: string) => this.act(() => this.play.type(letter)),
    delete: () => this.act(() => this.play.delete()),
    enter: () => this.act(() => this.play.enter()),
  };
  private readonly board = new WordBoard();
  private readonly keyboard = new Keyboard(this.actions);

  constructor(room: Room, round: Round) {
    super(room, round, new CrackPlay(room, round));
    this.build([this.board.el], [this.keyboard.el]);
    this.update();
  }

  protected draw(): void {
    const { game, typed, refusals, letterMarks, isFinished } = this.play;
    this.board.update(game.guesses, typed, refusals);
    this.keyboard.update(letterMarks);
    if (isFinished && this.keyboard.el.isConnected) {
      this.keyboard.el.replaceWith(h('div', { class: 'verdict display', role: 'status' },
        game.isSolved ? `Got it in ${game.guesses.length}` : `It was ${capitalized(game.answer)}`));
    }
  }

  key(key: string): boolean {
    return typeKey(key, this.keyboard, this.actions);
  }
}
