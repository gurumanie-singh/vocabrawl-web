import { type Beat, beatAt, botBeats, type BotDecision, decideDuel, decideFuse } from '../bots/run.ts';
import { DuelGame } from '../games/duel.ts';
import { FuseGame } from '../games/fuse.ts';
import { type Game, GAMES, isTurnBased, minimumPlayers, type Progress, progress, TIME_LIMIT } from '../games/game.ts';
import { SeededRandom } from '../games/random.ts';
import { type Standing, standings } from '../games/ranking.ts';
import type { TurnGame, TurnMove, TurnRejection } from '../games/turns.ts';
import type { WordBank } from '../words/bank.ts';
import { botSkill, type Seat } from './players.ts';

/** `solo` is one person against bots. `pass` is several people sharing a screen. */
export type Style = 'solo' | 'pass';

/** `handoff` waits for the next person to take the screen. `scores` shows a round's results. */
export type Phase = 'handoff' | 'playing' | 'scores';

export interface Round {
  readonly index: number;
  readonly game: Game;
  readonly seed: number;
  /** Who is playing, in turn order. */
  readonly players: readonly string[];
  startsAt: number;
  readonly progress: Map<string, Progress>;
  readonly moves: TurnMove[];
  standings: Standing[];
}

export interface RoomOptions {
  style: Style;
  seats: Seat[];
  /** The games to play, in order. A single game has one entry. */
  games: readonly Game[];
  /** A brawl, which is mixed again for every rematch. */
  isMix?: boolean;
  bank: WordBank;
  /** How strong the bots should be. Asked again before a rematch, so matched bots keep up with the player. */
  skill?: () => number;
  clock?: () => number;
  makeSeed?: () => number;
  /** Called once per finished round, for keeping statistics. */
  onFinish?: (round: Round) => unknown;
}

/** Seconds from a steady clock. */
export const uptime = (): number => performance.now() / 1000;

export const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

/** Three different games. */
export const brawl = (seed: number): Game[] => new SeededRandom(seed, 'mix').shuffled(GAMES).slice(0, 3);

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
  readonly seats: Seat[];
  readonly bank: WordBank;
  games: readonly Game[];
  phase: Phase = 'playing';
  round!: Round;
  /** The board of a turn-based game. */
  duel: DuelGame | null = null;
  fuse: FuseGame | null = null;
  /** Who should have the screen, when it's passed around. */
  holder: string | null = null;

  private readonly isMix: boolean;
  private readonly clock: () => number;
  private readonly makeSeed: () => number;
  private readonly skill: (() => number) | undefined;
  private readonly onFinish: (round: Round) => unknown;
  private lastTick: number;
  private beats = new Map<string, Beat[]>();
  /** What the bot whose turn it is will do. */
  private decision: { index: number; choice: BotDecision } | null = null;
  private finishAt: number | null = null;

  constructor(options: RoomOptions) {
    this.style = options.style;
    this.seats = options.seats;
    this.games = options.games;
    this.isMix = options.isMix ?? false;
    this.bank = options.bank;
    this.clock = options.clock ?? uptime;
    this.makeSeed = options.makeSeed ?? randomSeed;
    this.skill = options.skill;
    this.onFinish = options.onFinish ?? (() => {});
    this.lastTick = this.clock();
    this.begin(0);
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

  /** The person at this screen. */
  get playerHere(): string {
    if (this.style === 'solo') return this.seats[0]!.id;
    return this.turnGame?.currentPlayer ?? this.holder ?? this.seats[0]!.id;
  }

  /** True when the person at this screen can play a word. */
  get isMyTurn(): boolean {
    const current = this.turnGame?.currentPlayer;
    return this.phase === 'playing' && !!current && this.seat(current).skill === null;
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
    const player = turnGame.currentPlayer!;
    const problem = turnGame.rejection(word, player, this.bank.book);
    if (!problem) this.move({ kind: 'word', player, word, time: elapsed });
    return problem;
  }

  /** The next person has the screen and is ready. */
  takeScreen(): void {
    if (this.phase !== 'handoff') return;
    this.round.startsAt = this.clock() + Room.COUNTDOWN;
    this.phase = 'playing';
  }

  /** On from the results: the next round, or a rematch with new puzzles. */
  next(): void {
    if (this.phase !== 'scores') return;
    if (!this.isLastRound) return this.begin(this.round.index + 1);
    for (const seat of this.seats) seat.points = seat.wins = 0;
    if (this.isMix) this.games = brawl(this.makeSeed());
    const skill = this.skill?.();
    if (skill !== undefined) this.seats.filter((seat) => seat.skill !== null).forEach((bot, index) => (bot.skill = botSkill(skill, index)));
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
    if (this.phase !== 'playing') return;
    if (isTurnBased(this.round.game)) this.runTurns();
    else this.updateBots(this.elapsed);
    this.checkFinish(now);
  }

  private begin(index: number): void {
    const game = this.games[index]!;
    const seed = this.makeSeed();
    const ids = this.seats.map((seat) => seat.id);
    if (ids.length < minimumPlayers(game)) throw new Error(`${game} needs more players`);
    // A fair, shuffled order whenever going first matters.
    const players = isTurnBased(game) || this.style === 'pass' ? new SeededRandom(seed, 'turn.order').shuffled(ids) : ids;
    this.round = {
      index, game, seed, players, startsAt: this.clock() + Room.COUNTDOWN, progress: new Map(), moves: [], standings: [],
    };
    this.finishAt = null;
    this.decision = null;
    this.duel = game === 'duel' ? DuelGame.deal(seed, players, this.bank) : null;
    this.fuse = game === 'fuse' ? FuseGame.deal(seed, players, this.bank) : null;
    this.beats = new Map(this.seats.filter((seat) => seat.skill !== null)
      .map((seat) => [seat.id, botBeats(game, seed, seat.name, seat.skill!, this.bank)]));
    this.mirrorTurns();
    const isPassed = this.style === 'pass' && !isTurnBased(game);
    this.holder = isPassed ? players[0]! : null;
    this.phase = isPassed ? 'handoff' : 'playing';
  }

  private updateBots(elapsed: number): void {
    if (isTurnBased(this.round.game)) return;
    for (const [id, beats] of this.beats) this.round.progress.set(id, beatAt(beats, elapsed));
  }

  // Turns

  private runTurns(): void {
    const { turnGame, elapsed } = this;
    const current = turnGame?.currentPlayer;
    if (!turnGame || !current) return;

    // No people left in a game of Fuse: don't make them watch the bots.
    if (this.fuse && this.seats.every((seat) => seat.skill !== null || this.fuse!.livesOf(seat.id) === 0)) {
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
    if (elapsed >= turnGame.turnStartsAt + turnGame.turnLength) this.move({ kind: 'timeout', player: current, time: elapsed });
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

  private move(move: TurnMove): void {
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

  private checkFinish(now: number): void {
    const { round, elapsed, turnGame } = this;
    if (this.finishAt === null) {
      if (isTurnBased(round.game)) {
        if (turnGame!.isOver) this.finishAt = now + 2.6;
      } else if (elapsed >= TIME_LIMIT[round.game] + 0.3) {
        this.finishAt = now;
      } else if (this.progressOf(this.playerHere).isFinished) {
        // The rest of the bots' race is skipped.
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

  private finish(): void {
    const { round } = this;
    // Bots get credit for what they would have done in the time left.
    this.updateBots(TIME_LIMIT[round.game]);
    round.standings = standings(round.players, round.progress);
    for (const standing of round.standings) {
      const seat = this.seat(standing.id);
      seat.points += standing.points;
      if (standing.place === 1) seat.wins += 1;
    }
    this.holder = null;
    this.phase = 'scores';
    this.onFinish(round);
  }
}
