import { hasHiddenWord, MAX_PLAYERS } from '../../games/game.ts';
import type { OnlineRoom } from '../../online/room.ts';
import { type Choice, CHOICES, TITLE } from '../../text.ts';
import { banner } from '../../ui/banner.ts';
import { codeTiles } from '../../ui/code.ts';
import { lettersRow, startRow } from '../../ui/controls.ts';
import { h, setText } from '../../ui/dom.ts';
import { move, spring } from '../../ui/motion.ts';
import { avatar } from '../../ui/players.ts';
import type { View } from '../match.ts';

export interface LobbyActions {
  leave: () => void;
  start: () => void;
  /** The game, and so the colour at the top, has changed. */
  onTop: () => void;
  teach: (choice: Choice) => void;
}

const isTouch = matchMedia('(pointer: coarse)');

/** Friends coming in, before a match. */
export class LobbyView implements View {
  readonly el: HTMLElement;
  top: HTMLElement;
  private choice: Choice;
  private letters;
  private readonly title = h('h2', { class: 'display' });
  private readonly text = h('p', { role: 'status' });
  private readonly list = h('ul', { class: 'players' });
  private readonly games = h('div', { class: 'games', role: 'radiogroup', 'aria-label': 'What to play', hidden: true });
  private readonly lengths: HTMLElement;
  private readonly change = h('button', { type: 'button', class: 'text-button', 'aria-expanded': 'false', onclick: () => this.toggleGames() }, 'Change game');
  private readonly start: HTMLButtonElement;
  private readonly known = new Set<string>();
  private shown = '';

  constructor(private readonly room: OnlineRoom, private readonly link: string, private readonly actions: LobbyActions) {
    this.choice = room.choice;
    this.letters = room.letters;
    this.top = this.face();
    this.lengths = lettersRow(room.letters, (letters) => {
      room.choose(room.choice, letters);
      this.update();
    });
    this.start = h('button', { type: 'button', class: 'button main', onclick: actions.start }, 'Start');
    this.games.append(...CHOICES.map((choice) => h('label', { 'data-game': choice },
      h('input', { type: 'radio', name: 'game', class: 'sr', checked: choice === room.choice, onchange: () => {
        room.choose(choice);
        this.update();
      }, onclick: (event: MouseEvent) => event.detail > 0 && this.toggleGames() }),
      h('span', { class: 'display' }, TITLE[choice]))));
    this.el = h('div', { class: 'setup lobby' }, this.top,
      h('div', { class: 'options' },
        h('header', {}, this.title, this.text),
        h('div', { class: 'invite' }, codeTiles(room.code), this.shareButton()),
        this.list,
        h('div', { class: 'go' }, this.games, this.lengths, this.change, startRow(this.start, () => actions.teach(this.choice)))));
    this.update();
  }

  private face(): HTMLElement {
    return banner(this.choice, this.actions.leave, this.letters);
  }

  /** On a phone this opens the usual ways to send something. On a computer it copies the link. */
  private shareButton(): HTMLElement {
    const canShare = isTouch.matches && 'share' in navigator;
    const name = canShare ? 'Send the link' : 'Copy the link';
    let resetting: ReturnType<typeof setTimeout> | undefined;
    const button = h('button', { type: 'button', class: 'tool', onclick: async () => {
      if (canShare) return navigator.share({ title: 'Vocabrawl', text: `Play ${TITLE[this.room.choice]} with me`, url: this.link }).catch(() => {});
      const isCopied = await navigator.clipboard.writeText(this.link).then(() => true, () => false);
      setText(button, isCopied ? 'Copied' : 'It’s the address of this page');
      clearTimeout(resetting);
      resetting = setTimeout(() => setText(button, name), 2500);
    } }, name);
    return button;
  }

  private toggleGames(): void {
    this.games.hidden = !this.games.hidden;
    this.change.setAttribute('aria-expanded', String(!this.games.hidden));
    if (!this.games.hidden) move(this.games, [{ opacity: 0, translate: '0 -8px' }, {}], spring('quick'));
  }

  update(): void {
    const { room } = this;
    if (room.choice !== this.choice || room.letters !== this.letters) {
      this.choice = room.choice;
      this.letters = room.letters;
      const next = this.face();
      this.top.replaceWith(next);
      this.top = next;
      this.actions.onTop();
      for (const [index, input] of this.games.querySelectorAll('input').entries()) input.checked = CHOICES[index] === room.choice;
    }
    const { title, text } = this.words();
    setText(this.title, title);
    setText(this.text, text);
    this.change.hidden = !room.isHost;
    if (!room.isHost) this.games.hidden = true;
    this.lengths.hidden = this.games.hidden || room.choice === 'brawl' || !hasHiddenWord(room.choice);
    this.start.hidden = !room.isHost;
    this.start.disabled = !room.canStart;
    this.drawPlayers();
  }

  private words(): { title: string; text: string } {
    const { room } = this;
    const title = room.isHost ? 'Your room' : room.host ? `${room.host.name}’s room` : 'Nearly there';
    if (!room.isConnected) return { title, text: 'Reconnecting' };
    if (room.isHost) return { title, text: room.present.length < 2 ? 'Send the link, or read out the code. They work for 24 hours.' : 'Start when everyone’s here.' };
    if (!room.host) return { title, text: 'This takes a few seconds.' };
    return { title, text: room.host.presence === 'here' ? `${room.host.name} will start when everyone’s here.` : `${room.host.name} is away for a moment.` };
  }

  private drawPlayers(): void {
    const { present } = this.room;
    const now = present.map(({ id, name, mark, presence }) => `${id} ${name} ${mark} ${presence}`).join();
    if (now === this.shown) return;
    this.shown = now;
    const rows = present.map(({ id, mark, presence }) => {
      const row = h('li', { class: presence === 'here' ? '' : 'away' }, avatar(mark), h('b', {}, this.room.nameOf(id)), presence !== 'here' && h('span', {}, 'Away'));
      return { id, row };
    });
    this.list.replaceChildren(...rows.map(({ row }) => row));
    if (present.length < MAX_PLAYERS) {
      this.list.append(h('li', { class: 'empty' }, h('span', { class: 'slot display', 'aria-hidden': 'true' }, '?'), h('span', {}, present.length < 2 ? 'Waiting for someone' : 'Room for more')));
    }
    for (const { id, row } of rows) {
      if (!this.known.has(id) && this.known.size > 0) move(row, [{ opacity: 0, scale: 0.9 }, {}], spring('settle'));
      this.known.add(id);
    }
  }

  key(key: string): boolean {
    if (key !== 'Enter' || !this.room.canStart) return false;
    this.actions.start();
    return true;
  }
}
