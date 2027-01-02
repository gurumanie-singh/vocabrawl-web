import type { Room, Round } from '../../match/room.ts';
import type { Play } from '../../play/race.ts';
import { waitingFor } from '../../text.ts';
import { NoticeLine } from '../../ui/controls.ts';
import { h } from '../../ui/dom.ts';
import type { Keyboard } from '../../ui/keyboard.ts';
import { shake } from '../../ui/motion.ts';
import { RaceStrip, TurnStrip } from '../../ui/players.ts';

/** What the match needs from the game on screen. */
export interface Board {
  /** The strip with the players, a line for news, the board, and the controls. */
  readonly parts: HTMLElement[];
  /** Ten times a second, and after everything the player does. */
  update(): void;
  /** For every frame, for games with something that moves all the time. */
  frame?(now: number): void;
  /** A key on a real keyboard. Returns false when the game has no use for it. */
  key(key: string): boolean;
  close(): void;
}

/** What every board starts with. `play` is the game's own part, such as `CrackPlay`. */
export abstract class GameBoard<P extends Play & { readonly isFinished?: boolean }> implements Board {
  protected readonly strip: RaceStrip | TurnStrip;
  protected readonly notice: NoticeLine;
  readonly parts: HTMLElement[] = [];
  private waits = 0;

  constructor(protected readonly room: Room, protected readonly round: Round, readonly play: P, resting: ConstructorParameters<typeof NoticeLine>[0] = () => ({ text: '' })) {
    this.strip = room.turnGame ? new TurnStrip(room) : new RaceStrip(room);
    this.notice = new NoticeLine(() => (this.play.isFinished ? { text: waitingText(room) } : resting()));
    play.onChange = () => this.update();
  }

  /** `over` takes the place of the news when it's needed. */
  protected build(board: HTMLElement[], controls: HTMLElement[], over?: HTMLElement): void {
    this.parts.push(this.strip.el, h('div', { class: 'notices' }, this.notice.el, over), h('div', { class: 'board' }, ...board), h('div', { class: 'controls' }, ...controls));
  }

  /** Does something for the player, then shows the result straight away. */
  protected act(action: () => void): void {
    action();
    this.update();
  }

  update(): void {
    // The board comes first. Whatever happens to the rest, a letter shows up when it's typed.
    this.draw();
    this.strip.update();
    this.notice.update(this.play.notice);
    if (this.play.waits > this.waits) shake(this.notice.el);
    this.waits = this.play.waits;
  }

  protected abstract draw(): void;
  abstract key(key: string): boolean;

  close(): void {
    this.play.close();
  }
}

/** Who still has to finish, for somebody who already has. Nobody has to wait for bots. */
export function waitingText(room: Room): string {
  const { players } = room.round;
  const busy = room.seats.filter(({ id, skill, presence }) => id !== room.me && skill === null && presence !== 'gone' && players.includes(id) && !room.progressOf(id).isFinished);
  return room.style === 'online' && busy.length > 0 ? waitingFor(busy.map(({ name }) => name)) : '';
}

export const isLetter = (key: string): boolean => /^[a-z]$/i.test(key);

/** Letters, Enter and Backspace, for the games with a keyboard. The key on screen goes down too. */
export function typeKey(key: string, keyboard: Keyboard, actions: { letter(letter: string): void; delete(): void; enter?(): void }): boolean {
  if (isLetter(key)) {
    keyboard.flash(key.toUpperCase());
    actions.letter(key.toUpperCase());
  } else if (key === 'Backspace') {
    keyboard.flash('Delete');
    actions.delete();
  } else if (key === 'Enter' && actions.enter) {
    keyboard.flash('Enter');
    actions.enter();
  } else {
    return false;
  }
  return true;
}
