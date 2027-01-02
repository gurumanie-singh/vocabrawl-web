import { FlockGame } from '../../games/flock.ts';
import type { Room, Round } from '../../match/room.ts';
import { FlockPlay } from '../../play/flock.ts';
import { capitalized } from '../../text.ts';
import { h, onPress, setVars } from '../../ui/dom.ts';
import { isStill, move, shake, spring } from '../../ui/motion.ts';
import { groupBar } from '../../ui/tiles.ts';
import type { Group } from '../../words/bank.ts';
import { GameBoard } from './board.ts';

const { SIZE, CHANCES } = FlockGame;
const STEPS: Record<string, [column: number, row: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Sixteen words, four by four. Every group that's found takes the top row that's free, and the words that are left move down. */
export class FlockBoard extends GameBoard<FlockPlay> {
  private readonly tiles = new Map<string, HTMLButtonElement>();
  private readonly table: HTMLElement;
  private readonly chances = h('div', { class: 'chances', role: 'img' }, ...Array.from({ length: CHANCES }, () => h('i')));
  private readonly check: HTMLElement;
  private shown = 0;
  private refusals = 0;

  constructor(room: Room, round: Round) {
    super(room, round, new FlockPlay(room, round));
    for (const word of this.play.words) {
      const tile = h('button', { type: 'button', class: 'word-tile', 'aria-pressed': 'false', ...onPress(() => this.act(() => this.play.pick(word))) }, h('span', {}, capitalized(word)));
      setVars(tile, { '--length': widthOf(capitalized(word)) });
      this.tiles.set(word, tile);
    }
    this.table = h('div', { class: 'flock', onkeydown: (event: KeyboardEvent) => this.steer(event) }, ...this.tiles.values());
    const tool = (name: string, action: () => void) => h('button', { type: 'button', class: 'tool', onclick: () => this.act(action) }, name);
    this.check = tool('Check', () => this.play.submit());
    this.check.classList.add('check');
    this.build([this.table], [this.chances, h('div', { class: 'tools' }, tool('Mix', () => this.play.mix()), tool('Clear', () => this.play.clear()), this.check)]);
    this.update();
  }

  protected draw(): void {
    const { game, words, picked, isReady, isFinished, canPlay, refusals } = this.play;
    // At the end, the ones that weren't found show up as well.
    const groups = isFinished ? [...game.found, ...game.groups.filter((group) => !game.found.includes(group))] : game.found;
    while (this.shown < groups.length) this.gather(groups[this.shown]!, this.shown < game.found.length);
    words.filter((word) => this.tiles.has(word)).forEach((word, index) => this.place(word, this.shown * SIZE + index));
    for (const [word, tile] of this.tiles) tile.setAttribute('aria-pressed', String(picked.includes(word)));
    this.check.classList.toggle('ready', isReady && canPlay);
    if (refusals > this.refusals) this.refuse(picked);
    this.refusals = refusals;
    const left = CHANCES - game.misses;
    [...this.chances.children].forEach((dot, index) => dot.classList.toggle('lost', index >= left));
    this.chances.setAttribute('aria-label', left === 1 ? 'One miss left' : `${left} misses left`);
  }

  private place(word: string, at: number): void {
    setVars(this.tiles.get(word)!, { '--column': at % SIZE, '--row': Math.floor(at / SIZE) });
  }

  /** The four words come together in the first free row, and turn into one bar. */
  private gather(group: Group, isFound: boolean): void {
    const row = this.shown;
    this.shown += 1;
    const hadFocus = this.table.contains(document.activeElement);
    for (const [index, word] of group.words.entries()) {
      const tile = this.tiles.get(word)!;
      this.place(word, row * SIZE + index);
      this.tiles.delete(word);
      tile.inert = true;
      tile.classList.add('going');
      setTimeout(() => tile.remove(), isStill() ? 0 : 260);
    }
    const bar = groupBar(group, this.play.game.groups.indexOf(group));
    bar.classList.toggle('missed', !isFound);
    setVars(bar, { '--row': row });
    this.table.append(bar);
    const { easing, duration } = spring('settle');
    move(bar, [{ opacity: 0, scale: 0.86 }, { opacity: 1, scale: 1 }], { easing, duration, delay: 150 + (isFound ? 0 : 90 * row), fill: 'backwards' });
    if (hadFocus) [...this.tiles.values()][0]?.focus();
  }

  private refuse(picked: readonly string[]): void {
    const wrong = picked.length === SIZE ? picked.map((word) => this.tiles.get(word)) : [this.check];
    for (const part of wrong) if (part) shake(part);
  }

  /** The arrows go from word to word. Enter checks as soon as there are four. */
  private steer(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter' && this.play.isReady) {
      event.preventDefault();
      if (!event.repeat) this.act(() => this.play.submit());
      return;
    }
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const { words } = this.play;
    const at = words.findIndex((word) => this.tiles.get(word) === document.activeElement);
    const column = (at % SIZE) + step[0], next = at + step[0] + step[1] * SIZE;
    if (column >= 0 && column < SIZE) this.tiles.get(words[next] ?? '')?.focus();
  }

  key(key: string): boolean {
    if (key in STEPS) this.tiles.get(this.play.words[0] ?? '')?.focus();
    else if (key === 'Enter') this.act(() => this.play.submit());
    else if (key === 'Backspace') this.act(() => this.play.clear());
    else if (key === ' ') this.act(() => this.play.mix());
    else return false;
    return true;
  }
}

let pen: CanvasRenderingContext2D | null | undefined;

/** How wide a word is, compared to the size of its letters, so the long ones can be made to fit. */
function widthOf(word: string): number {
  if (pen === undefined) {
    pen = h('canvas').getContext('2d');
    if (pen) pen.font = `800 100px ${getComputedStyle(document.documentElement).getPropertyValue('--round')}`;
  }
  return pen ? pen.measureText(word).width / 100 : word.length * 0.66;
}
