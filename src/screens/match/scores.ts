import { CrackGame } from '../../games/crack.ts';
import { FlockGame } from '../../games/flock.ts';
import { GridGame } from '../../games/grid.ts';
import type { Standing } from '../../games/ranking.ts';
import type { Seat } from '../../match/players.ts';
import type { Room } from '../../match/room.ts';
import { OnlineRoom } from '../../online/room.ts';
import { record } from '../../store/record.ts';
import { asking, capitalized, deserted, number, result, summary, TITLE, waitingFor } from '../../text.ts';
import { closeButton } from '../../ui/controls.ts';
import { h, setText } from '../../ui/dom.ts';
import { isStill } from '../../ui/motion.ts';
import { avatar } from '../../ui/players.ts';
import { edge } from '../../ui/theme.ts';
import { groupBar, letterTile } from '../../ui/tiles.ts';
import type { View } from '../match.ts';
import { confetti } from './confetti.ts';

/** Results after each round, and the running total in a brawl. */
export class ScoresView implements View {
  readonly el: HTMLElement;
  readonly top: Element;
  private readonly shownAt = performance.now();
  private readonly next: HTMLButtonElement;
  /** Online, something is said about the others here. */
  private readonly others = h('p', { class: 'others', role: 'status' });
  private readonly change: HTMLButtonElement;
  private readonly done: HTMLButtonElement;

  constructor(private readonly room: Room, private readonly actions: { leave: () => void; done: () => void; next: () => void; change: () => void }) {
    const { leave, done, next, change } = actions;
    const winners = this.winners();
    const isAlone = room.round.standings.length === 1;
    this.next = h('button', { type: 'button', class: 'button main', onclick: next });
    this.change = h('button', { type: 'button', class: 'quiet-button', onclick: change }, 'Change game');
    this.done = h('button', { type: 'button', class: 'quiet-button', onclick: done }, 'Done');
    this.top = h('section', { class: 'result' }, edge(),
      closeButton(room.isLastRound ? done : leave),
      h('div', { class: 'winners', 'aria-hidden': 'true' }, ...winners.slice(0, 3).map((seat) => avatar(seat.mark))),
      h('h1', { class: 'display', tabindex: -1 }, this.headline(winners)),
      h('p', {}, this.caption()));
    this.el = h('div', { class: 'scores' }, this.top,
      h('div', { class: 'details' },
        !isAlone && h('ol', {}, ...this.rows()),
        this.answers(),
        h('div', { class: 'go' }, this.next, this.others, this.change, this.done)),
      this.isYours(winners) && !isAlone && !isStill() && confetti());
    this.update();
  }

  /** Online, the next round starts when everyone is ready, or by itself after a while. */
  update(): void {
    const { room } = this;
    const online = room instanceof OnlineRoom ? room : null;
    if (online?.ending === 'everyoneLeft') return this.part(online);
    const hasChair = online?.hasChair ?? true;
    this.next.disabled = !hasChair || (online?.isReady ?? false);
    setText(this.next, !hasChair ? 'You’re in next round' : this.next.disabled ? waitingFor(this.busy(online!)) : room.isLastRound ? 'Play again' : 'Next round');
    setText(this.others, online ? this.news(online) : '');
    this.others.hidden = this.others.textContent === '';
    this.change.hidden = !online?.isHost || !room.isLastRound;
    this.done.hidden = !room.isLastRound;
  }

  /** Who hasn't said that they're ready. */
  private busy(online: OnlineRoom): string[] {
    const names = online.waitingFor.filter(({ id }) => id !== online.me).map(({ name }) => name);
    return names.length > 0 ? names : ['the others'];
  }

  private news(online: OnlineRoom): string {
    if (!online.isConnected) return 'Reconnecting';
    const { startsIn, asking: others, isReady } = online;
    if (startsIn === null) return '';
    const wish = others.length > 0 && !isReady ? `${asking(others.map(({ name }) => name))}. ` : '';
    return `${wish}Starts by itself in ${Math.ceil(startsIn)}`;
  }

  /** Nobody is left to play another round with. */
  private part({ others, isLastRound }: OnlineRoom): void {
    if (this.next.hidden) return;
    const { title } = deserted(others.map(({ name }) => name), true);
    setText(this.others, isLastRound ? `${title}.` : `${title}, so the match is over.`);
    this.others.hidden = false;
    this.next.hidden = this.change.hidden = true;
    setText(this.done, 'Back to home');
    this.done.className = 'button main';
    this.done.hidden = false;
  }

  key(key: string): boolean {
    // Not straight away: it may have been meant for the game that just ended.
    if (key !== 'Enter' || this.next.disabled || performance.now() - this.shownAt < 1000) return false;
    if (this.next.hidden) this.actions.done();
    else this.actions.next();
    return true;
  }

  /** After the last round of a brawl, what matters is who won the brawl. */
  private winners(): Seat[] {
    const { room } = this;
    if (!room.isSeries || !room.isLastRound) return room.round.standings.filter(({ place }) => place === 1).map(({ id }) => room.seat(id));
    const [best] = room.leaderboard;
    return room.leaderboard.filter((seat) => seat.points === best!.points && seat.wins === best!.wins);
  }

  /** True when this screen's player is among the winners. */
  private isYours(winners: Seat[]): boolean {
    return winners.some(({ id }) => id === this.room.me);
  }

  private headline(winners: Seat[]): string {
    const { round } = this.room;
    if (round.standings.length === 1) {
      const { score, steps, isSolved } = round.standings[0]!.progress;
      if (round.game !== 'crack') return `${number(score)} points`;
      return isSolved ? `Got it in ${steps}` : 'Not this time';
    }
    if (winners.length > 1) return 'It’s a tie';
    return this.isYours(winners) ? 'You win' : `${winners[0]!.name} wins`;
  }

  private caption(): string {
    const { round, games, isSeries, isLastRound } = this.room;
    const title = TITLE[round.game];
    if (round.standings.length === 1) {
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
    const row = ({ id, mark }: Seat, place: number, standing: Standing | undefined, value: string, gained = 0) =>
      h('li', { class: id === room.me ? 'yours' : '' },
        h('span', { class: 'rank' }, String(place)),
        avatar(mark),
        h('span', { class: 'who' }, h('b', {}, room.nameOf(id)),
          h('span', {}, !standing ? 'Sat this one out' : standing.left ? 'Left early' : summary(round.game, standing.progress))),
        gained > 0 && h('span', { class: 'gained' }, `+${gained}`),
        h('span', { class: 'value' }, value));
    if (!isSeries) return round.standings.map((standing) => row(room.seat(standing.id), standing.place, standing, standing.left ? '' : result(round.game, standing.progress)));
    // In a brawl the order is the running total.
    return leaderboard.map((seat) => {
      const ahead = leaderboard.filter((other) => other.points > seat.points || (other.points === seat.points && other.wins > seat.wins)).length;
      const standing = round.standings.find(({ id }) => id === seat.id);
      return row(seat, ahead + 1, standing, String(seat.points), standing?.points);
    });
  }

  /** The answer, or the best words on the board. */
  private answers(): HTMLElement | null {
    const { round, bank } = this.room;
    if (round.game === 'crack') {
      const { answer } = CrackGame.deal(round.seed, bank, round.letters);
      return h('div', { class: 'answers' }, h('h2', {}, 'The word'),
        h('div', { class: 'answer', role: 'img', 'aria-label': answer }, ...[...answer].map((letter) => letterTile(letter, 'sage'))));
    }
    if (round.game === 'grid') {
      const words = GridGame.deal(round.seed, bank).everydayWords.slice(0, 3);
      return h('div', { class: 'answers' }, h('h2', {}, 'Longest on the board'), h('p', {}, words.map(capitalized).join(', ')));
    }
    if (round.game === 'flock') {
      const { groups } = FlockGame.deal(round.seed, bank);
      return h('div', { class: 'answers' }, h('h2', {}, 'The groups'), h('div', { class: 'groups' }, ...groups.map(groupBar)));
    }
    return null;
  }
}
