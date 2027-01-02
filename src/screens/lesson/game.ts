import type { Game } from '../../games/game.ts';
import { GridGame } from '../../games/grid.ts';
import { Lesson } from '../../lessons/lesson.ts';
import { FlockPlay } from '../../play/flock.ts';
import { GridPlay } from '../../play/grid.ts';
import { record } from '../../store/record.ts';
import { TITLE } from '../../text.ts';
import { FuseLine } from '../../ui/clock.ts';
import { closeButton } from '../../ui/controls.ts';
import { h, setText, svg } from '../../ui/dom.ts';
import { move, spring } from '../../ui/motion.ts';
import { BOARDS } from '../match/playing.ts';

/** One game's lesson: the coach on top, a board that works, and a pointer to what comes next. */
export class GameLesson {
  readonly el: HTMLElement;
  private readonly lesson: Lesson;
  private readonly board;
  private readonly fuse: FuseLine | null;
  private readonly dots: HTMLElement[];
  private readonly lines: HTMLElement[];
  private readonly spoken = h('p', { class: 'sr', role: 'status' });
  private readonly go: HTMLButtonElement;
  /** The way through Grid's letters. */
  private readonly trail = svg('path', { class: 'trail', pathLength: 1 });
  private shown = '';
  private index = -1;
  private misses = 0;
  private wanted: Element | null = null;
  private frameAt = 0;
  private updateAt = 0;

  constructor(private readonly game: Game, onClose: () => void, private readonly onDone: () => void) {
    this.lesson = new Lesson(game, record().mark);
    const { room, steps } = this.lesson;
    this.board = new BOARDS[game](room, room.round);
    this.board.play.coach = this.lesson;
    this.fuse = game === 'fuse' ? new FuseLine() : null;
    this.dots = steps.map(() => h('i'));
    // Every line is there from the start, one behind the other, so the longest makes room for all of them.
    this.lines = steps.map(({ say }) => h('p', {}, ...marked(say)));
    this.go = h('button', { type: 'button', class: 'button go-on', onclick: () => this.next() });
    this.el = h('div', { class: 'play teaching', 'data-game': game },
      h('header', { class: 'lesson-bar' }, closeButton(onClose),
        h('h1', { class: 'sr', tabindex: -1, autofocus: true }, `How to play ${TITLE[game]}`),
        h('div', { class: 'dots', 'aria-hidden': 'true' }, ...this.dots)),
      this.fuse?.el,
      h('div', { class: 'coach', 'aria-hidden': 'true' }, ...this.lines), this.spoken,
      ...this.board.parts);
    this.find('.controls')!.append(this.go);
    this.find('.letter-grid svg')?.prepend(this.trail);
    for (const part of this.board.parts) part.setAttribute('translate', 'no');
    this.draw();
  }

  private find(selector: string): HTMLElement | null {
    return this.el.querySelector(selector);
  }

  private next(): void {
    this.lesson.next();
    if (this.lesson.isOver) this.onDone();
    else this.draw();
  }

  frame(now: number): void {
    const { lesson, board } = this;
    lesson.advance(Math.min(Math.max(now - this.frameAt, 0), 100) / 1000);
    this.frameAt = now;
    if (now - this.updateAt > 100) {
      this.updateAt = now;
      board.play.tick();
      board.update();
    }
    const { left, total } = lesson.room.clockNow;
    this.fuse?.draw(left / total, now);
    board.frame?.(now);
    this.draw();
  }

  private draw(): void {
    const { lesson } = this;
    const now = `${lesson.index} ${lesson.pressed} ${lesson.isDone} ${lesson.misses}`;
    if (now === this.shown) return;
    this.shown = now;
    if (lesson.index !== this.index) this.begin();
    this.point();
  }

  /** On to the next thing the coach has to say. */
  private begin(): void {
    const { lesson, lines, dots } = this;
    const isFirst = this.index < 0;
    this.index = lesson.index;
    this.misses = lesson.misses;
    this.board.update();
    lines.forEach((line, index) => line.classList.toggle('now', index === this.index));
    dots.forEach((dot, index) => (dot.className = index === this.index ? 'now' : index < this.index ? 'seen' : ''));
    if (!isFirst) move(lines[this.index]!, [{ opacity: 0, translate: '14px 0' }, {}], spring('quick'));
    setText(this.spoken, lines[this.index]!.textContent!);
    setText(this.go, lesson.isLast ? 'Got it' : 'Next');
    this.go.hidden = !lesson.isReading;
    this.find('.controls')!.classList.toggle('resting', lesson.isReading);
    this.look();
  }

  /** Picks out the letters or the player the coach is talking about. */
  private look(): void {
    const { look } = this.lesson.step;
    for (const old of this.el.querySelectorAll('[data-looked]')) old.removeAttribute('data-looked');
    const rows = [...this.el.querySelectorAll('.row')].filter((row) => row.querySelector('[data-mark]'));
    const { players } = this.lesson.room.round;
    const found = (look ?? []).map((name) => (/^\d$/.test(name) ? rows.at(-1)?.children[Number(name) - 1] : this.el.querySelectorAll('.place')[players.indexOf(name)]));
    this.el.classList.toggle('looking', found.some((part) => part?.matches('.tile')));
    for (const part of found) {
      part?.setAttribute('data-looked', '');
      if (part) move(part.querySelector('.points, .lives') ?? part, [{ scale: 1.25 }, { scale: 1 }], spring('settle'));
    }
  }

  /** Points at the next thing to press. */
  private point(): void {
    const { lesson } = this;
    const wanted = lesson.isDone ? null : this.nextPress();
    if (wanted !== this.wanted) {
      // Not a class, because boards set those themselves.
      this.wanted?.removeAttribute('data-wanted');
      wanted?.setAttribute('data-wanted', '');
      this.wanted = wanted;
    } else if (lesson.misses > this.misses && wanted) {
      move(wanted, [{ scale: 1.3 }, { scale: 1 }], spring('settle'));
    }
    this.misses = lesson.misses;
    this.drawTrail();
  }

  private nextPress(): Element | null {
    const { press } = this.lesson.step;
    if (press === undefined) return null;
    const next = press[this.lesson.pressed.length]!;
    switch (this.game) {
      // The line shows the way.
      case 'grid': return null;
      // Everyone can read, so this only helps after a wrong one.
      case 'blitz': return this.lesson.misses > this.misses || this.wanted ? this.named('.option', press) : null;
      case 'scramble': return next === '~' ? this.named('.tool', 'Mix') : this.named('.loose:not(.placed)', next);
      case 'flock': {
        const { play } = this.board;
        const word = press.slice(0, -1).split(' ').find((word) => play instanceof FlockPlay && !play.picked.includes(word));
        return word ? this.named('.word-tile', word) : this.find('.check');
      }
      case 'ladder': if (/\d/.test(next)) return this.el.querySelectorAll('.word .letter-tile')[Number(next) - 1]!;
    }
    return this.find(`[data-key="${next === '>' ? 'Enter' : next}"]`);
  }

  private named(selector: string, name: string): Element | null {
    return [...this.el.querySelectorAll(selector)].find((part) => (part.querySelector('span') ?? part).textContent!.toUpperCase() === name.toUpperCase()) ?? null;
  }

  private drawTrail(): void {
    const { play } = this.board;
    if (!(play instanceof GridPlay)) return;
    const word = this.lesson.isDone ? undefined : this.lesson.step.press?.slice(0, -1);
    const squares = word === undefined ? [] : play.game.trace(word) ?? [];
    const points = squares.map((square) => `${(square % GridGame.SIDE) + 0.5} ${Math.floor(square / GridGame.SIDE) + 0.5}`);
    this.trail.setAttribute('d', points.length === 0 ? '' : `M${points.join('L')}`);
  }

  key(key: string): boolean {
    if (!this.lesson.isReading) return key !== 'Escape' && this.board.key(key);
    if (key !== 'Enter' && key !== ' ' && key !== 'ArrowRight') return false;
    this.next();
    return true;
  }

  close(): void {
    this.board.close();
  }
}

/** What matters most stands out. */
const marked = (text: string): (Node | string)[] => text.split('**').map((part, index) => (index % 2 === 0 ? part : h('b', {}, part)));
