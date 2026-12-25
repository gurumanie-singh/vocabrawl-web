import { BOT_LEVELS, skillFor } from '../bots/skill.ts';
import { MAX_PLAYERS } from '../games/game.ts';
import { cleanName, LONGEST_NAME, people, withBots } from '../match/players.ts';
import { brawl, randomSeed, Room, type Style } from '../match/room.ts';
import { record, update, withRound } from '../store/record.ts';
import { type Choice, detail, fewestBots, LEVEL, TITLE } from '../text.ts';
import { Art } from '../ui/art.ts';
import { choiceRow, closeButton } from '../ui/controls.ts';
import { h, setText, svg } from '../ui/dom.ts';
import { avatar } from '../ui/players.ts';
import { edge } from '../ui/theme.ts';
import { legend } from '../ui/tiles.ts';
import { loadBank } from '../words/load.ts';
import type { Screen } from './screen.ts';

const WAYS: Record<Style, { title: string; hint: string; icon: string }> = {
  solo: { title: 'Bots', hint: 'Any time', icon: 'M12 2.5v4M8 6.5h8a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-5a4 4 0 0 1 4-4ZM9 12.5v1m6-1v1' },
  pass: { title: 'Pass it around', hint: '2 to 4 people', icon: 'M4 11a8 8 0 0 1 14-4l2 2m0-5v5h-5m5 4a8 8 0 0 1-14 4l-2-2m0 5v-5h5' },
};

/** Choosing who to play with. One way is open at a time, and one button starts it. */
export class SetupScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: HTMLElement;
  private way = record().way;
  private level = record().level;
  private bots: number;
  private names = [...record().names];
  private readonly start = h('button', { type: 'button', class: 'button main', onclick: () => void this.play() }, 'Play');
  private readonly problem = h('p', { class: 'problem', role: 'status' });
  private isStarting = false;
  private isClosed = false;

  constructor(private readonly choice: Choice, private readonly onClose: () => void, private readonly onStart: (room: Room) => void) {
    this.bots = Math.max(record().bots, fewestBots(choice));
    this.top = h('section', { class: 'banner', 'data-game': choice },
      // The other two are more than one colour along the top.
      choice !== 'brawl' && choice !== 'duel' && edge(),
      h('div', { class: 'face' }, h('span', { class: 'art-box' }, new Art(choice).el), h('h1', { class: 'name display', tabindex: -1 }, TITLE[choice])),
      h('p', {}, detail(choice)),
      closeButton(onClose));
    this.el = h('main', { class: 'setup' }, this.top,
      h('div', { class: 'options' },
        (choice === 'crack' || choice === 'duel') && legend(),
        h('div', { class: 'ways', role: 'radiogroup', 'aria-label': 'Who’s playing' }, this.wayRow('solo', this.botOptions()), this.wayRow('pass', this.peopleOptions())),
        h('div', { class: 'go' }, this.problem, this.start)));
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

  private peopleOptions(): HTMLElement {
    const list = h('div', { class: 'names' });
    const draw = () => list.replaceChildren(...this.names.map((name, index) => h('label', {}, avatar(index), h('input', {
      type: 'text', value: name, placeholder: `Player ${index + 1}`, 'aria-label': `Name of player ${index + 1}`,
      maxlength: LONGEST_NAME, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'data-1p-ignore': true, 'data-lpignore': true,
      oninput: (event: InputEvent) => (this.names[index] = (event.target as HTMLInputElement).value),
      onkeydown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return;
        // On to the next name, and never straight into the game.
        event.preventDefault();
        const input = event.target as HTMLInputElement;
        const next = list.querySelectorAll('input')[index + 1];
        if (next) next.focus();
        else input.blur();
      },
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
    setText(this.start, this.way === 'solo' && this.bots === 0 ? 'Play alone' : 'Play');
  }

  private async play(): Promise<void> {
    if (this.isStarting) return;
    this.isStarting = true;
    setText(this.problem, '');
    const slow = setTimeout(() => {
      setText(this.start, 'Getting the words');
      this.start.disabled = true;
    }, 150);
    try {
      const bank = await loadBank();
      if (this.isClosed) return;
      const { choice, way, level } = this;
      update({ way, level, bots: this.bots, names: this.names.map((name) => cleanName(name, '')) });
      const skill = () => skillFor(level, record().rating);
      const seats = way === 'solo' ? withBots(record().mark, this.bots, skill()) : people(this.names);
      this.onStart(new Room({
        style: way, seats, bank, skill,
        games: choice === 'brawl' ? brawl(randomSeed()) : [choice],
        isMix: choice === 'brawl',
        // Only games against bots, or alone, count as yours.
        onFinish: (round) => way === 'solo' && update(withRound(record(), round.game, round.standings, seats)),
      }));
    } catch {
      setText(this.problem, 'The words didn’t load. Check your connection and try again.');
    } finally {
      clearTimeout(slow);
      this.isStarting = this.start.disabled = false;
      this.nameStart();
    }
  }

  key(key: string): boolean {
    if (key === 'Enter') void this.play();
    else if (key === 'Escape') this.onClose();
    else return false;
    return true;
  }

  close(): void {
    this.isClosed = true;
  }
}
