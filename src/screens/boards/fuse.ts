import type { Room, Round } from '../../match/room.ts';
import { TurnPlay } from '../../play/turn.ts';
import { h, setText, setVars } from '../../ui/dom.ts';
import { Keyboard } from '../../ui/keyboard.ts';
import { isStill, move, shake, spring } from '../../ui/motion.ts';
import { GameBoard, typeKey } from './board.ts';
import { turnText } from './duel.ts';

export class FuseBoard extends GameBoard<TurnPlay> {
  private readonly actions = {
    letter: (letter: string) => this.act(() => this.play.type(letter)),
    delete: () => this.act(() => this.play.delete()),
    enter: () => this.act(() => this.play.enter()),
    wait: () => this.act(() => this.play.wait()),
    isLikely: (letter: string) => this.play.isLikely(letter),
  };
  private readonly keyboard = new Keyboard(this.actions);
  /** The letters to use, on a tile that gets more nervous as the fuse burns down. */
  private readonly letters = h('div', { class: 'bomb', role: 'img' });
  private readonly typed = h('div', { class: 'typed', 'aria-live': 'off' });
  private readonly last = h('p', { class: 'last-turn', role: 'status' });
  private bangs = 0;
  private refusals = 0;

  constructor(room: Room, round: Round) {
    super(room, round, new TurnPlay(room, round), () => turnText(room));
    this.build([h('div', { class: 'fuse-board' }, h('div', { class: 'bomb-place' }, this.letters), this.typed, this.last)], [this.keyboard.el]);
    this.update();
  }

  protected draw(): void {
    const game = this.room.fuse!;
    const { refusals } = this.play;
    const typed = this.room.sentWord || this.play.typed;
    if (this.letters.textContent !== game.letters) {
      const isFirst = this.letters.textContent === '';
      this.letters.textContent = game.letters;
      this.letters.setAttribute('aria-label', `Use the letters ${[...game.letters].join(' ')}`);
      if (!isFirst) move(this.letters, [{ opacity: 0, scale: 0.7 }, {}], spring('settle'));
    }
    this.write(typed, game.letters);

    const turn = game.history.at(-1);
    const name = turn && this.room.nameOf(turn.player);
    setText(this.last, !turn ? '' : turn.word ? `${name} played ${turn.word}` : `${name} ran out of time on ${turn.letters}`);

    const bangs = game.history.filter((past) => past.word === null).length;
    if (bangs > this.bangs) shake(this.letters.parentElement!);
    this.bangs = bangs;
    if (refusals > this.refusals) shake(this.typed);
    this.refusals = refusals;
    this.keyboard.update(null, { isOn: this.play.canType, isReady: this.play.isReady });
  }

  /** The word so far, with the letters it needs picked out once they're in it. */
  private write(typed: string, letters: string): void {
    const at = typed.indexOf(letters);
    if (this.typed.textContent === typed && (at >= 0) === (this.typed.childElementCount > 0)) return;
    this.typed.replaceChildren(...(at < 0 ? [typed] : [typed.slice(0, at), h('mark', {}, letters), typed.slice(at + letters.length)]));
    setVars(this.typed, { '--length': Math.max(typed.length, 1) });
  }

  frame(now: number): void {
    const { left, total } = this.room.clockNow;
    const nerves = isStill() || this.room.turnGame?.isOver ? 0 : Math.max(0, 0.5 - left / total);
    this.letters.style.transform = `rotate(${-5 + Math.sin((now / 1000) * 34) * nerves * 9}deg) scale(${1 + nerves * 0.12})`;
  }

  key(key: string): boolean {
    return typeKey(key, this.keyboard, this.actions);
  }
}
