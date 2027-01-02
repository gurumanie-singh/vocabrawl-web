import { EXACT, type Guess, isAllExact, type Mark, marksFor, MAX_GUESSES, type Progress, progress, USUAL_LENGTH, type WordLength } from './game.ts';
import { SeededRandom } from './random.ts';
import type { TurnGame, TurnMove, TurnRejection } from './turns.ts';
import type { WordBank } from '../words/bank.ts';
import type { WordBook } from '../words/book.ts';

export interface DuelGuess extends Guess {
  player: string;
  points: number;
}

export interface DuelRound {
  answer: string;
  guesses: DuelGuess[];
  solver: string | null;
}

/**
 * Duel: one hidden word, one shared board, take turns guessing.
 *
 * Points go to whoever reveals something new, plus a bonus for the final word.
 */
export class DuelGame implements TurnGame {
  static readonly SOLVE_BONUS = 10;
  static readonly EXACT_POINTS = 2;
  static readonly PRESENT_POINTS = 1;
  /** How long everyone sees the answer before the next word. */
  static readonly REVEAL_PAUSE = 4;

  readonly turnLength = 40;
  readonly rounds: DuelRound[];
  readonly scores = new Map<string, number>();
  roundIndex = 0;
  turnStartsAt = 0;
  isOver: boolean;
  /** Everyone who hasn't left. */
  readonly active: Set<string>;
  private turn = 0;
  private timeoutsInARow = 0;

  constructor(readonly order: readonly string[], answers: readonly string[]) {
    this.active = new Set(order);
    this.rounds = answers.map((answer) => ({ answer, guesses: [], solver: null }));
    for (const player of order) this.scores.set(player, 0);
    this.isOver = order.length < 2 || answers.length === 0;
  }

  /** One word per player, so everyone gets to open once. */
  static deal(seed: number, players: readonly string[], bank: WordBank, letters: WordLength = USUAL_LENGTH): DuelGame {
    const random = new SeededRandom(seed, 'duel.answers');
    const answers: string[] = [];
    while (answers.length < Math.max(2, players.length)) {
      const word = random.pick(bank.answers(letters));
      if (word === undefined) break;
      if (!answers.includes(word)) answers.push(word);
    }
    return new DuelGame(players, answers);
  }

  get letters(): WordLength {
    return this.round.answer.length as WordLength;
  }

  get round(): DuelRound {
    return this.rounds[Math.min(this.roundIndex, this.rounds.length - 1)]!;
  }

  /** The word that has just ended, while its answer is still on show. */
  revealing(time: number): DuelRound | null {
    if (this.isOver) return this.round;
    const isPausing = this.roundIndex > 0 && time < this.turnStartsAt && this.round.guesses.length === 0;
    return isPausing ? this.rounds[this.roundIndex - 1]! : null;
  }

  /** Each word is opened by the next player along, skipping anyone who has left. */
  get currentPlayer(): string | null {
    if (this.isOver) return null;
    const { order, active } = this;
    const first = this.roundIndex + this.turn;
    return order.map((_, step) => order[(first + step) % order.length]!).find((player) => active.has(player)) ?? null;
  }

  rejection(word: string, player: string, book: WordBook): TurnRejection | null {
    if (this.currentPlayer !== player) return 'notYourTurn';
    if (word.length !== this.letters) return 'tooShort';
    if (this.round.guesses.some((guess) => guess.word === word)) return 'alreadyUsed';
    return word === this.round.answer || book.contains(word) ? null : 'notAWord';
  }

  apply(move: TurnMove): void {
    if (this.isOver) return;
    if (move.kind === 'stop') {
      this.isOver = true;
    } else if (move.kind === 'left') {
      if (this.currentPlayer === move.player) this.passTurn(move.player, move.time);
      this.active.delete(move.player);
      this.isOver = this.active.size < 2;
    } else if (move.player !== this.currentPlayer) {
      return;
    } else if (move.kind === 'word') {
      if (move.word?.length === this.letters) this.play(move.word, move.player, move.time);
    } else {
      this.timeoutsInARow += 1;
      if (this.timeoutsInARow >= this.active.size * 2) this.endRound(null, move.time);
      else this.passTurn(move.player, move.time);
    }
  }

  private play(word: string, player: string, time: number): void {
    const marks = marksFor(word, this.round.answer);
    const points = DuelGame.points(word, marks, this.round.guesses);
    this.round.guesses.push({ player, word, marks, points });
    this.scores.set(player, (this.scores.get(player) ?? 0) + points);
    this.timeoutsInARow = 0;
    if (isAllExact(marks)) this.endRound(player, time);
    else if (this.round.guesses.length >= MAX_GUESSES) this.endRound(null, time);
    else this.passTurn(player, time);
  }

  /** On to whoever is next in order and still playing. */
  private passTurn(from: string, time: number): void {
    const { order, active } = this;
    let next = order.indexOf(from);
    do next = (next + 1) % order.length;
    while (!active.has(order[next]!));
    this.turn = (next - (this.roundIndex % order.length) + order.length) % order.length;
    this.turnStartsAt = time;
  }

  private endRound(solver: string | null, time: number): void {
    this.round.solver = solver;
    this.timeoutsInARow = 0;
    if (this.roundIndex + 1 >= this.rounds.length) {
      this.isOver = true;
      return;
    }
    this.roundIndex += 1;
    this.turn = 0;
    this.turnStartsAt = time + DuelGame.REVEAL_PAUSE;
  }

  /** Pays only for what this guess adds to what the board already showed. */
  static points(word: string, marks: readonly Mark[], earlier: readonly Guess[]): number {
    const exact = new Set<number>();
    const known = new Map<string, number>();
    for (const guess of earlier) {
      guess.marks.forEach((mark, index) => mark === EXACT && exact.add(index));
      for (const [letter, count] of found(guess.word, guess.marks)) known.set(letter, Math.max(known.get(letter) ?? 0, count));
    }
    let points = 0;
    const newExact = new Map<string, number>();
    marks.forEach((mark, index) => {
      if (mark !== EXACT || exact.has(index)) return;
      newExact.set(word[index]!, (newExact.get(word[index]!) ?? 0) + 1);
      points += DuelGame.EXACT_POINTS;
    });
    for (const [letter, count] of found(word, marks)) {
      points += Math.max(0, count - (known.get(letter) ?? 0) - (newExact.get(letter) ?? 0)) * DuelGame.PRESENT_POINTS;
    }
    return points + (isAllExact(marks) ? DuelGame.SOLVE_BONUS : 0);
  }

  progress(player: string): Progress {
    const steps = this.rounds.filter((round) => round.solver === player).length;
    return progress({ score: this.scores.get(player) ?? 0, steps, isSolved: steps > 0, isFinished: this.isOver || !this.active.has(player) });
  }
}

/** How many of each letter a guess proved to be in the word. */
function found(word: string, marks: readonly Mark[]): Map<string, number> {
  const result = new Map<string, number>();
  marks.forEach((mark, index) => {
    if (mark) result.set(word[index]!, (result.get(word[index]!) ?? 0) + 1);
  });
  return result;
}
