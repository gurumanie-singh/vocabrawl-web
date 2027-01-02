import { type Mark, MAX_GUESSES, type Progress } from '../games/game.ts';
import { MARK_COLORS, MARKS, type Seat } from '../match/players.ts';
import type { Room } from '../match/room.ts';
import { number } from '../text.ts';
import { h, setText, setVars } from './dom.ts';

/** A player's punctuation mark on a tile. */
export function avatar(mark: number, className = ''): HTMLElement {
  return h('span', { class: `avatar ${className}`, 'data-tone': mark % MARK_COLORS, 'data-glyph': MARKS[mark], 'aria-hidden': 'true' }, h('span', {}, MARKS[mark]));
}

/** A rival's guesses as coloured dots. Never the letters. */
class MiniBoard {
  private readonly dots: HTMLElement[];
  readonly el: HTMLElement;
  private marks = '';

  constructor(letters: number) {
    this.dots = Array.from({ length: MAX_GUESSES * letters }, () => h('i'));
    this.el = h('span', { class: 'mini-board', 'aria-hidden': 'true' }, ...this.dots);
    setVars(this.el, { '--letters': letters });
  }

  update(marks: string): void {
    if (marks === this.marks) return;
    this.marks = marks;
    this.dots.forEach((dot, index) => {
      const mark = marks[index] as `${Mark}` | undefined;
      if (mark === undefined) delete dot.dataset.mark;
      else dot.dataset.mark = mark;
    });
  }
}

interface Chip {
  seat: Seat;
  el: HTMLElement;
  status: HTMLElement;
  board: MiniBoard | null;
}

/** Everyone in a race and how they're doing, leader first. Overtaking someone moves you past them. */
export class RaceStrip {
  readonly el = h('div', { class: 'race-strip' });
  private readonly chips: Chip[];

  constructor(private readonly room: Room) {
    const { round, style } = room;
    const isCrack = round.game === 'crack';
    const everyone = round.players.map((id) => room.seat(id));
    // With one screen, only whoever is holding it matters. In Crack, your guesses are the board itself.
    const shown = style === 'pass' ? [room.seat(room.playerHere)] : isCrack ? everyone.filter(({ id }) => id !== room.me) : everyone;
    this.chips = shown.map((seat) => {
      const status = h('span', { class: 'status' });
      const board = isCrack ? new MiniBoard(round.letters) : null;
      const el = h('div', { class: 'chip' }, avatar(seat.mark), h('span', { class: 'who' }, h('b', {}, room.nameOf(seat.id)), status), board?.el);
      return { seat, el, status, board };
    });
    this.el.append(...this.chips.map(({ el }) => el));
    this.el.classList.toggle('no-words', isCrack && shown.length > 2);
    this.el.classList.toggle('tight', shown.length > 3);
    setVars(this.el, { '--count': Math.max(shown.length, 1) });
    this.update();
  }

  update(): void {
    const { room } = this;
    const { game, players } = room.round;
    const score = (chip: Chip) => room.progressOf(chip.seat.id).score;
    const order = game === 'crack' ? this.chips : [...this.chips].sort((a, b) =>
      score(b) - score(a) || players.indexOf(a.seat.id) - players.indexOf(b.seat.id));
    order.forEach((chip, place) => {
      const progress = room.progressOf(chip.seat.id);
      setVars(chip.el, { '--place': place });
      const { presence } = room.seat(chip.seat.id);
      chip.el.classList.toggle('leading', order.length > 1 && place === 0 && progress.score > 0);
      chip.el.classList.toggle('away', presence !== 'here');
      setText(chip.status, presence === 'gone' ? 'Left' : presence === 'away' ? 'Away' : game === 'crack' ? crackStatus(progress) : game === 'flock' ? flockStatus(progress) : number(progress.score));
      chip.board?.update(progress.marks);
    });
  }
}

const crackStatus = ({ isSolved, isFinished, steps }: Progress): string =>
  (isSolved ? `Got it in ${steps}` : isFinished ? 'Out' : steps === 0 ? 'Thinking' : `Guess ${steps}`);

const flockStatus = ({ isSolved, isFinished, steps }: Progress): string => (isSolved ? 'Done' : isFinished ? 'Out' : `${steps} of 4`);

/** The players of a turn-based game. Whoever is playing is lifted out of the row. */
export class TurnStrip {
  readonly el = h('div', { class: 'turn-strip' });
  private readonly places: { seat: Seat; el: HTMLElement; detail: { el: HTMLElement; update(): void } }[];

  constructor(private readonly room: Room) {
    this.places = room.round.players.map((id) => {
      const seat = room.seat(id);
      const detail = room.fuse ? lives(room, id) : score(room, id);
      return { seat, detail, el: h('div', { class: 'place' }, avatar(seat.mark), h('b', {}, room.nameOf(id)), detail.el) };
    });
    this.el.classList.toggle('many', this.places.length > 2);
    this.el.append(...this.places.map(({ el }) => el));
    this.update();
  }

  update(): void {
    for (const { seat, el, detail } of this.places) {
      el.classList.toggle('playing', seat.id === this.room.turnGame?.currentPlayer);
      el.classList.toggle('away', this.room.seat(seat.id).presence !== 'here');
      detail.update();
    }
  }
}

function score(room: Room, id: string) {
  const el = h('span', { class: 'points' });
  return { el, update: () => setText(el, String(room.duel!.scores.get(id) ?? 0)) };
}

/** Lives as small tiles, knocked out from the right. */
function lives(room: Room, id: string) {
  const tiles = Array.from({ length: room.fuse!.livesEach }, () => h('i'));
  const el = h('span', { class: 'lives', role: 'img' }, ...tiles);
  return {
    el,
    update() {
      const left = room.fuse!.livesOf(id);
      tiles.forEach((tile, index) => tile.classList.toggle('lost', index >= left));
      el.setAttribute('aria-label', `${left} ${left === 1 ? 'life' : 'lives'} left`);
    },
  };
}
