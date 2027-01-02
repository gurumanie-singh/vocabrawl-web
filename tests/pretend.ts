// Several pages in one test, joined by a database that can be slow, or out of reach for some of them.
// Time is imaginary, so a three-minute match takes moments.

import { type Beat, beatAt, botBeats, decideDuel, decideFuse } from '../src/bots/run.ts';
import { isTurnBased, type Progress, progress, TIME_LIMIT } from '../src/games/game.ts';
import { SeededRandom } from '../src/games/random.ts';
import { type OnlineOptions, OnlineRoom } from '../src/online/room.ts';
import { type Heard, NoSuchRoom, type Wire } from '../src/online/wire.ts';
import { bank } from './bank.ts';

interface Entry {
  says: string;
  at: number;
  hasClosed: boolean;
}

/** How long a message takes in each direction, in seconds. */
export type Quality = [least: number, most: number];
export const GOOD: Quality = [0.01, 0.06], POOR: Quality = [0.1, 0.6], AWFUL: Quality = [0.05, 2];

export class PretendNetwork {
  now = 0;
  readonly random: SeededRandom;
  readonly pages: Page[] = [];
  readonly entries = new Map<string, Entry>();
  isOpened = false;
  largest = 0;
  private due: { at: number; order: number; go: () => void }[] = [];
  private order = 0;

  constructor(seed: number, public quality: Quality = GOOD) {
    this.random = new SeededRandom(seed, 'network');
  }

  /** The time of day, for everyone alike. */
  readonly today = (): number => 1_800_000_000_000 + this.now * 1000;

  /** Opens a page in the room, with someone at it. The first one opens the room. */
  add(options: Partial<OnlineOptions> = {}, skill = 0.6): Page {
    const page = new Page(this, `player${this.pages.length + 1}`, skill, options);
    this.pages.push(page);
    return page;
  }

  delay(): number {
    const [least, most] = this.quality;
    return least + this.random.unit() * (most - least);
  }

  later(seconds: number, go: () => void): void {
    this.due.push({ at: this.now + seconds, order: this.order++, go });
  }

  /** Something in the database has changed. Everyone hears about it, each in their own time. */
  change(id: string, entry: Entry | null): void {
    if (entry) this.entries.set(id, entry);
    else this.entries.delete(id);
    this.largest = Math.max(this.largest, entry?.says.length ?? 0);
    for (const page of this.pages) page.wire.deliver(id, entry);
  }

  step(): void {
    this.now += 0.1;
    const ready = this.due.filter(({ at }) => at <= this.now).sort((a, b) => a.at - b.at || a.order - b.order);
    this.due = this.due.filter(({ at }) => at > this.now);
    for (const { go } of ready) go();
    for (const page of this.pages) page.step();
    for (const page of this.pages) page.check(this.host);
  }

  /** Whoever took over last, if more than one page thinks it runs the room. */
  get host(): OnlineRoom | undefined {
    return this.open.filter(({ room, isAsleep, isOffline }) => room.isHost && !isAsleep && !isOffline).map(({ room }) => room).sort((a, b) => b['term'] - a['term'])[0];
  }

  /** Lets time pass, with everyone playing. */
  pass(seconds: number): void {
    for (let step = 0; step < Math.round(seconds * 10); step++) this.step();
  }

  /** Lets time pass until something is true. Returns false if it never is. */
  until(isDone: () => boolean, most = 60): boolean {
    for (let step = 0; step < most * 10 && !isDone(); step++) this.step();
    return isDone();
  }

  /** Pages that are still in the room. */
  get open(): Page[] {
    return this.pages.filter(({ isGone, room }) => !isGone && !room.ending);
  }

  /** What the pages don't agree on. */
  get disagreements(): string[] {
    const hosts = this.open.filter(({ room }) => room.isHost);
    if (hosts.length !== 1) return this.open.length === 0 ? [] : [`${hosts.length} pages run the room`];
    const [{ room: host }] = hosts as [Page];
    const view = (room: OnlineRoom) => ({
      host: room.hostID, phase: room.phase, games: room.games.join(), isMix: room.isMix,
      round: room.phase === 'gathering' ? null : `${room.round.id} ${room.round.index} ${room.round.game} ${room.round.seed} ${room.round.players.join()}`,
      seats: room.seats.map(({ id, name, mark, points, wins }) => `${id} ${name} ${mark} ${points} ${wins}`).join(),
      results: room.round.standings.map(({ id, place, points, left, progress: { score, steps } }) => [id, place, points, left, score, steps].join(' ')).join(', '),
      moves: room.round.moves.map(({ kind, player, word, time }) => [kind, player, word, time].join(' ')).join(', '),
      board: JSON.stringify([room.duel?.rounds, room.fuse?.history, [...(room.fuse?.lives ?? [])]]),
    });
    const theirs = view(host);
    return this.open.flatMap(({ id, room }) => Object.entries(view(room))
      .filter(([key, value]) => value !== theirs[key as keyof typeof theirs])
      .map(([key, value]) => `${id} sees ${key} as ${value}, not ${theirs[key as keyof typeof theirs]}`));
  }
}

class PretendWire implements Wire {
  compose: () => string = () => '';
  onHear: (heard: Heard) => void = () => {};
  isDone = false;
  private hasNews = false;
  private isSpeaking = false;
  private echoedAt = -Infinity;
  private lastArrival = 0;
  /** What arrived while the page was asleep. */
  private readonly waiting: (() => void)[] = [];
  private readonly others = new Set<string>();

  constructor(private readonly network: PretendNetwork, private readonly page: Page) {}

  readonly code = 'BCDFGH';

  get id(): string {
    return this.page.id;
  }

  get deafFor(): number {
    return this.network.now - this.echoedAt;
  }

  async enter(): Promise<void> {
    if (!this.network.isOpened) throw new NoSuchRoom();
    if (this.page.isOffline) throw new TypeError('Failed to fetch');
    const before = [...this.network.entries];
    this.network.change(this.id, { says: this.compose(), at: this.network.now, hasClosed: false });
    this.echoedAt = this.network.now;
    for (const [id, entry] of before.sort(([a], [b]) => Number(a === this.id) - Number(b === this.id))) this.hear(id, entry);
  }

  send(): void {
    this.hasNews = true;
    if (!this.isSpeaking && !this.isDone) this.speak();
  }

  private speak(): void {
    this.isSpeaking = true;
    const says = this.compose();
    this.hasNews = false;
    if (this.page.isOffline) {
      return this.network.later(1, () => {
        if (!this.isDone) this.speak();
      });
    }
    this.network.later(this.network.delay(), () => {
      // A page takes whatever it was still saying with it.
      if (this.isDone) return;
      this.network.change(this.id, { says, at: this.network.now, hasClosed: false });
      this.network.later(this.network.delay(), () => {
        this.isSpeaking = false;
        if (this.hasNews && !this.isDone) this.speak();
      });
    });
  }

  /** The database tells this page about a change. */
  deliver(id: string, entry: Entry | null): void {
    if (this.isDone || this.page.isOffline) return;
    // In order, always.
    this.lastArrival = Math.max(this.lastArrival + 0.0001, this.network.now + this.network.delay());
    this.network.later(this.lastArrival - this.network.now, () => this.wake(() => this.hear(id, entry)));
  }

  private wake(go: () => void): void {
    if (this.page.isAsleep) this.waiting.push(go);
    else go();
  }

  hear(id: string, entry: Entry | null): void {
    if (this.isDone) return;
    if (id === this.id) {
      this.echoedAt = this.network.now;
      if (this.isRecalling && entry) this.onHear({ from: id, says: entry.says, age: this.network.now - entry.at, hasClosed: entry.hasClosed });
    } else if (entry) {
      this.others.add(id);
      this.onHear({ from: id, says: entry.says, age: Math.max(0, this.network.now - entry.at), hasClosed: entry.hasClosed });
    } else if (this.others.delete(id)) {
      this.onHear({ from: id, says: null, age: 0, hasClosed: false });
    }
  }

  /** Only while coming in does a page hear what it said before. */
  isRecalling = true;

  /** After being offline or asleep, the whole picture arrives again. */
  reconnect(): void {
    this.waiting.length = 0;
    this.network.later(0.5 + this.network.delay(), () => {
      if (this.page.isOffline || this.isDone) return;
      for (const id of [...this.others]) if (!this.network.entries.has(id)) this.hear(id, null);
      for (const [id, entry] of this.network.entries) this.hear(id, entry);
    });
  }

  /** The page is closed, or crashes without a word. */
  vanish(hasTime: boolean): void {
    this.isDone = true;
    const says = this.compose();
    if (hasTime && !this.page.isOffline) this.network.later(this.network.delay(), () => this.network.change(this.id, { says, at: this.network.now, hasClosed: true }));
  }

  leave(goodbye: boolean): void {
    if (this.isDone) return;
    if (!goodbye) return this.vanish(true);
    this.isDone = true;
    // After whatever is still on its way.
    this.network.later(this.network.quality[1] + 0.01, () => !this.page.isOffline && this.network.change(this.id, null));
  }
}

/** One browser, and the person at it, who plays about as well as a bot would. */
export class Page {
  readonly wire: PretendWire;
  room: OnlineRoom;
  isAsleep = false;
  isOffline = false;
  isGone = false;
  /** False for someone who has put their phone down. */
  isPlaying = true;
  /** Seconds before moving on from the scores, or `null` for never. */
  readsFor: number | null = 2;
  /** Plays again after the last scores. */
  wantsMore = false;
  /** What this player last achieved in each round, to compare with the results. */
  readonly achieved = new Map<string, Progress>();
  finished = 0;
  private raceID = '';
  private beats: Beat[] = [];
  private scoresSince: number | null = null;
  /** Every device's clock shows something else. */
  private offset: number;
  /** For how long it has been this player's turn without the page letting them play. */
  shutOutFor = 0;
  longestShutOut = 0;

  constructor(private readonly network: PretendNetwork, readonly id: string, private readonly skill: number, options: Partial<OnlineOptions>) {
    this.offset = network.random.int(10_000) - 5000;
    this.wire = new PretendWire(network, this);
    let seeds = network.random.int(2 ** 30);
    this.room = new OnlineRoom({
      wire: this.wire, name: id, mark: network.random.int(8), bank, roll: network.random.int(2 ** 32),
      clock: () => network.now + this.offset, today: network.today, openedAt: options.opening ? network.today() : null, makeSeed: () => seeds++, onFinish: () => (this.finished += 1), ...options,
    });
  }

  async enter(): Promise<this> {
    await this.room.enter();
    this.wire.isRecalling = false;
    return this;
  }

  step(): void {
    if (this.isAsleep || this.isGone) return;
    if (this.isPlaying && !this.room.ending) this.act();
    this.room.tick();
  }

  /** On some devices the clock stands still meanwhile. */
  sleep(seconds: number, clockStops = false): void {
    this.isAsleep = true;
    this.network.later(seconds, () => {
      this.isAsleep = false;
      if (clockStops) this.offset -= seconds;
      this.wire.reconnect();
    });
  }

  /** Compares what this player can do with what they should be able to, according to whoever runs the room. */
  check(host: OnlineRoom | undefined): void {
    const { room } = this;
    const isHere = !this.isAsleep && !this.isOffline && !this.isGone && !room.ending && host?.phase === 'playing' && !host.round.left.has(this.id);
    this.shutOutFor = isHere && Page.canPlay(host, this.id, 1) && !Page.canPlay(room, this.id, 0) && !room.sentWord ? this.shutOutFor + 0.1 : 0;
    this.longestShutOut = Math.max(this.longestShutOut, this.shutOutFor);
  }

  private static canPlay({ round, elapsed, turnGame, phase, clockNow }: OnlineRoom, id: string, spare: number): boolean {
    if (phase !== 'playing' || !round.players.includes(id)) return false;
    if (turnGame) return turnGame.currentPlayer === id && elapsed >= turnGame.turnStartsAt && clockNow.left > spare;
    return elapsed >= 0 && clockNow.left > spare && !(round.progress.get(id)?.isFinished ?? false);
  }

  goOffline(seconds: number): void {
    this.isOffline = true;
    this.network.later(seconds, () => {
      this.isOffline = false;
      this.wire.reconnect();
    });
  }

  leave(): void {
    this.isGone = true;
    this.room.leave();
  }

  /** Closes the page, or loses it without a word. */
  vanish(hasTime = true): void {
    this.isGone = true;
    this.wire.vanish(hasTime);
  }

  private act(): void {
    const { room } = this;
    if (room.phase === 'playing') this.play();
    if (room.phase !== 'scores' || (room.isLastRound && !this.wantsMore)) {
      this.scoresSince = null;
      return;
    }
    this.scoresSince ??= this.network.now;
    if (this.readsFor !== null && this.network.now - this.scoresSince >= this.readsFor) room.next();
  }

  private play(): void {
    const { room } = this;
    const { round, elapsed, duel, fuse, turnGame } = room;
    if (!room.isPlaying) return;
    if (turnGame) {
      if (!room.isMyTurn || elapsed < turnGame.turnStartsAt) return;
      const { delay, word } = duel
        ? decideDuel(duel, round.seed, `human ${this.id}`, round.moves.length, this.skill, bank)
        : decideFuse(fuse!, round.seed, `human ${this.id}`, round.moves.length, this.skill);
      if (word !== null && elapsed >= turnGame.turnStartsAt + delay) room.play(word);
      return;
    }
    if (isTurnBased(round.game) || elapsed < 0) return;
    if (this.raceID !== round.id) {
      this.raceID = round.id;
      this.beats = botBeats(round.game, round.seed, `human ${this.id}`, this.skill, bank);
    }
    const limit = TIME_LIMIT[round.game];
    const latest = progress({ ...beatAt(this.beats, Math.min(elapsed, limit)) });
    if (elapsed >= limit) latest.isFinished = true;
    room.report(latest);
    this.achieved.set(round.id, latest);
  }
}
