import { isTurnBased, MAX_PLAYERS, minimumPlayers, type Progress, TIME_LIMIT, USUAL_LENGTH, type WordLength } from '../games/game.ts';
import type { TurnGame, TurnMove } from '../games/turns.ts';
import { distinct, seat, type Seat } from '../match/players.ts';
import { brawl, Room, type RoomOptions } from '../match/room.ts';
import type { Choice } from '../text.ts';
import { isExpired, type Ticket } from './code.ts';
import {
  byRank, CONTENT, decode, encode, type Message, type MoveRequest, type Rank, type Refusal, type RoundState, type SeatState, type Setup, type Snapshot, type Update,
} from './messages.ts';
import { type Heard, NoSuchRoom, type Wire } from './wire.ts';

/** Why this page isn't in the room any more. */
export type Ending = Refusal | 'everyoneLeft' | 'noSuchRoom' | 'expired' | 'connectionLost' | 'openElsewhere';

export interface OnlineOptions extends Pick<RoomOptions, 'bank' | 'clock' | 'letters' | 'makeSeed' | 'onFinish'> {
  wire: Wire;
  name: string;
  mark: number;
  /** What to play, from whoever opens the room. Everyone else finds out when they come in. */
  opening?: Choice;
  /** When the room was opened, as far as this page knows. */
  openedAt?: number | null;
  /** The time of day, in milliseconds since 1970. */
  today?: () => number;
  /** Settles who takes over when whoever runs the room leaves. */
  roll?: number;
}

/** A player online, with their place in the queue to run the room. */
interface OnlineSeat extends Seat {
  rank: Rank;
}

/** What to play for a choice on the home page. */
export const setupFor = (choice: Choice, seed: number): Pick<RoomOptions, 'games' | 'isMix'> =>
  (choice === 'brawl' ? { games: brawl(seed), isMix: true } : { games: [choice], isMix: false });

/**
 * A room that friends come into from screens of their own.
 *
 * One of them runs it, to begin with whoever opened it. That page alone decides what counts, and
 * tells the others, who only send back their own part. If it goes away, the next in line carries on
 * from the last picture everyone was sent. So nobody has to stay for the others to keep playing, and
 * there's no server that knows the rules. A match is only over early when there's just one player left.
 *
 * Like any room, it never starts timers of its own. `tick()` moves it forward.
 */
export class OnlineRoom extends Room {
  /** How often everyone speaks, even with nothing new to say. The repeats show who's still there. */
  static readonly HEARTBEAT = 2.5;
  static readonly SEND_GAP = 0.08;
  static readonly AWAY_AFTER = 7;
  /** How long somebody who's away can take over their turn. */
  static readonly AWAY_TURN = 8;
  /** Whoever leaves says so. This is for whoever just goes quiet. */
  static readonly GONE_AFTER = 16;
  /** Before a match there's time to switch to another app and send someone the link. */
  static readonly GONE_FROM_LOBBY_AFTER = 60;
  /** For somebody whose page has closed. A reload only takes a moment. */
  static readonly GONE_AFTER_CLOSING = 6;
  /** Without them the match would be over, so they get longer to come back. */
  static readonly LAST_ONE = 2;
  /** In a match, whoever runs the room is replaced this soon after going quiet. They keep their place for longer. */
  static readonly HAND_OVER_AFTER = 7;
  /** Nobody can hold up a brawl for longer than this by not looking at the scores. */
  static readonly NEXT_ROUND_AFTER = 14;
  /** Nor a rematch, once somebody has asked for one. */
  static readonly REMATCH_AFTER = 20;
  static readonly GIVE_UP_AFTER = 40;
  /** Everyone hears themselves at least every few seconds. Any longer, and this page may be the one with the problem. */
  static readonly DOUBT_AFTER = 4;
  static readonly DEAF_AFTER = 8;

  declare seats: OnlineSeat[];
  /** Whoever runs the room, once this page has heard from them. */
  hostID: string | null = null;
  ending: Ending | null = null;
  /** When the room was opened, in milliseconds since 1970. */
  openedAt: number | null;
  /** Everyone who has left so far, the latest one last. */
  readonly departures: Seat[] = [];
  /** This player's word, sent but not yet confirmed. */
  pending: MoveRequest | null = null;

  /** Time for everyone's last score to arrive. */
  protected override readonly grace = 1.5;
  private readonly wire: Wire;
  private readonly today: () => number;
  /** How this player would like to look. Whoever runs the room changes it if somebody else already looks like that. */
  private readonly newcomer: Seat;
  private rank: Rank;
  private hostRank: Rank | null = null;
  private term = 0;
  private revision = 0;
  private enteredAt: number | null = null;
  private lastSent = -Infinity;
  private needsSend = false;
  /** For how long nothing has got through. */
  private silence = 0;
  private scoresShownAt = 0;
  /** When somebody was first ready to play again. */
  private askedAt: number | null = null;
  private sentAt = 0;
  /** When the round began, by the latest few pictures. */
  private starts: { heardAt: number; startsAt: number }[] = [];
  /** This page was asleep, so somebody else may run the room by now. It listens first. */
  private heldUntil = -Infinity;
  private hasLeft = false;
  private readonly heardAt = new Map<string, number>();
  private readonly closed = new Set<string>();
  /** Whoever has said goodbye. The host may not have heard it yet. */
  private readonly parted = new Set<string>();
  /** Everyone who has been here at the same time as this player. */
  private readonly met = new Set<string>();
  /** The latest word from everyone who doesn't run the room, in case this page has to. */
  private readonly guests = new Map<string, Update>();
  private readonly refused = new Map<string, Refusal>();

  constructor({ wire, name, mark, opening, openedAt = null, today = Date.now, roll = Math.floor(Math.random() * 2 ** 32), ...options }: OnlineOptions) {
    super({ ...options, style: 'online', seats: [seat(wire.id, name, mark)], ...setupFor(opening ?? 'crack', roll) });
    this.wire = wire;
    this.openedAt = openedAt;
    this.today = today;
    this.newcomer = seat(wire.id, name, mark);
    this.rank = { created: opening !== undefined, roll, id: wire.id };
    this.seats[0]!.rank = this.rank;
    wire.compose = () => this.compose();
    wire.onHear = (heard) => this.hear(heard);
    if (opening) {
      this.hostID = wire.id;
      this.hostRank = this.rank;
      this.term = 1;
    }
  }

  /** Goes in. If that isn't possible, `ending` says why. */
  async enter(): Promise<this> {
    try {
      await this.wire.enter();
      this.enteredAt = this.lastTick = this.clock();
    } catch (problem) {
      this.end(!(problem instanceof NoSuchRoom) ? 'connectionLost' : this.isOld ? 'expired' : 'noSuchRoom');
    }
    return this;
  }

  // Reading the room

  override get me(): string {
    return this.wire.id;
  }

  /** What friends need to come in. */
  get code(): string {
    return this.wire.code;
  }

  private get isOld(): boolean {
    return this.openedAt !== null && isExpired(this.openedAt, this.today());
  }

  /** The same, for a link. */
  get ticket(): Ticket {
    return { code: this.code, openedAt: this.openedAt };
  }

  get isHost(): boolean {
    return this.hostID === this.me;
  }

  /** Whoever runs the room, if they're not at this screen. */
  get host(): Seat | undefined {
    return this.isHost ? undefined : this.seats.find(({ id }) => id === this.hostID);
  }

  override get isConnected(): boolean {
    return this.wire.deafFor < OnlineRoom.DEAF_AFTER;
  }

  /** Everyone who hasn't left. */
  get present(): Seat[] {
    return this.seats.filter(({ presence }) => presence !== 'gone');
  }

  /** The same, apart from this player. */
  get company(): Seat[] {
    return this.present.filter(({ id }) => id !== this.me);
  }

  /** The others in the room, the ones who have left included. */
  get others(): Seat[] {
    return this.seats.filter(({ id }) => id !== this.me);
  }

  /** How everyone sees this player, which can be changed a little to tell them apart. */
  get myMark(): number {
    return this.mySeat?.mark ?? this.newcomer.mark;
  }

  /** What was picked on the home page. */
  get choice(): Choice {
    return this.isMix ? 'brawl' : this.games[0]!;
  }

  get isReady(): boolean {
    return this.mySeat?.isReady ?? false;
  }

  /** Who the next round is waiting for. */
  get waitingFor(): Seat[] {
    return this.seats.filter((other) => other.skill === null && other.presence === 'here' && !other.isReady);
  }

  /** How long until the next round begins by itself, or `null` when it waits for someone to ask for it. */
  get startsIn(): number | null {
    if (this.phase !== 'scores') return null;
    const at = this.isLastRound ? this.askedAt && this.askedAt + OnlineRoom.REMATCH_AFTER : this.scoresShownAt + OnlineRoom.NEXT_ROUND_AFTER;
    return at === null ? null : Math.max(0, at - this.clock());
  }

  /** Who would like to play again, this player aside. */
  get asking(): Seat[] {
    return this.phase === 'scores' && this.isLastRound ? this.company.filter(({ isReady }) => isReady) : [];
  }

  /** False while all four chairs are taken, which ends with the round. */
  get hasChair(): boolean {
    return this.mySeat !== undefined;
  }

  /** True after being away for so long that the turns went on without this player. */
  get isSittingOut(): boolean {
    return this.turnGame !== null && this.round.left.has(this.me);
  }

  /** For how long a word has been on its way. */
  get sentFor(): number {
    return this.isUnconfirmed ? this.clock() - this.sentAt : 0;
  }

  get canStart(): boolean {
    const here = this.seats.filter(({ presence }) => presence === 'here').length;
    return this.isHost && this.phase === 'gathering' && here >= Math.max(2, ...this.games.map(minimumPlayers));
  }

  /** True until the host has confirmed this player's word. */
  get isUnconfirmed(): boolean {
    return this.pending !== null && this.pending.roundID === this.round.id && this.pending.index === this.round.moves.length;
  }

  override get isMyTurn(): boolean {
    return super.isMyTurn && !this.isUnconfirmed;
  }

  override get sentWord(): string {
    return this.isUnconfirmed ? this.pending!.word : '';
  }

  private get mySeat(): OnlineSeat | undefined {
    return this.seats.find(({ id }) => id === this.me);
  }

  // Playing

  /** Changes what's played, before it starts. */
  choose(choice: Choice, letters: WordLength = this.letters): void {
    if (!this.isHost || this.phase !== 'gathering' || (choice === this.choice && letters === this.letters)) return;
    if (choice !== this.choice) {
      const { games, isMix } = setupFor(choice, this.makeSeed());
      this.games = games;
      this.isMix = isMix!;
    }
    this.letters = this.isMix ? USUAL_LENGTH : letters;
    this.needsSend = true;
  }

  override start(): this {
    if (!this.canStart) return this;
    for (const each of this.seats) each.points = each.wins = 0;
    this.begin(0);
    return this;
  }

  override report(result: Progress): void {
    super.report(result);
    this.needsSend = true;
  }

  protected override submit(word: string): void {
    if (this.isHost) return super.submit(word);
    this.pending = { roundID: this.round.id, index: this.round.moves.length, word };
    this.sentAt = this.clock();
    this.needsSend = true;
  }

  /** "I'm ready" after a round. The next one starts when everyone is. */
  override next(): void {
    const mine = this.mySeat;
    if (this.phase !== 'scores' || !mine || mine.isReady) return;
    mine.isReady = true;
    this.needsSend = true;
  }

  /** Back to before the match, with everyone who's still here, to play something else. */
  backToLobby(): void {
    if (!this.isHost) return;
    this.seats = this.seats.filter(({ presence }) => presence !== 'gone');
    for (const each of this.seats) {
      each.isReady = false;
      each.points = each.wins = 0;
    }
    this.clearTable();
    this.needsSend = true;
  }

  /** Leaves for good, and lets the others know. */
  leave(): void {
    if (this.hasLeft) return;
    this.hasLeft = true;
    // The last one out leaves everything as it is, so the link still works for whoever comes late.
    this.wire.leave(this.present.length > 1);
  }

  private end(reason: Ending): void {
    if (this.hasLeft) return;
    this.hasLeft = true;
    this.ending = reason;
    this.wire.leave(reason !== 'openElsewhere' && reason !== 'everyoneLeft');
  }

  // Time

  override tick(): void {
    if (this.hasLeft || this.enteredAt === null) return;
    const now = this.clock();
    const gap = now - this.lastTick;
    this.lastTick = now;
    if (gap > 2 || this.wire.deafFor > OnlineRoom.DOUBT_AFTER) this.excuseEveryone(gap, now);
    if (gap > OnlineRoom.HAND_OVER_AFTER - 2) this.heldUntil = now + 2;
    // Only counted while this page is awake.
    this.silence = this.isConnected ? 0 : this.silence + Math.min(gap, 1);
    if (this.silence > OnlineRoom.GIVE_UP_AFTER) return this.end('connectionLost');

    this.watch(now);
    if (this.ending) return;
    // Nobody can find their way here any more. A match that's going on may still be finished.
    if (this.phase === 'gathering' && this.isOld) return this.end('expired');
    if (this.hostID === null) this.chooseHost(now);
    this.askedAt = this.phase === 'scores' && this.isLastRound && this.present.some(({ isReady }) => isReady) ? this.askedAt ?? now : null;
    // Out of reach, or only just back, this page can't know what the others have decided.
    if (this.isHost && this.isConnected && now >= this.heldUntil) {
      this.run(now);
      if (this.phase === 'scores') this.advanceIfReady();
    }
    this.sendIfNeeded(now);
  }

  /**
   * This page was asleep, or cut off. Nobody else should be blamed for the silence. If the others were
   * cut off too, they need a moment to be heard again.
   */
  private excuseEveryone(gap: number, now: number): void {
    for (const [id, time] of this.heardAt) this.heardAt.set(id, this.isConnected ? Math.min(time + gap, now) : now);
  }

  // What only the host does

  protected override begin(index: number): void {
    this.seats = this.seats.filter(({ presence }) => presence !== 'gone');
    for (const each of this.seats) each.isReady = false;
    super.begin(index);
    this.needsSend = true;
  }

  protected override move(move: TurnMove): void {
    super.move(move);
    this.needsSend = true;
  }

  protected override finish(): void {
    super.finish();
    this.scoresShownAt = this.clock();
    this.needsSend = true;
  }

  protected override get isEveryoneDone(): boolean {
    return this.round.players.every((id) => this.seat(id).skill !== null || this.seat(id).presence === 'gone' || this.progressOf(id).isFinished);
  }

  protected override deadline(game: TurnGame): number {
    const { id, presence, skill } = this.seat(game.currentPlayer!);
    // A word sent just before time ran out still has to travel here.
    const end = super.deadline(game) + (skill === null && id !== this.me ? 0.9 : 0);
    if (presence !== 'away') return end;
    const awaySince = (this.heardAt.get(id) ?? this.clock()) + OnlineRoom.AWAY_AFTER - this.round.startsAt;
    return Math.min(end, Math.max(game.turnStartsAt, awaySince) + OnlineRoom.AWAY_TURN);
  }

  /** Starts the next round once everyone has seen the scores, or after a while. */
  private advanceIfReady(): void {
    if (this.waitingFor.length === 0 || this.startsIn === 0) this.advance();
  }

  /** Someone would like to come in. */
  private admit({ card, rank }: Update): void {
    if (this.present.length >= MAX_PLAYERS) return this.refuse(card.id, 'roomFull');
    this.refused.delete(card.id);
    this.clearChairs();
    // Someone who has gone is still in the round on the table. Their chair is free once it's over.
    if (this.seats.length >= MAX_PLAYERS) return;
    const { name, mark } = distinct(card.name, card.avatar, this.seats);
    this.seats.push({ ...seat(card.id, name, mark), rank });
    this.needsSend = true;
  }

  /** Takes away the chairs of players who have gone, unless they're in the round on the table. */
  private clearChairs(): void {
    this.seats = this.seats.filter(({ id, presence }) => presence !== 'gone' || this.round.players.includes(id));
  }

  private refuse(id: string, reason: Refusal): void {
    if (this.refused.get(id) === reason) return;
    this.refused.set(id, reason);
    this.needsSend = true;
  }

  /** A guest asks to play a word. */
  private consider({ roundID, index, word }: MoveRequest, from: string): void {
    const { turnGame, round, elapsed } = this;
    if (roundID !== round.id || index !== round.moves.length || turnGame?.currentPlayer !== from) return;
    if (turnGame.rejection(word, from, this.bank.book) !== null) return;
    // Their clock may run a little ahead of this one.
    if (elapsed < turnGame.turnStartsAt - 0.5) return;
    this.move({ kind: 'word', player: from, word, time: Math.max(elapsed, turnGame.turnStartsAt) });
  }

  /** Progress only ever moves forward, so nothing can undo a score. */
  private merge(result: Progress, from: string): void {
    const known = this.progressOf(from);
    if (known.isFinished || !(result.isFinished || (result.steps >= known.steps && result.time >= known.time))) return;
    if (JSON.stringify(result) === JSON.stringify(known)) return;
    this.round.progress.set(from, result);
    this.needsSend = true;
  }

  // Talking

  private sendIfNeeded(now: number): void {
    const since = now - this.lastSent;
    if (!(this.needsSend && since >= OnlineRoom.SEND_GAP) && since < OnlineRoom.HEARTBEAT) return;
    this.lastSent = now;
    this.needsSend = false;
    this.wire.send();
  }

  private compose(): string {
    return encode(this.me, this.isHost ? { snapshot: this.picture() } : { update: this.myPart() });
  }

  private get setup(): Setup {
    return { games: [...this.games], isMix: this.isMix, letters: this.letters };
  }

  /** Everything, as the host sees it. */
  private picture(): Snapshot {
    const { round } = this;
    this.revision += 1;
    return {
      term: this.term, revision: this.revision, host: this.rank,
      seats: this.seats.map(({ id, name, mark, rank, skill, presence, isReady, points, wins }) => ({
        card: { id, name, avatar: mark }, rank, botSkill: skill ?? undefined, presence, isReady, points, wins,
      })),
      setup: this.setup, openedAt: this.openedAt ?? undefined,
      phase: this.phase as Snapshot['phase'],
      round: this.phase === 'gathering' ? undefined : {
        id: round.id, index: round.index, game: round.game, seed: round.seed, letters: round.letters, players: [...round.players], elapsed: this.elapsed,
        progress: Object.fromEntries(round.progress), moves: round.moves.map((move) => ({ word: '', ...move })), left: [...round.left], standings: round.standings,
      },
      refused: Object.fromEntries(this.refused),
    };
  }

  /** What the host needs to know about this player. */
  private myPart(): Update {
    const { round, isReady, newcomer: { name, mark } } = this;
    const isRacing = this.phase === 'playing' && this.isPlaying && !isTurnBased(round.game);
    return {
      card: { id: this.me, name, avatar: mark }, rank: this.rank, wants: this.setup, content: CONTENT, isReady,
      roundID: this.phase === 'gathering' ? undefined : round.id,
      progress: isRacing ? this.progressOf(this.me) : undefined,
      move: this.isUnconfirmed ? this.pending! : undefined,
      readyFor: isReady ? round.id : undefined,
    };
  }

  private hear({ from, says, age, hasClosed }: Heard): void {
    if (this.hasLeft) return;
    const now = this.clock(), at = now - age;
    if (says === null) {
      this.parted.add(from);
      return this.markGone(from, now, true);
    }
    // This page, in another tab.
    if (from === this.me && this.enteredAt !== null) return this.end('openElsewhere');
    const message = decode(says, from);
    if (message === 'nonsense') return;
    if (message === 'otherVersion') return this.hostID === null || from === this.hostID ? this.end('differentVersion') : undefined;
    if (from === this.me) return this.recall(message, at, now);

    // After being cut off, a page hears again what was said before.
    this.heardAt.set(from, Math.max(at, this.heardAt.get(from) ?? -Infinity));
    this.parted.delete(from);
    if (hasClosed) this.closed.add(from);
    else this.closed.delete(from);
    if (!hasClosed && age < OnlineRoom.AWAY_AFTER) this.met.add(from);
    if (message.snapshot) this.follow(message.snapshot, at);
    else if (!hasClosed && age < OnlineRoom.AWAY_AFTER) this.listenTo(message.update, from);
  }

  private listenTo(update: Update, from: string): void {
    this.guests.set(from, update);
    if (!this.isHost) return;
    if (update.content !== CONTENT) return this.refuse(from, 'differentVersion');
    const theirs = this.seats.find(({ id }) => id === from);
    if (!theirs) return this.admit(update);
    if (theirs.presence !== 'here') {
      theirs.presence = 'here';
      this.needsSend = true;
    }
    const { round, phase } = this;
    if (phase === 'scores' && update.readyFor === round.id && !theirs.isReady) {
      theirs.isReady = true;
      this.needsSend = true;
    }
    if (phase !== 'playing' || update.roundID !== round.id || !round.players.includes(from)) return;
    if (update.progress && !isTurnBased(round.game)) this.merge(update.progress, from);
    if (update.move) this.consider(update.move, from);
  }

  // Following the host

  private follow(picture: Snapshot, at: number): void {
    const { host, term, revision } = picture;
    if (host.id === this.hostID) {
      if (term < this.term || (term === this.term && revision <= this.revision)) return;
    } else if (this.hostRank && (term < this.term || (term === this.term && byRank(host, this.hostRank) > 0))) {
      // Two pages both think they run the room. The one who took over last does, or else the first in line.
      return;
    }
    this.hostID = host.id;
    this.hostRank = host;
    this.term = term;
    this.revision = revision;
    const refusal = picture.refused[this.me];
    if (refusal) return this.end(refusal);
    this.take(picture, at);
  }

  /** Brings this screen in line with what the host sees. `at` is when that was. */
  private take({ seats, setup, openedAt, phase, round }: Snapshot, at: number): void {
    const { phase: before, round: { id }, isReady, company } = this;
    this.seats = seats.map(asSeat);
    for (const other of this.seats) if (this.parted.has(other.id)) other.presence = 'gone';
    // Whoever is missing now, or has gone, has left since the last picture.
    for (const old of company) if (!this.present.some((other) => other.id === old.id)) this.note(old);
    this.games = setup.games;
    this.isMix = setup.isMix;
    this.letters = setup.letters;
    this.openedAt = openedAt ?? this.openedAt;
    if (round) this.takeRound(round, at);
    else this.clearTable();
    this.phase = phase;
    if (phase === 'scores') {
      // They may not have heard yet.
      if (isReady && id === this.round.id && this.mySeat) this.mySeat.isReady = true;
      if (before !== 'scores') this.scoresShownAt = at;
      if (before === 'playing' && id === this.round.id) this.onFinish(this.round);
    }
  }

  private takeRound(theirs: RoundState, at: number): void {
    const startsAt = at - theirs.elapsed;
    if (theirs.id !== this.round.id) {
      this.pending = null;
      this.starts = [];
      return this.deal({ ...theirs, startsAt, progress: new Map(Object.entries(theirs.progress)), left: new Set(theirs.left) });
    }
    const { round } = this;
    this.keepTime(startsAt);
    round.standings = theirs.standings;
    for (const id of theirs.left) round.left.add(id);
    const isOver = theirs.standings.length > 0;
    for (const [id, result] of Object.entries(theirs.progress)) {
      // This player's own score is known best right here, until the results are in.
      if (id !== this.me || isOver || isTurnBased(round.game)) round.progress.set(id, result);
    }
    this.takeMoves(theirs.moves);
  }

  /**
   * Messages spend a moment on their way, so the true start is the earliest that any has implied. If
   * all of the latest ones say it was later, the host's clock has stood still, and this one waits too.
   * Otherwise this player's turns would be over before they begin.
   */
  private keepTime(startsAt: number): void {
    const { round, starts } = this, now = this.clock();
    starts.push({ heardAt: now, startsAt });
    while (starts.length > 2 && now - starts[0]!.heardAt > 6) starts.shift();
    const earliest = Math.min(...starts.map((start) => start.startsAt));
    const isLate = now - starts[0]!.heardAt > 2 && earliest - round.startsAt > 1.5;
    round.startsAt = isLate ? earliest : Math.min(round.startsAt, startsAt);
  }

  private takeMoves(theirs: readonly TurnMove[]): void {
    const { moves, id } = this.round;
    const isSame = (move: TurnMove, index: number) => theirs[index]?.time === move.time && theirs[index]!.player === move.player && theirs[index]!.kind === move.kind;
    const first = moves.findIndex((move, index) => !isSame(move, index));
    if (first >= 0) {
      // Someone else runs the room now, and hadn't heard of the last move. If it was this player's, it's sent again.
      const lost = moves[first]!;
      if (first === theirs.length && lost.kind === 'word' && lost.player === this.me) this.pending = { roundID: id, index: first, word: lost.word! };
      moves.length = 0;
      this.layBoard();
    }
    for (const move of theirs.slice(moves.length)) super.move(move);
    if (!this.isUnconfirmed) this.pending = null;
    else if (first >= 0) this.needsSend = true;
  }

  // Who runs the room

  /** There's nobody to follow. Everyone here works out the same answer to who it should be. */
  private chooseHost(now: number): void {
    const waited = now - this.enteredAt!;
    // Someone may be taking over at this very moment.
    if (waited < 1) return;
    const line = [this.rank, ...[...this.guests.values()].map((guest) => guest.rank)].sort(byRank);
    // Skip anyone who should have spoken up by now, but hasn't.
    const turn = Math.min(Math.floor(waited / 4), line.length - 1);
    if (line[turn]!.id === this.me) this.takeOver(now);
  }

  /** The host has gone. The next in line carries on, and the others wait to hear from them. */
  private replaceHost(now: number): void {
    const isAwake = ({ id, skill, presence }: Seat) =>
      id === this.me || (skill === null && presence === 'here' && now - (this.heardAt.get(id) ?? -Infinity) < OnlineRoom.AWAY_AFTER);
    const [next = this.rank] = this.seats.filter(isAwake).map(({ rank }) => rank).sort(byRank);
    if (next.id === this.me) return this.takeOver(now);
    this.hostID = next.id;
    this.hostRank = next;
    this.revision = 0;
    this.heardAt.set(next.id, now);
  }

  private takeOver(now: number): void {
    this.hostID = this.me;
    this.hostRank = this.rank;
    this.term += 1;
    this.revision = 0;
    const word = this.sentWord;
    this.pending = null;
    this.scoresShownAt = now;
    for (const other of this.seats) {
      if (other.id === this.me) other.presence = 'here';
      else if (other.skill === null && other.presence !== 'gone' && now - (this.heardAt.get(other.id) ?? -Infinity) > OnlineRoom.GONE_AFTER) {
        other.presence = 'gone';
        this.note(other);
      }
    }
    // Nobody is left to finish this match with. If this player never saw them, it's an old one.
    if (this.phase !== 'gathering' && this.company.length === 0) {
      if (this.departures.length > 0) return this.endAlone();
      this.backToLobby();
    }
    // Came in just now, so nobody has given this player a chair yet.
    if (!this.mySeat) this.admit(this.myPart());
    this.prepareBots();
    // It was on its way to whoever ran the room before.
    if (word) this.play(word);
    for (const [id, guest] of this.guests) this.listenTo(guest, id);
    this.needsSend = true;
  }

  /** What this page said before it was reloaded. If it ran the room, it carries on from there. */
  private recall({ update, snapshot }: Message, at: number, now: number): void {
    this.rank = snapshot?.host ?? update!.rank;
    if (!snapshot || (this.hostID !== null && snapshot.term <= this.term)) return;
    this.term = snapshot.term;
    this.take(snapshot, at);
    // After a reload, the others were here a moment ago.
    if (now - at < OnlineRoom.GONE_AFTER) for (const { id } of this.company) this.met.add(id);
    this.takeOver(now);
  }

  // Who is still here

  private markGone(id: string, now: number, hasSaidGoodbye = false): void {
    this.guests.delete(id);
    this.refused.delete(id);
    const theirs = this.seats.find((other) => other.id === id);
    if (theirs && theirs.presence !== 'gone') {
      theirs.presence = 'gone';
      this.needsSend = true;
      this.note(theirs);
      // Nobody is left to play with. Before a match, whoever opened the room still waits in it, and so does
      // everyone else unless it's certain that no one is coming back.
      const isOver = this.phase !== 'gathering' || (hasSaidGoodbye && !this.rank.created);
      if (isOver && this.company.length === 0) {
        if (this.met.has(id)) return this.endAlone();
        if (this.isHost) return this.backToLobby();
      }
      // Before a match, there's no reason to keep an empty chair.
      if (this.phase === 'gathering') this.seats.splice(this.seats.indexOf(theirs), 1);
    }
    if (id === this.hostID) this.replaceHost(now);
  }

  /** Lets the screen say that someone has left, if this player ever saw them. */
  private note(theirs: Seat): void {
    if (this.met.has(theirs.id)) this.departures.push(theirs);
  }

  private endAlone(): void {
    // The room stays behind for whoever comes late, and there's nobody else to describe it.
    if (!this.isHost && this.mySeat) {
      this.hostID = this.me;
      this.term += 1;
    }
    // This player had already done their part, so they still get to see how it went.
    if (this.phase === 'playing' && this.hasDoneMyPart) this.finish();
    this.end('everyoneLeft');
  }

  /** True when nothing that this player does can change the round any more. */
  private get hasDoneMyPart(): boolean {
    if (!this.isPlaying) return false;
    return this.turnGame?.isOver ?? (this.progressOf(this.me).isFinished || this.elapsed >= TIME_LIMIT[this.round.game]);
  }

  /** The host keeps an eye on everyone, and everyone keeps an eye on the host. */
  private watch(now: number): void {
    const ids = this.isHost ? this.seats.filter(({ id, skill, presence }) => id !== this.me && skill === null && presence !== 'gone').map(({ id }) => id) : [this.hostID];
    for (const id of ids) {
      if (id === null) continue;
      if (!this.heardAt.has(id)) this.heardAt.set(id, now);
      const isWaiting = this.phase === 'gathering', hasClosed = this.closed.has(id);
      // In a lobby, whatever was said before this player came in doesn't count against anyone.
      const quiet = now - (isWaiting ? Math.max(this.heardAt.get(id)!, this.enteredAt!) : this.heardAt.get(id)!);
      const patience = hasClosed ? OnlineRoom.GONE_AFTER_CLOSING : isWaiting ? OnlineRoom.GONE_FROM_LOBBY_AFTER : OnlineRoom.GONE_AFTER;
      const isLast = !isWaiting && this.company.length === 1 && this.met.has(id);
      if (quiet > patience * (isLast ? OnlineRoom.LAST_ONE : 1)) return this.markGone(id, now);
      const theirs = this.seats.find((other) => other.id === id);
      if (theirs?.presence === 'here' && (hasClosed || now - this.heardAt.get(id)! > OnlineRoom.AWAY_AFTER)) {
        theirs.presence = 'away';
        this.needsSend = true;
      }
      // The others play on without waiting to see whether the host comes back.
      if (!this.isHost && !isWaiting && !hasClosed && quiet > OnlineRoom.HAND_OVER_AFTER) return this.replaceHost(now);
    }
  }
}

const asSeat = ({ card, rank, botSkill, presence, isReady, points, wins }: SeatState): OnlineSeat =>
  ({ id: card.id, name: card.name, mark: card.avatar, rank, skill: botSkill ?? null, presence, isReady, points, wins });
