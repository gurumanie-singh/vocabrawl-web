import { type Progress, progress } from './game.ts';
import { SeededRandom } from './random.ts';
import type { TurnGame, TurnMove, TurnRejection } from './turns.ts';
import type { FuseChunk, WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

export interface FuseTurn {
  player: string;
  letters: string;
  /** The word played, or `null` if the fuse ran out. */
  word: string | null;
}

/**
 * Fuse: type a word containing the letters shown before the fuse burns down. Miss and you lose a
 * life. Last one standing wins.
 */
export class FuseGame implements TurnGame {
  static readonly OPENING_TURN = 14;
  static readonly SHORTEST_TURN = 6;
  static readonly PAUSE_AFTER_WORD = 0.7;
  static readonly PAUSE_AFTER_BANG = 2.2;

  readonly livesEach: number;
  readonly lives = new Map<string, number>();
  /** Players who are out, first to go first. */
  readonly out: string[] = [];
  readonly history: FuseTurn[] = [];
  readonly usedWords = new Set<string>();
  turnStartsAt = 0;
  isOver: boolean;
  private position = 0;

  constructor(readonly order: readonly string[], private readonly chunks: readonly FuseChunk[]) {
    this.livesEach = order.length <= 2 ? 3 : 2;
    for (const player of order) this.lives.set(player, this.livesEach);
    this.isOver = order.length < 2;
  }

  /** Easy letters first, harder ones as the game heats up. */
  static deal(seed: number, players: readonly string[], bank: WordBank): FuseGame {
    const random = new SeededRandom(seed, 'fuse');
    const pools = new Map<number, FuseChunk[]>();
    for (const tier of [...bank.fuse.keys()].sort()) pools.set(tier, random.shuffled(bank.fuse.get(tier)!));
    const take = (tier: number) => pools.get(tier)?.pop();
    const chunks: FuseChunk[] = [];
    for (let turn = 0; turn < 120; turn++) {
      const chunk = take(FuseGame.tier(turn, players.length, random.int(10))) ?? take(2) ?? take(1) ?? take(3);
      if (chunk) chunks.push(chunk);
    }
    return new FuseGame(players, chunks);
  }

  static tier(turn: number, players: number, roll: number): number {
    const lap = Math.floor(turn / Math.max(players, 1));
    if (lap <= 1) return 1;
    if (lap <= 4) return roll < 5 ? 1 : 2;
    if (lap <= 8) return roll < 2 ? 1 : roll < 7 ? 2 : 3;
    return roll < 4 ? 2 : 3;
  }

  get chunk(): FuseChunk | undefined {
    return this.chunks[this.history.length % this.chunks.length];
  }

  get letters(): string {
    return this.chunk?.letters ?? '';
  }

  /** The fuse shortens every lap. */
  get turnLength(): number {
    return Math.max(FuseGame.SHORTEST_TURN, FuseGame.OPENING_TURN - Math.floor(this.history.length / this.order.length));
  }

  get currentPlayer(): string | null {
    return this.isOver ? null : this.order[this.position]!;
  }

  livesOf(player: string): number {
    return this.lives.get(player) ?? 0;
  }

  rejection(word: string, player: string, book: WordBook): TurnRejection | null {
    if (this.currentPlayer !== player) return 'notYourTurn';
    if (word.length <= this.letters.length || word.length < 3) return 'tooShort';
    if (!word.includes(this.letters)) return 'missingLetters';
    if (this.usedWords.has(word)) return 'alreadyUsed';
    return book.contains(word) ? null : 'notAWord';
  }

  apply(move: TurnMove): void {
    if (this.isOver) return;
    if (move.kind === 'stop') {
      this.isOver = true;
    } else if (move.kind === 'left') {
      const wasTheirTurn = this.currentPlayer === move.player;
      if (this.livesOf(move.player) > 0) this.loseLives(move.player, this.livesOf(move.player));
      if (wasTheirTurn && !this.isOver) this.passTurn(move.time + FuseGame.PAUSE_AFTER_WORD);
    } else if (move.player !== this.currentPlayer) {
      return;
    } else if (move.kind === 'word') {
      const word = move.word ?? '';
      if (!word.includes(this.letters) || this.usedWords.has(word)) return;
      this.history.push({ player: move.player, letters: this.letters, word });
      this.usedWords.add(word);
      this.passTurn(move.time + FuseGame.PAUSE_AFTER_WORD);
    } else {
      this.history.push({ player: move.player, letters: this.letters, word: null });
      this.loseLives(move.player, 1);
      if (!this.isOver) this.passTurn(move.time + FuseGame.PAUSE_AFTER_BANG);
    }
  }

  private loseLives(player: string, count: number): void {
    this.lives.set(player, this.livesOf(player) - count);
    if (this.livesOf(player) > 0) return;
    this.out.push(player);
    this.isOver = this.order.filter((other) => this.livesOf(other) > 0).length < 2;
  }

  private passTurn(startingAt: number): void {
    do this.position = (this.position + 1) % this.order.length;
    while (this.livesOf(this.order[this.position]!) <= 0);
    this.turnStartsAt = startingAt;
  }

  /** Scores put survivors first, then whoever lasted longest. */
  progress(player: string): Progress {
    const lives = this.livesOf(player);
    return progress({
      score: lives > 0 ? 1000 + lives * 100 : Math.max(0, this.out.indexOf(player)) * 100,
      steps: this.history.filter((turn) => turn.player === player && turn.word !== null).length,
      isSolved: lives > 0,
      isFinished: this.isOver || lives === 0,
    });
  }
}
