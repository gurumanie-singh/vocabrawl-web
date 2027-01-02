import type { Room, Round } from '../../match/room.ts';
import { CrackPlay } from '../../play/crack.ts';
import { capitalized } from '../../text.ts';
import { Keyboard } from '../../ui/keyboard.ts';
import { WordBoard } from '../../ui/tiles.ts';
import { GameBoard, typeKey, waitingText } from './board.ts';

export class CrackBoard extends GameBoard<CrackPlay> {
  private readonly actions = {
    letter: (letter: string) => this.act(() => this.play.type(letter)),
    delete: () => this.act(() => this.play.delete()),
    enter: () => this.act(() => this.play.enter()),
    isLikely: (letter: string) => this.play.isLikely(letter),
  };
  private readonly board: WordBoard;
  private readonly keyboard = new Keyboard(this.actions);
  private verdict: ReturnType<Keyboard['finish']> | undefined;

  constructor(room: Room, round: Round) {
    super(room, round, new CrackPlay(room, round));
    this.board = new WordBoard(round.letters);
    this.build([this.board.el], [this.keyboard.el]);
    this.update();
  }

  protected draw(): void {
    const { game, typed, refusals, letterMarks, isFinished, isReady } = this.play;
    this.board.update(game.guesses, typed, refusals);
    this.keyboard.update(letterMarks, { isReady });
    if (!isFinished) return;
    this.verdict ??= this.keyboard.finish(game.isSolved ? `Got it in ${game.guesses.length}` : `It was ${capitalized(game.answer)}`);
    this.verdict.update(waitingText(this.room));
  }

  key(key: string): boolean {
    return typeKey(key, this.keyboard, this.actions);
  }
}
