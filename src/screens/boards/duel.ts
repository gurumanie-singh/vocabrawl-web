import { letterMarks } from '../../games/game.ts';
import type { Room, Round } from '../../match/room.ts';
import { TurnPlay } from '../../play/turn.ts';
import { h } from '../../ui/dom.ts';
import { Keyboard } from '../../ui/keyboard.ts';
import { replace } from '../../ui/motion.ts';
import { WordBoard } from '../../ui/tiles.ts';
import { GameBoard, typeKey } from './board.ts';

/** Whose turn it is, in words. */
export function turnText(room: Room): { text: string; isStrong?: boolean } {
  const ended = room.duel?.revealing(room.elapsed);
  if (ended) return { text: ended.solver ? `${room.nameOf(ended.solver)} got it: ${ended.answer}` : `It was ${ended.answer}` };
  const current = room.turnGame?.currentPlayer;
  if (!current) return { text: '' };
  if (current === room.me) return { text: 'Your turn', isStrong: true };
  const { name, presence } = room.seat(current);
  if (room.me === null) return { text: `${name}, your turn`, isStrong: true };
  return { text: `${name} is ${presence === 'here' ? 'thinking' : 'away'}` };
}

export class DuelBoard extends GameBoard<TurnPlay> {
  private readonly actions = {
    letter: (letter: string) => this.act(() => this.play.type(letter)),
    delete: () => this.act(() => this.play.delete()),
    enter: () => this.act(() => this.play.enter()),
  };
  private readonly keyboard = new Keyboard(this.actions);
  private readonly table = h('div', { class: 'stack' });
  private board: WordBoard | undefined;
  private shown = -1;

  constructor(room: Room, round: Round) {
    super(room, round, new TurnPlay(room, round), () => turnText(room));
    this.build([this.table], [this.keyboard.el]);
    this.update();
  }

  protected draw(): void {
    const game = this.room.duel!;
    // The last word stays up for a few seconds before the next one starts.
    const ended = game.revealing(this.room.elapsed);
    const index = ended ? game.rounds.indexOf(ended) : game.roundIndex;
    const isNew = index !== this.shown;
    if (isNew) {
      const next = new WordBoard();
      if (this.board) replace(this.board.el, next.el, this.table, '0 0', '0 0');
      else this.table.append(next.el);
      this.board = next;
      this.shown = index;
    }
    this.board!.update(game.rounds[index]!.guesses, ended ? '' : this.room.sentWord || this.play.typed, this.play.refusals, isNew);
    this.keyboard.update(letterMarks(game.round.guesses), this.play.canType);
  }

  key(key: string): boolean {
    return typeKey(key, this.keyboard, this.actions);
  }

}
