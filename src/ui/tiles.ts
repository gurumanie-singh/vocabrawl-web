import { EXACT, type Mark, MAX_GUESSES } from '../games/game.ts';
import { capitalized } from '../text.ts';
import type { Group } from '../words/bank.ts';
import { h, setText, setVars } from './dom.ts';
import { isStill, move, shake, spring } from './motion.ts';

export const SPOKEN: Record<Mark, string> = { 0: 'not in the word', 1: 'wrong place', 2: 'right place' };

/**
 * One letter on a board.
 *
 * A judged letter turns over. In the right place it locks square, in the wrong place it comes to
 * rest crooked, and if it isn't in the word it's left hollow, so the three can be told apart without
 * seeing colour.
 */
class Tile {
  static readonly TURN = 420;
  static readonly STAGGER = 80;

  private readonly face = h('span', { 'aria-hidden': 'true' });
  readonly el = h('div', { class: 'tile', role: 'img', 'aria-label': 'Empty' }, this.face);
  private letter = '';
  private mark: Mark | null = null;

  constructor(private readonly column: number) {}

  set(letter: string, mark: Mark | null, isNew: boolean): void {
    if (letter === this.letter && mark === this.mark) return;
    const isTyped = letter !== this.letter && letter !== '' && mark === null;
    const isJudged = mark !== null && this.mark === null;
    this.letter = letter;
    this.mark = mark;
    setText(this.face, letter);
    this.el.classList.toggle('has-letter', letter !== '');
    this.el.setAttribute('aria-label', letter === '' ? 'Empty' : mark === null ? letter : `${letter}, ${SPOKEN[mark]}`);
    if (isTyped) move(this.el, [{ scale: 1.12 }, { scale: 1 }], spring('quick'));
    if (isJudged && isNew && !isStill()) {
      void this.reveal(mark);
    } else {
      for (const animation of this.el.getAnimations()) if (!isTyped) animation.cancel();
      this.show(mark);
    }
  }

  private show(mark: Mark | null): void {
    if (mark === null) delete this.el.dataset.mark;
    else this.el.dataset.mark = String(mark);
  }

  /** The colour changes when the tile is edge-on, so it never gives the answer away early. */
  private async reveal(mark: Mark): Promise<void> {
    const delay = this.column * Tile.STAGGER, half = Tile.TURN / 2;
    const flat = 'perspective(400px) rotateX(0)';
    try {
      await this.el.animate([{ transform: flat }, { transform: 'perspective(400px) rotateX(90deg)' }], { duration: half, delay, easing: 'ease-in' }).finished;
      this.show(mark);
      await this.el.animate([{ transform: 'perspective(400px) rotateX(-90deg)' }, { transform: flat }], { duration: half, easing: 'ease-out' }).finished;
      if (mark === EXACT) this.el.animate([{ scale: 1.09 }, { scale: 1 }], spring('settle'));
    } catch {
      // Cancelled because the board has moved on.
    }
  }
}

export interface BoardRow {
  word: string;
  marks: readonly Mark[];
}

/** Six guesses at a hidden word, used by Crack and Duel. */
export class WordBoard {
  private readonly tiles: Tile[][];
  private readonly rows: HTMLElement[];
  readonly el: HTMLElement;
  private filled = 0;
  private refusals = 0;

  constructor(letters: number) {
    this.tiles = Array.from({ length: MAX_GUESSES }, () => Array.from({ length: letters }, (_, column) => new Tile(column)));
    this.rows = this.tiles.map((row) => h('div', { class: 'row' }, ...row.map((tile) => tile.el)));
    this.el = h('div', { class: 'word-board' }, ...this.rows);
    setVars(this.el, { '--letters': letters });
  }

  /** `isFresh` starts a new board, so nothing turns over. */
  update(rows: readonly BoardRow[], typed: string, refusals: number, isFresh = false): void {
    this.tiles.forEach((tiles, index) => {
      const row = rows[index];
      const letters = row?.word ?? (index === rows.length ? typed : '');
      tiles.forEach((tile, column) => tile.set(letters[column] ?? '', row?.marks[column] ?? null, !isFresh && index >= this.filled));
    });
    this.filled = rows.length;
    if (refusals > this.refusals) shake(this.rows[rows.length] ?? this.el);
    this.refusals = refusals;
  }
}

/** Four words that belong together, and why. The easiest groups have the brightest colours. */
export const groupBar = ({ name, words }: Group, level: number): HTMLElement =>
  h('div', { class: 'group-bar', 'data-level': level }, h('b', {}, name), h('span', {}, words.map(capitalized).join(', ')));

/** A letter that isn't being judged. */
export const letterTile = (letter: string, name = ''): HTMLElement =>
  h('span', { class: `letter-tile ${name}` }, letter);
