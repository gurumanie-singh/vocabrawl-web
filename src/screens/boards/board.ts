import type { Room, Round } from '../../match/room.ts';
import type { Notice } from '../../play/race.ts';
import { NoticeLine } from '../../ui/controls.ts';
import { h } from '../../ui/dom.ts';
import type { Keyboard } from '../../ui/keyboard.ts';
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
export abstract class GameBoard<P extends { notice: Notice | null; onChange: () => void; tick(): void; close(): void }> implements Board {
  protected readonly strip: RaceStrip | TurnStrip;
  protected readonly notice: NoticeLine;
  readonly parts: HTMLElement[] = [];

  constructor(protected readonly room: Room, protected readonly round: Round, readonly play: P, resting?: ConstructorParameters<typeof NoticeLine>[0]) {
    this.strip = room.turnGame ? new TurnStrip(room) : new RaceStrip(room);
    this.notice = new NoticeLine(resting);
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
    this.strip.update();
    this.notice.update(this.play.notice);
    this.draw();
  }

  protected abstract draw(): void;
  abstract key(key: string): boolean;

  close(): void {
    this.play.close();
  }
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
