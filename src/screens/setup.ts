import { BOT_LEVELS, skillFor } from '../bots/skill.ts';
import { hasHiddenWord, MAX_PLAYERS } from '../games/game.ts';
import { cleanName, people, withBots } from '../match/players.ts';
import { brawl, randomSeed, Room, type Style } from '../match/room.ts';
import { open } from '../online/enter.ts';
import type { OnlineRoom } from '../online/room.ts';
import { ratingFor, record, update, withRound } from '../store/record.ts';
import { type Choice, fewestBots, LEVEL } from '../text.ts';
import { banner } from '../ui/banner.ts';
import { choiceRow, lettersRow, nameField, startRow } from '../ui/controls.ts';
import { h, setText, svg } from '../ui/dom.ts';
import { avatar } from '../ui/players.ts';
import { loadBank, OutOfDate, reload } from '../words/load.ts';
import type { Screen } from './screen.ts';

const WAYS: Record<Style, { title: string; hint: string; icon: string }> = {
  solo: { title: 'Bots', hint: 'Any time', icon: 'M12 2.5v4M8 6.5h8a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4ZM9 12.5v1m6-1v1' },
  online: { title: 'Friends online', hint: 'Send them a link', icon: 'M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 6m2 4a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 18' },
  pass: { title: 'Pass it around', hint: '2 to 4 people', icon: 'M4 11a8 8 0 0 1 14-4l2 2m0-5v5h-5m5 4a8 8 0 0 1-14 4l-2-2m0 5v-5h5' },
};

export interface SetupActions {
  close: () => void;
  start: (room: Room) => void;
  /** A room is open, and friends can come in. */
  open: (room: OnlineRoom) => void;
  teach: (choice: Choice) => void;
}

/** Choosing who to play with. One way is open at a time, and one button starts it. */
export class SetupScreen implements Screen {
  readonly el: HTMLElement;
  top: HTMLElement;
  private letters = record().letters;
  private way = record().way;
  private level = record().level;
  private bots: number;
  private name = record().name;
  private names = [...record().names];
  private readonly start = h('button', { type: 'button', class: 'button main', onclick: () => void this.go() }, 'Play');
  private readonly problem = h('p', { class: 'problem', role: 'status' });
  private isStarting = false;
  private isClosed = false;

  constructor(private readonly choice: Choice, private readonly actions: SetupActions) {
    this.bots = Math.max(record().bots, fewestBots(choice));
    this.top = banner(choice, actions.close, this.letters);
    this.el = h('main', { class: 'setup' }, this.top,
      h('div', { class: 'options' },
        choice !== 'brawl' && hasHiddenWord(choice) && lettersRow(this.letters, (letters) => {
          this.letters = letters;
          const next = banner(choice, actions.close, letters);
          this.top.replaceWith(next);
          this.top = next;
        }),
        h('div', { class: 'ways', role: 'radiogroup', 'aria-label': 'Who’s playing' },
          this.wayRow('solo', this.botOptions()), this.wayRow('online', this.onlineOptions()), this.wayRow('pass', this.peopleOptions())),
        h('div', { class: 'go' }, this.problem, startRow(this.start, () => actions.teach(choice)))));
    this.nameStart();
    // Most of the wait is over by the time anyone has chosen.
    loadBank().catch(() => {});
  }

  private wayRow(way: Style, options: HTMLElement): HTMLElement {
    const { title, hint, icon } = WAYS[way];
    return h('div', { class: 'way' },
      h('label', {},
        h('input', {
          type: 'radio', name: 'way', class: 'sr', checked: way === this.way,
          onchange: () => {
            this.way = way;
            this.nameStart();
          },
        }),
        svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: icon })),
        h('b', {}, title), h('span', { class: 'hint' }, hint)),
      h('div', { class: 'inside' }, options));
  }

  private botOptions(): HTMLElement {
    const about = h('p', {}, LEVEL[this.level].detail);
    const fewest = fewestBots(this.choice);
    return h('div', {},
      choiceRow({
        label: 'How good the bots are', options: BOT_LEVELS, title: (level) => LEVEL[level].title, selected: this.level,
        onPick: (level) => {
          this.level = level;
          setText(about, LEVEL[level].detail);
        },
      }),
      about,
      h('div', { class: 'count' }, h('b', {}, 'How many'), choiceRow({
        label: 'How many bots', options: [0, 1, 2, 3].filter((count) => count >= fewest), title: (count) => (count === 0 ? 'None' : String(count)),
        selected: this.bots, isCompact: true,
        onPick: (count) => {
          this.bots = count;
          this.nameStart();
        },
      })));
  }

  private onlineOptions(): HTMLElement {
    return h('div', {},
      h('div', { class: 'names' }, h('label', {}, avatar(record().mark), nameField({ value: this.name, label: 'Your name', onInput: (name) => (this.name = name) }))),
      h('p', {}, `You’ll get a link to send. Up to ${MAX_PLAYERS} can play, each on their own phone or computer.`));
  }

  private peopleOptions(): HTMLElement {
    const list = h('div', { class: 'names' });
    const draw = () => list.replaceChildren(...this.names.map((name, index) => h('label', {}, avatar(index), nameField({
      value: name, label: `Name of player ${index + 1}`, placeholder: `Player ${index + 1}`,
      onInput: (typed) => (this.names[index] = typed),
      onEnter: (input) => (list.querySelectorAll('input')[index + 1] ?? { focus: () => input.blur() }).focus(),
    }))));
    draw();
    return h('div', {},
      choiceRow({
        label: 'How many people', options: Array.from({ length: MAX_PLAYERS - 1 }, (_, index) => index + 2), title: (count) => `${count} players`, selected: this.names.length,
        onPick: (count) => {
          this.names = Array.from({ length: count }, (_, index) => this.names[index] ?? '');
          draw();
        },
      }),
      list);
  }

  private nameStart(): void {
    setText(this.start, this.way === 'online' ? 'Open a room' : this.way === 'solo' && this.bots === 0 ? 'Play alone' : 'Play');
  }

  private async go(): Promise<void> {
    if (this.isStarting) return;
    this.isStarting = true;
    const { way } = this;
    update({ way, letters: this.letters, level: this.level, bots: this.bots, name: cleanName(this.name, ''), names: this.names.map((name) => cleanName(name, '')) });
    setText(this.problem, '');
    const slow = setTimeout(() => {
      setText(this.start, way === 'online' ? 'Opening the room' : 'Getting the words');
      this.start.disabled = true;
    }, 150);
    try {
      if (way === 'online') await this.open();
      else await this.play(way);
    } catch (problem) {
      if (problem instanceof OutOfDate && reload()) return;
      setText(this.problem, `${way === 'online' ? 'The room couldn’t be opened' : 'The words didn’t load'}. Check your connection and try again.`);
    } finally {
      clearTimeout(slow);
      this.isStarting = this.start.disabled = false;
      this.nameStart();
    }
  }

  private async play(style: 'solo' | 'pass'): Promise<void> {
    const bank = await loadBank();
    if (this.isClosed) return;
    const { choice, level } = this;
    const seats = style === 'solo' ? withBots(record().mark, this.bots, 0) : people(this.names);
    this.actions.start(new Room({
      style, seats, bank, skill: (game) => skillFor(level, ratingFor(record(), game)), isMatched: level === 'adaptive',
      games: choice === 'brawl' ? brawl(randomSeed()) : [choice],
      isMix: choice === 'brawl',
      letters: this.letters,
      // On a shared screen, nobody knows whose results they'd be.
      onFinish: (round) => style === 'solo' && update(withRound(record(), round.game, round.standings, seats[0]!.id, seats)),
    }).start());
  }

  private async open(): Promise<void> {
    const room = await open(this.choice, this.letters);
    if (this.isClosed) room.leave();
    else if (room.ending) throw new Error(room.ending);
    else this.actions.open(room);
  }

  key(key: string): boolean {
    if (key === 'Enter') void this.go();
    else if (key === 'Escape') this.actions.close();
    else return false;
    return true;
  }

  close(): void {
    this.isClosed = true;
  }
}
