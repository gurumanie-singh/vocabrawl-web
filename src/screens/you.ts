import { type Game, GAMES, isTurnBased } from '../games/game.ts';
import { cleanName, MARKS } from '../match/players.ts';
import type { Router } from '../router.ts';
import { played, record, resetResults, update, won } from '../store/record.ts';
import { number, TITLE } from '../text.ts';
import { choiceRow, closeButton, nameField } from '../ui/controls.ts';
import { h } from '../ui/dom.ts';
import { move, spring } from '../ui/motion.ts';
import { avatar } from '../ui/players.ts';
import { type Appearance, appearance, APPEARANCES, setAppearance } from '../ui/theme.ts';
import type { Screen } from './screen.ts';

const LOOKS: Record<Appearance, string> = { auto: 'Automatic', light: 'Light', dark: 'Dark' };

/** Your mark, your results, and the settings. */
export class YouScreen implements Screen {
  readonly el: HTMLElement;
  readonly top: Element;
  private readonly results = h('section');

  constructor(private readonly router: Router, onLook: () => void) {
    this.el = this.top = h('main', { class: 'page' },
      closeButton(() => router.close()),
      h('div', { class: 'column' },
        this.identity(),
        this.results,
        h('section', {}, h('h2', {}, 'Appearance'), choiceRow({
          label: 'Appearance', options: APPEARANCES, title: (option) => LOOKS[option], selected: appearance(),
          onPick: (option) => {
            setAppearance(option);
            onLook();
          },
        })),
        h('p', {}, h('a', {
          href: router.address('about'),
          onclick: (event: MouseEvent) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            router.open('about');
          },
        }, 'About Vocabrawl'))));
    this.draw();
  }

  private identity(): HTMLElement {
    const place = h('div', { class: 'portrait' }, avatar(record().mark));
    const marks = h('div', { class: 'marks', role: 'radiogroup', 'aria-label': 'Your mark' }, ...MARKS.map((mark, index) => h('label', {},
      h('input', {
        type: 'radio', name: 'mark', class: 'sr', checked: index === record().mark, 'aria-label': mark,
        onchange: () => {
          update({ mark: index });
          place.replaceChildren(avatar(index));
          move(place.firstElementChild!, [{ scale: 0.8 }, { scale: 1 }], spring('settle'));
        },
      }), avatar(index))));
    const name = nameField({ value: record().name, label: 'Your name', onInput: (typed) => update({ name: cleanName(typed, '') }) });
    name.classList.add('display');
    return h('section', { class: 'identity' }, place, h('div', {}, h('h1', { class: 'sr', tabindex: -1 }, 'You'), name, h('p', {}, 'What friends see online')), marks);
  }

  private draw(): void {
    const mine = record();
    const figure = (value: number, label: string) => h('div', {}, h('b', { class: 'display' }, number(value)), h('span', {}, label));
    const line = (game: Game) => {
      const totals = mine.totals[game]!;
      return h('li', {},
        h('i', { 'data-game': game, 'aria-hidden': 'true' }), h('b', {}, TITLE[game]),
        h('span', {}, `${number(totals.won)} of ${number(totals.played)} won`),
        // Turn-based games are won by beating the others, so their points say little.
        h('span', { class: 'best' }, isTurnBased(game) || totals.best === 0 ? '' : `Best ${number(totals.best)}`));
    };
    const count = played(mine);
    this.results.replaceChildren(
      h('div', { class: 'figures' }, figure(count, 'Played'), figure(won(mine), 'Won'), figure(mine.bestStreak, 'Best streak')),
      count > 0 ? h('ul', { class: 'lines' }, ...GAMES.filter((game) => mine.totals[game]).map(line)) : h('p', {}, 'Your games are counted here, except the ones on a shared screen. They’re kept in this browser only.'),
      ...(count > 0 ? [this.reset()] : []));
  }

  /** Asks once more before throwing anything away. */
  private reset(): HTMLElement {
    const button = (name: string, action: () => void) => h('button', { type: 'button', class: 'text-button', onclick: action }, name);
    const row: HTMLElement = h('div', { class: 'reset' });
    const ask = button('Reset results', () => {
      row.replaceChildren(h('span', {}, 'Reset all results?'), button('Reset', () => {
        resetResults();
        this.draw();
      }), button('Keep them', () => row.replaceChildren(ask)));
      row.querySelector('button')?.focus();
    });
    row.append(ask);
    return row;
  }

  key(key: string): boolean {
    if (key !== 'Escape') return false;
    this.router.close();
    return true;
  }
}
