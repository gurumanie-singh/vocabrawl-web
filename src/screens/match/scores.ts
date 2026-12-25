import { CrackGame } from '../../games/crack.ts';
import { GridGame } from '../../games/grid.ts';
import type { Standing } from '../../games/ranking.ts';
import type { Seat } from '../../match/players.ts';
import type { Room } from '../../match/room.ts';
import { record } from '../../store/record.ts';
import { capitalized, number, result, summary, TITLE } from '../../text.ts';
import { closeButton } from '../../ui/controls.ts';
import { h } from '../../ui/dom.ts';
import { isStill } from '../../ui/motion.ts';
import { avatar } from '../../ui/players.ts';
import { edge } from '../../ui/theme.ts';
import { letterTile } from '../../ui/tiles.ts';
import type { View } from '../match.ts';
import { confetti } from './confetti.ts';

/** Results after each round, and the running total in a brawl. */
export class ScoresView implements View {
  readonly el: HTMLElement;
  readonly top: Element;
  private readonly shownAt = performance.now();

  constructor(private readonly room: Room, private readonly actions: { leave: () => void; done: () => void; next: () => void }) {
    const { leave, done, next } = actions;
    const winners = this.winners();
    const isAlone = room.seats.length === 1;
    this.top = h('section', { class: 'result' }, edge(),
      closeButton(room.isLastRound ? done : leave),
      h('div', { class: 'winners', 'aria-hidden': 'true' }, ...winners.slice(0, 3).map((seat) => avatar(seat.mark))),
      h('h1', { class: 'display', tabindex: -1 }, this.headline(winners)),
      h('p', {}, this.caption()));
    this.el = h('div', { class: 'scores' }, this.top,
      h('div', { class: 'details' },
        !isAlone && h('ol', {}, ...this.rows()),
        this.answers(),
        h('div', { class: 'go' },
          h('button', { type: 'button', class: 'button main', onclick: next }, room.isLastRound ? 'Play again' : 'Next round'),
          room.isLastRound && h('button', { type: 'button', class: 'quiet-button', onclick: done }, 'Done'))),
      this.isYours(winners) && !isAlone && !isStill() && confetti());
  }

  key(key: string): boolean {
    // Not straight away: it may have been meant for the game that just ended.
    if (key !== 'Enter' || performance.now() - this.shownAt < 1000) return false;
    this.actions.next();
    return true;
  }

  /** After the last round of a brawl, what matters is who won the brawl. */
  private winners(): Seat[] {
    const { room } = this;
    if (!room.isSeries || !room.isLastRound) return room.round.standings.filter(({ place }) => place === 1).map(({ id }) => room.seat(id));
    const [best] = room.leaderboard;
    return room.leaderboard.filter((seat) => seat.points === best!.points && seat.wins === best!.wins);
  }

  /** True when the player of a solo game is among the winners. */
  private isYours(winners: Seat[]): boolean {
    return this.room.style === 'solo' && winners.some((seat) => seat.skill === null);
  }

  private headline(winners: Seat[]): string {
    const { round, seats } = this.room;
    if (seats.length === 1) {
      const { score, steps, isSolved } = round.standings[0]!.progress;
      if (round.game !== 'crack') return `${number(score)} points`;
      return isSolved ? `Got it in ${steps}` : 'Not this time';
    }
    if (winners.length > 1) return 'It’s a tie';
    return this.isYours(winners) ? 'You win' : `${winners[0]!.name} wins`;
  }

  private caption(): string {
    const { round, seats, games, isSeries, isLastRound } = this.room;
    const title = TITLE[round.game];
    if (seats.length === 1) {
      // Nobody to beat but yourself.
      const { progress } = round.standings[0]!;
      const line = progress.isSolved || round.game !== 'crack' ? summary(round.game, progress) : title;
      const totals = record().totals[round.game];
      if (!totals || totals.played < 2 || totals.best === 0) return line;
      return `${line}. ${totals.best <= progress.score ? 'That’s your best.' : `Your best is ${number(totals.best)}.`}`;
    }
    if (!isSeries) return title;
    return isLastRound ? `After ${games.length} rounds` : `${title}, round ${round.index + 1} of ${games.length}`;
  }

  private rows(): HTMLElement[] {
    const { room } = this;
    const { round, leaderboard, isSeries } = room;
    const row = (seat: Seat, place: number, { progress }: Standing, value: string, gained = 0) =>
      h('li', { class: room.style === 'solo' && seat.skill === null ? 'yours' : '' },
        h('span', { class: 'rank' }, String(place)),
        avatar(seat.mark),
        h('span', { class: 'who' }, h('b', {}, seat.name), h('span', {}, summary(round.game, progress))),
        gained > 0 && h('span', { class: 'gained' }, `+${gained}`),
        h('span', { class: 'value' }, value));
    if (!isSeries) return round.standings.map((standing) => row(room.seat(standing.id), standing.place, standing, result(round.game, standing.progress)));
    // In a brawl the order is the running total.
    return leaderboard.map((seat) => {
      const ahead = leaderboard.filter((other) => other.points > seat.points || (other.points === seat.points && other.wins > seat.wins)).length;
      const standing = round.standings.find(({ id }) => id === seat.id)!;
      return row(seat, ahead + 1, standing, String(seat.points), standing.points);
    });
  }

  /** The answer, or the best words on the board. */
  private answers(): HTMLElement | null {
    const { round, bank } = this.room;
    if (round.game === 'crack') {
      const { answer } = CrackGame.deal(round.seed, bank);
      return h('div', { class: 'answers' }, h('h2', {}, 'The word'),
        h('div', { class: 'answer', role: 'img', 'aria-label': answer }, ...[...answer].map((letter) => letterTile(letter, 'sage'))));
    }
    if (round.game === 'grid') {
      const words = GridGame.deal(round.seed, bank).everydayWords.slice(0, 3);
      return h('div', { class: 'answers' }, h('h2', {}, 'Longest on the board'), h('p', {}, words.map(capitalized).join(', ')));
    }
    return null;
  }
}
