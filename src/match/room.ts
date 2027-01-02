import { botBeats, type BotDecision, decideDuel, decideFuse, Racer, speedFor } from '../bots/run.ts';
import { TYPICAL } from '../bots/skill.ts';
import { DuelGame } from '../games/duel.ts';
import { FuseGame } from '../games/fuse.ts';
import { type Game, GAMES, isTurnBased, minimumPlayers, type Progress, progress, TIME_LIMIT, USUAL_LENGTH, type WordLength } from '../games/game.ts';
import { SeededRandom } from '../games/random.ts';
import { type Standing, standings } from '../games/ranking.ts';
import type { TurnGame, TurnMove, TurnRejection } from '../games/turns.ts';
import type { WordBank } from '../words/bank.ts';
import { botSkill, type Seat } from './players.ts';
import { uptime } from './uptime.ts';

/** `solo` is one person against bots. `pass` is several people sharing a screen. `online` is friends, each on a screen of their own. */
export type Style = 'solo' | 'pass' | 'online';

/**
 * `gathering` waits for friends to come in. `handoff` waits for the next person to take the screen.
 * `scores` shows a round's results.
 */
export type Phase = 'gathering' | 'handoff' | 'playing' | 'scores';

export interface Round {
  readonly id: string;
  readonly index: number;
  readonly game: Game;
  readonly seed: number;
  /** How long the hidden word is, in the games that have one. */
  readonly letters: WordLength;
  /** Who is playing, in turn order. */
  readonly players: readonly string[];
  startsAt: number;
  readonly progress: Map<string, Progress>;
  readonly moves: TurnMove[];
  /** Who dropped out before the end. */
  readonly left: Set<string>;
  standings: Standing[];
}

export interface RoomOptions {
  style: Style;
  seats: Seat[];
  /** The games to play, in order. A single game has one entry. */
  games: readonly Game[];
  /** A brawl, which is mixed again for every rematch. */
  isMix?: boolean;
  /** How long the hidden word is in Crack and Duel. */
  letters?: WordLength;
  bank: WordBank;
  /** How strong the bots should be at a game. Asked before every round, so matched bots keep up with the player. */
  skill?: (game: Game) => number;
  /** Bots that stay close to the player during a race. */
  isMatched?: boolean;
  clock?: () => number;
  makeSeed?: () => number;
  /** Called once per finished round, for keeping statistics. */
  onFinish?: (round: Round) => unknown;
}

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Three different games. */
export const brawl = (seed: number): Game[] => new SeededRandom(seed, 'mix').shuffled(GAMES).slice(0, 3);

const round = (index: number, game: Game, seed: number, letters: WordLength, players: readonly string[], startsAt: number): Round => ({
  id: seed.toString(36), index, game, seed, letters, players, startsAt, progress: new Map(), moves: [], left: new Set(), standings: [],
});

/**
 * One match, from the first countdown to the last scores.
 *
 * It never starts timers of its own. `tick()` moves it forward, which lets the tests play a whole
 * match in a few milliseconds.
 */
export class Room {
  /** Long enough to count to three. */
  static readonly COUNTDOWN = 3.6;
  /** How long the end of a game stays up before the results. */
  static readonly LAST_LOOK = 1.4;

  readonly style: Style;
  readonly bank: WordBank;
  seats: Seat[];
  games: readonly Game[];
  isMix: boolean;
  letters: WordLength;
  phase: Phase = 'gathering';
  /** Before the first one starts, this is an empty round of the first game. */
  round: Round;
  /** The board of a turn-based game. */
  duel: DuelGame | null = null;
  fuse: FuseGame | null = null;
  /** Who should have the screen, when it's passed around. */
  holder: string | null = null;

  /** How long a race runs on after its clock has stopped. */
  protected readonly grace: number = 0.3;
  protected readonly clock: () => number;
  protected readonly makeSeed: () => number;
  protected readonly onFinish: (round: Round) => unknown;
  protected lastTick: number;
  protected finishAt: number | null = null;
  private readonly skill: ((game: Game) => number) | undefined;
  private readonly isMatched: boolean;
  private racers = new Map<string, Racer>();
  /** What the bot whose turn it is will do. */
  private decision: { index: number; choice: BotDecision } | null = null;

  constructor(options: RoomOptions) {
    this.style = options.style;
    this.seats = options.seats;
    this.games = options.games;
    this.isMix = options.isMix ?? false;
    this.letters = options.letters ?? USUAL_LENGTH;
    this.bank = options.bank;
    this.clock = options.clock ?? uptime;
    this.makeSeed = options.makeSeed ?? randomSeed;
    this.skill = options.skill;
    this.isMatched = options.isMatched ?? false;
    this.onFinish = options.onFinish ?? (() => {});
    this.lastTick = this.clock();
    this.round = round(0, options.games[0]!, 0, this.letters, [], 0);
  }

  /** Begins the first round. */
  start(): this {
    this.lastTick = this.clock();
    this.begin(0);
    return this;
  }

  /** Takes everything off the table, until the next match. */
  protected clearTable(): void {
    this.round = round(0, this.games[0]!, 0, this.letters, [], 0);
    this.duel = this.fuse = null;
    this.phase = 'gathering';
  }

  // Reading the room

  seat(id: string): Seat {
    return this.seats.find((seat) => seat.id === id)!;
  }

  /** Seconds since the round began, below zero while counting down. */
  get elapsed(): number {
    return this.clock() - this.round.startsAt;
  }

  get turnGame(): TurnGame | null {
    return this.duel ?? this.fuse;
  }

  /** Whose screen this is, or `null` when several people share it. */
  get me(): string | null {
    return this.style === 'pass' ? null : this.seats[0]!.id;
  }

  /** The person at this screen now. */
  get playerHere(): string {
    return this.me ?? this.turnGame?.currentPlayer ?? this.holder ?? this.seats[0]!.id;
  }

  /** What a player is called on this screen. */
  nameOf(id: string): string {
    return id === this.me ? 'You' : this.seat(id).name;
  }

  /** True when the person at this screen is taking part in this round. */
  get isPlaying(): boolean {
    return this.round.players.includes(this.playerHere);
  }

  /** True when the person at this screen can play a word. */
  get isMyTurn(): boolean {
    return this.phase === 'playing' && this.turnGame !== null && this.turnGame.currentPlayer === this.playerHere;
  }

  /** This player's word, while it's on its way to whoever runs the room. */
  get sentWord(): string {
    return '';
  }

  /** False while nothing gets through to the others. */
  get isConnected(): boolean {
    return true;
  }

  progressOf(id: string): Progress {
    return this.round.progress.get(id) ?? progress();
  }

  get isSeries(): boolean {
    return this.games.length > 1;
  }

  get isLastRound(): boolean {
    return this.round.index + 1 >= this.games.length;
  }

  /** Everyone's running total, best first. */
  get leaderboard(): Seat[] {
    return [...this.seats].sort((a, b) => b.points - a.points || b.wins - a.wins);
  }

  /** The clock that matters now: the race's, or the current turn's. */
  get clockNow(): { left: number; total: number } {
    const { elapsed, turnGame } = this;
    if (!isTurnBased(this.round.game)) {
      const total = TIME_LIMIT[this.round.game];
      return { left: Math.min(Math.max(total - elapsed, 0), total), total };
    }
    if (!turnGame || turnGame.isOver) return { left: 0, total: 1 };
    const total = turnGame.turnLength;
    return { left: Math.min(Math.max(turnGame.turnStartsAt + total - elapsed, 0), total), total };
  }

  // Playing

  /** Reports how the person at this screen is doing in a race. */
  report(result: Progress): void {
    const player = this.playerHere;
    if (this.phase !== 'playing' || isTurnBased(this.round.game) || this.progressOf(player).isFinished) return;
    this.round.progress.set(player, result);
  }

  /** Plays a word in a turn-based game. Returns the reason when it isn't allowed. */
  play(word: string): TurnRejection | null {
    const { turnGame, elapsed } = this;
    if (!turnGame || !this.isMyTurn) return 'notYourTurn';
    if (elapsed < turnGame.turnStartsAt || elapsed >= turnGame.turnStartsAt + turnGame.turnLength) return 'notYourTurn';
    const problem = turnGame.rejection(word, turnGame.currentPlayer!, this.bank.book);
    if (!problem) this.submit(word);
    return problem;
  }

  protected submit(word: string): void {
    this.move({ kind: 'word', player: this.turnGame!.currentPlayer!, word, time: this.elapsed });
  }

  /** The next person has the screen and is ready. */
  takeScreen(): void {
    if (this.phase !== 'handoff') return;
    this.round.startsAt = this.clock() + Room.COUNTDOWN;
    this.phase = 'playing';
  }

  /** On from the results: the next round, or a rematch with new puzzles. */
  next(): void {
    if (this.phase === 'scores') this.advance();
  }

  protected advance(): void {
    if (!this.isLastRound) return this.begin(this.round.index + 1);
    for (const seat of this.seats) seat.points = seat.wins = 0;
    if (this.isMix) this.games = brawl(this.makeSeed());
    this.begin(0);
  }

  // Time

  /** Moves everything forward. Called about ten times a second. */
  tick(): void {
    const now = this.clock();
    const gap = now - this.lastTick;
    this.lastTick = now;
    // The page was in the background. The game picks up where it stopped.
    if (gap > 2 && this.phase === 'playing') {
      this.round.startsAt += gap;
      if (this.finishAt !== null) this.finishAt += gap;
    }
    this.run(now);
  }

  /** Moves the round forward: the bots, the turns, and the end of it. */
  protected run(now: number): void {
    if (this.phase !== 'playing') return;
    if (isTurnBased(this.round.game)) this.runTurns();
    else this.updateBots(this.elapsed);
    this.checkFinish(now);
  }

  protected begin(index: number): void {
    const game = this.games[index]!;
    const seed = this.makeSeed();
    const skill = this.skill?.(game);
    if (skill !== undefined) this.seats.filter((seat) => seat.skill !== null).forEach((bot, index) => (bot.skill = botSkill(skill, index)));
    const ids = this.seats.map((seat) => seat.id);
    if (ids.length < minimumPlayers(game)) throw new Error(`${game} needs more players`);
    // A fair, shuffled order whenever going first matters.
    const players = isTurnBased(game) || this.style === 'pass' ? new SeededRandom(seed, 'turn.order').shuffled(ids) : ids;
    this.deal(round(index, game, seed, this.letters, players, this.clock() + Room.COUNTDOWN));
    const isPassed = this.style === 'pass' && !isTurnBased(game);
    this.holder = isPassed ? players[0]! : null;
    this.phase = isPassed ? 'handoff' : 'playing';
  }

  /** Puts a round on the table. */
  protected deal(next: Round): void {
    this.round = next;
    this.layBoard();
    this.prepareBots();
  }

  /** Sets up the shared board of a turn-based game, with everything that has been played so far. */
  protected layBoard(): void {
    const { game, seed, letters, players, moves } = this.round;
    this.duel = game === 'duel' ? DuelGame.deal(seed, players, this.bank, letters) : null;
    this.fuse = game === 'fuse' ? FuseGame.deal(seed, players, this.bank) : null;
    for (const move of moves) this.turnGame?.apply(move);
    this.mirrorTurns();
  }

  /** Works out ahead of time how every bot's race will go. */
  protected prepareBots(): void {
    const { game, seed, letters } = this.round;
    this.finishAt = null;
    this.decision = null;
    this.racers = new Map(this.seats.filter((seat) => seat.skill !== null)
      .map((seat) => [seat.id, new Racer(game, botBeats(game, seed, seat.name, seat.skill!, this.bank, letters))]));
  }

  private updateBots(elapsed: number): void {
    if (isTurnBased(this.round.game)) return;
    for (const [id, racer] of this.racers) this.round.progress.set(id, racer.advance(elapsed, this.isMatched ? this.speedOf(racer) : 1));
  }

  /** Once the player has finished, every bot carries on in its own time. */
  private speedOf({ progress: theirs }: Racer): number {
    const { game } = this.round, mine = this.progressOf(this.playerHere);
    if (mine.isFinished) return 1;
    // In Crack nobody scores until they've found the word, so it's the guesses that say who's ahead.
    return speedFor(game === 'crack' ? (theirs.steps - mine.steps) * 0.3 : (theirs.score - mine.score) / TYPICAL[game]![2]!);
  }

  // Turns

  private runTurns(): void {
    const { turnGame, elapsed, round } = this;
    const current = turnGame?.currentPlayer;
    if (!turnGame || !current) return;

    // Anyone who has gone gives up their place.
    const gone = round.players.find((id) => this.seat(id).presence === 'gone' && !round.left.has(id));
    if (gone !== undefined) {
      round.left.add(gone);
      return this.move({ kind: 'left', player: gone, time: Math.max(elapsed, turnGame.turnStartsAt) });
    }
    // No people left in a game of Fuse: don't make them watch the bots.
    if (this.fuse && round.players.every((id) => this.seat(id).skill !== null || this.fuse!.livesOf(id) === 0)) {
      return this.move({ kind: 'stop', player: current, time: elapsed });
    }
    if (elapsed < turnGame.turnStartsAt) return;

    const { name, skill } = this.seat(current);
    if (skill !== null) {
      const { delay, word } = this.decide(name, skill);
      if (word !== null && elapsed >= turnGame.turnStartsAt + delay) {
        const isLegal = turnGame.rejection(word, current, this.bank.book) === null;
        return this.move(isLegal ? { kind: 'word', player: current, word, time: elapsed } : { kind: 'timeout', player: current, time: elapsed });
      }
    }
    if (elapsed >= this.deadline(turnGame)) this.move({ kind: 'timeout', player: current, time: elapsed });
  }

  /** When the current turn is over. */
  protected deadline(game: TurnGame): number {
    return game.turnStartsAt + game.turnLength;
  }

  private decide(name: string, skill: number): BotDecision {
    const { seed, moves } = this.round;
    if (this.decision?.index !== moves.length) {
      const choice = this.duel
        ? decideDuel(this.duel, seed, name, moves.length, skill, this.bank)
        : decideFuse(this.fuse!, seed, name, moves.length, skill);
      this.decision = { index: moves.length, choice };
    }
    return this.decision.choice;
  }

  protected move(move: TurnMove): void {
    this.round.moves.push(move);
    this.turnGame!.apply(move);
    this.mirrorTurns();
  }

  /** Copies a turn-based board onto everyone's scoreboard entry. */
  private mirrorTurns(): void {
    const { turnGame, round } = this;
    if (turnGame) for (const id of round.players) round.progress.set(id, turnGame.progress(id));
  }

  // Finishing

  /** True when no person is still racing. The rest of the bots' race is skipped then. */
  protected get isEveryoneDone(): boolean {
    return this.progressOf(this.playerHere).isFinished;
  }

  private checkFinish(now: number): void {
    const { round, elapsed, turnGame } = this;
    if (this.finishAt === null) {
      if (turnGame) {
        if (turnGame.isOver) this.finishAt = now + 2.6;
      } else if (elapsed >= TIME_LIMIT[round.game] + this.grace) {
        this.finishAt = now;
      } else if (this.isEveryoneDone) {
        this.finishAt = now + Room.LAST_LOOK;
      }
    }
    if (this.finishAt === null || now < this.finishAt) return;
    this.finishAt = null;
    const following = this.holder === null ? undefined : round.players[round.players.indexOf(this.holder) + 1];
    if (following === undefined) {
      this.finish();
    } else {
      this.holder = following;
      this.phase = 'handoff';
    }
  }

  protected finish(): void {
    const { round } = this;
    // Bots get credit for what they would have done in the time left.
    this.updateBots(TIME_LIMIT[round.game]);
    for (const id of round.players) if (this.seat(id).presence === 'gone') round.left.add(id);
    round.standings = standings(round.players, round.progress, round.left);
    for (const standing of round.standings) {
      const seat = this.seat(standing.id);
      seat.points += standing.points;
      seat.isReady = false;
      if (standing.place === 1 && !standing.left) seat.wins += 1;
    }
    this.holder = null;
    this.phase = 'scores';
    this.onFinish(round);
  }
}
