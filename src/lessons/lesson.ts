import { type Game, isTurnBased } from '../games/game.ts';
import { MARKS, seat } from '../match/players.ts';
import { Room } from '../match/room.ts';
import type { Coach } from '../play/race.ts';
import { type ListName, WordBank } from '../words/bank.ts';
import lessons from './lessons.json';

/** One thing the coach says, and what happens next: the player does something, the rival does, or there's something to look at. */
export interface Step {
  /** What matters most is between asterisks. */
  say: string;
  /** What to do, written the way `Coach` reads it. */
  press?: string;
  /** What the rival plays, or nothing when they run out of time. */
  rival?: string;
  /** The numbers of letters in the last word, or the players `me` and `rival`. */
  look?: string[];
}

export interface Script {
  /** Deals the puzzles in the order the steps need them. */
  seed: number;
  /** Everything these puzzles are made of, so a lesson can start before the real lists are here. */
  words: Partial<Record<ListName, string[]>>;
  steps: Step[];
}

/** `lessons.json` is the same file as in the app. Brawl only has a few words, because it's made of the other games. */
const { brawl, ...scripts } = lessons;
export const BRAWL = brawl;
export const SCRIPTS: Record<Game, Script> = scripts;

/** How long the last thing that happened stays on its own before the coach goes on. */
const PAUSE: Record<Game, number> = { crack: 1.3, duel: 1.3, scramble: 0.5, grid: 0.9, ladder: 0.45, fuse: 1.1, blitz: 0.6, flock: 0.9 };

/** A table for one, where nothing counts. The rival does what the lesson says, and time only passes when it's told to. */
class LessonRoom extends Room {
  constructor(game: Game, mark: number, private readonly time = { now: 0 }) {
    const { seed, words } = SCRIPTS[game];
    const me = seat('me', 'You', mark), rival = seat('rival', 'Rival', (mark + 2) % MARKS.length);
    super({
      style: 'solo', games: [game], seats: isTurnBased(game) ? [me, rival] : [me],
      bank: new WordBank((name) => new TextEncoder().encode(words[name]?.join('\n'))),
      clock: () => time.now, makeSeed: () => seed,
    });
    this.start();
    // Nobody has to get ready for a lesson.
    time.now += Room.COUNTDOWN;
  }

  /** Lets time pass, up to a moment of the current turn: 1 is the end of it. */
  pass(seconds: number, upTo: number): void {
    const { turnGame, time } = this;
    if (!turnGame || turnGame.isOver) return;
    const latest = this.round.startsAt + turnGame.turnStartsAt + turnGame.turnLength * upTo;
    time.now = Math.max(time.now, Math.min(time.now + seconds, latest));
  }

  /** The rival's turn. */
  answer(word: string): void {
    this.move({ kind: word ? 'word' : 'timeout', player: 'rival', word, time: this.elapsed });
  }
}

/** Words in Flock can be picked in any order. This is the same number of them, in the order the lesson has them. */
function inOrder(input: string, press: string): string {
  const words = press.slice(0, -1).split(' '), picked = input.replace('>', '').split(' ');
  if (!picked.every((word) => words.includes(word))) return input;
  return input.endsWith('>') ? press : words.slice(0, picked.length).join(' ');
}

/**
 * Teaches a game by playing it: a real board with puzzles that were picked for this, and a coach who
 * says what to press.
 *
 * Like a room, it never starts timers of its own. `advance()` moves it forward.
 */
export class Lesson implements Coach {
  /** Long enough to read whose turn it is. */
  static readonly THINKING = 2;
  /** How much of a turn goes by while the player reads. The rest of it waits for them. */
  static readonly READING = 0.45;
  /** How long a whole fuse takes to burn down when the rival has no answer. */
  static readonly BURNING = 4;

  readonly steps: readonly Step[];
  readonly room: LessonRoom;
  index = 0;
  /** What has been pressed in this step so far. */
  pressed = '';
  /** Goes up whenever something else is pressed. */
  misses = 0;
  /** What this step was for has happened, and the next one follows in a moment. */
  isDone = false;
  isOver = false;
  private left = 0;

  constructor(readonly game: Game, mark: number) {
    this.steps = SCRIPTS[game].steps;
    this.room = new LessonRoom(game, mark);
    this.begin();
  }

  get step(): Step {
    return this.steps[this.index]!;
  }

  get isLast(): boolean {
    return this.index + 1 === this.steps.length;
  }

  /** True while there's only something to read. It goes on when the player says so. */
  get isReading(): boolean {
    return this.step.press === undefined && this.step.rival === undefined;
  }

  accepts(given: string): boolean {
    const { press } = this.step;
    const input = this.game === 'flock' ? inOrder(given, press ?? '') : given;
    if (this.isDone || !press?.startsWith(input)) {
      this.misses += 1;
      return false;
    }
    this.pressed = input;
    if (input === press) this.finish();
    return true;
  }

  next(): void {
    if (this.isLast) this.isOver = true;
    if (this.isOver) return;
    this.index += 1;
    this.begin();
  }

  private begin(): void {
    this.pressed = '';
    this.isDone = false;
    this.left = Lesson.THINKING;
  }

  private finish(): void {
    this.isDone = true;
    this.left = PAUSE[this.game];
  }

  /** Called for every frame. */
  advance(seconds: number): void {
    const { step, room } = this;
    if (this.isReading || this.isOver) return;
    if (this.isDone) {
      room.pass(seconds, Lesson.READING);
      this.left -= seconds;
      if (this.left <= 0) this.next();
    } else if (step.rival === '') {
      // Faster than usual, because nobody has to come up with anything.
      room.pass(seconds * (room.clockNow.total / Lesson.BURNING), 1);
      // Adding up lots of small steps never quite gets there.
      if (room.clockNow.left < 0.01) this.rivalPlays('');
    } else {
      room.pass(seconds, Lesson.READING);
      if (step.rival === undefined) return;
      this.left -= seconds;
      if (this.left <= 0) this.rivalPlays(step.rival);
    }
  }

  private rivalPlays(word: string): void {
    this.room.answer(word);
    this.finish();
  }
}
