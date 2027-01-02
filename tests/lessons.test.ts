// How to play: every lesson can be finished, and what it says is true.

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DuelGame } from '../src/games/duel.ts';
import { FlockGame } from '../src/games/flock.ts';
import { FuseGame } from '../src/games/fuse.ts';
import { type Game, GAMES, MAX_GUESSES, TIME_LIMIT } from '../src/games/game.ts';
import { pointsFor } from '../src/games/ranking.ts';
import { BRAWL, Lesson, SCRIPTS } from '../src/lessons/lesson.ts';
import { BlitzPlay } from '../src/play/blitz.ts';
import { CrackPlay } from '../src/play/crack.ts';
import { FlockPlay } from '../src/play/flock.ts';
import { GridPlay } from '../src/play/grid.ts';
import { LadderPlay } from '../src/play/ladder.ts';
import { ScramblePlay } from '../src/play/scramble.ts';
import { TurnPlay } from '../src/play/turn.ts';
import { bank } from './bank.ts';

const PLAYS = { crack: CrackPlay, duel: TurnPlay, scramble: ScramblePlay, grid: GridPlay, ladder: LadderPlay, fuse: TurnPlay, blitz: BlitzPlay, flock: FlockPlay };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Someone taking a lesson. */
class Learner {
  readonly lesson: Lesson;
  readonly play: any;

  constructor(readonly game: Game, private readonly frame = 1 / 60) {
    this.lesson = new Lesson(game, 0);
    this.play = new PLAYS[game](this.lesson.room, this.lesson.room.round);
    this.play.coach = this.lesson;
  }

  wait(seconds: number): void {
    for (let time = 0; time < seconds; time += this.frame) {
      this.lesson.advance(this.frame);
      vi.advanceTimersByTime(this.frame * 1000);
      this.play.tick();
    }
  }

  /** One thing after another, the way the boards pass them on. */
  press(input: string): void {
    if (this.game === 'blitz') return this.play.choose(this.play.question.options.indexOf(input));
    if (this.game === 'flock' && input.length > 1) {
      // In any order.
      for (const word of input.replace('>', '').split(' ').reverse()) this.play.pick(word);
      return input.endsWith('>') ? this.play.submit() : undefined;
    }
    for (const key of input) {
      if (key === '>') (this.play.enter ?? this.play.submit).call(this.play);
      else if (key === '~') this.play.mix();
      else if (/\d/.test(key)) this.play.select(Number(key) - 1);
      else this.play.type(key);
    }
  }

  /** Does what the coach says, up to the step after `index`. */
  follow(until = Infinity): void {
    const { lesson } = this;
    for (let guard = 0; !lesson.isOver && lesson.index < until; guard++) {
      if (guard > 40) throw new Error(`${this.game} is stuck at ${lesson.index}: ${lesson.step.say}`);
      const { index } = lesson;
      if (lesson.step.press !== undefined) this.press(lesson.step.press);
      if (lesson.isReading) lesson.next();
      else for (let waited = 0; lesson.index === index && waited < 10; waited += 0.5) this.wait(0.5);
    }
  }
}

/** The step where the coach says this. */
const stepOf = (game: Game, words: string): number => {
  const index = SCRIPTS[game].steps.findIndex(({ say }) => say.includes(words));
  expect(index, `${game}: ${words}`).toBeGreaterThanOrEqual(0);
  return index;
};
const at = (game: Game, words: string): Learner => {
  const learner = new Learner(game);
  learner.follow(stepOf(game, words));
  return learner;
};
const last = (game: Game): string => SCRIPTS[game].steps.at(-1)!.say;

describe.each([...GAMES])('%s', (game) => {
  test.each([1 / 120, 1 / 60, 1 / 7])('can be learned from start to finish at %f seconds a frame', (frame) => {
    const learner = new Learner(game, frame);
    learner.follow();
    expect(learner.lesson.isOver).toBe(true);
    expect(learner.lesson.index).toBe(SCRIPTS[game].steps.length - 1);
  });

  test('says one thing at a time, and ends with something to read', () => {
    const { steps } = SCRIPTS[game];
    expect(steps.length).toBeGreaterThan(2);
    expect(steps.at(-1)).not.toHaveProperty('press');
    for (const step of steps) {
      expect(step.say.replaceAll('*', '').length, step.say).toBeLessThan(135);
      expect((step.say.match(/\*\*/g) ?? []).length % 2, step.say).toBe(0);
      expect(step.press === undefined || step.rival === undefined).toBe(true);
      expect(step.say).not.toMatch(/['"]|  /);
      // The word to spell is the one that stands out.
      if (step.press && /^[A-Z]{3,}>?$/.test(step.press) && game !== 'blitz') expect(step.say).toContain(`**${step.press.replace('>', '')}**`);
    }
  });

  test('nothing else can be played, and nothing goes wrong', () => {
    const learner = new Learner(game);
    const { lesson, play } = learner;
    for (let guard = 0; !lesson.isOver && guard < 40; guard++) {
      const before = JSON.stringify([lesson.index, lesson.room.round.moves.length, play.game?.score, play.game?.index]);
      for (const key of 'QZ<>/~4') {
        if (lesson.step.press?.startsWith(key)) continue;
        if (key === '<') (play.delete ?? play.clear)?.call(play);
        else if (key === '/') play.skip?.();
        else if (game === 'flock') {
          if (/[QZ4]/.test(key)) learner.press(play.words.find((word: string) => !lesson.step.press?.includes(word)) ?? 'NOTHING');
          else if (key === '>') play.submit();
          else play.mix();
        }
        else if (game === 'blitz') play.choose(play.question?.options.findIndex((word: string) => word !== lesson.step.press));
        else if (key !== '>' || play.enter || play.submit) learner.press(key === '~' && !play.mix ? 'Q' : /\d/.test(key) && !play.select ? 'Z' : key);
      }
      learner.wait(0.05);
      expect(JSON.stringify([lesson.index, lesson.room.round.moves.length, play.game?.score, play.game?.index])).toBe(before);
      const { index } = lesson;
      learner.follow(index + 1);
      if (lesson.isLast) lesson.next();
    }
    expect(lesson.isOver).toBe(true);
  });

  test('uses words from the real lists', () => {
    const { words, steps } = SCRIPTS[game];
    for (const word of words.dictionary!) expect(bank.book.contains(word), word).toBe(true);
    for (const { press, rival } of steps) {
      for (const word of (rival || press || '').replace('>', '').split(' ')) if (word.length > 2) expect(bank.book.contains(word), word).toBe(true);
    }
    for (const word of words.answers ?? []) expect(bank.answers(5)).toContain(word);
    for (const word of words.scramble ?? []) expect(bank.scramble.get(word.length)).toContain(word);
    for (const line of words.fuse ?? []) expect([...bank.fuse.values()].flat().map(({ letters }) => letters)).toContain(line.split(' ')[1]);
    for (const line of words.meanings ?? []) {
      const [, , word, definition] = line.split('|');
      expect(bank.meanings).toContainEqual(expect.objectContaining({ word, definition }));
    }
  });
});

describe('what the coach says is true', () => {
  test('Crack: which letters are where', () => {
    const { play } = at('crack', 'sits square');
    expect(play.game.guesses[0]).toEqual({ word: 'COUNT', marks: [2, 1, 1, 0, 0] });
    for (const { say, look } of SCRIPTS.crack.steps) {
      if (!look) continue;
      const mark = say.includes('square') ? 2 : say.includes('crooked') ? 1 : 0;
      expect(look.map(Number)).toEqual([0, 1, 2, 3, 4].filter((index) => play.game.guesses[0].marks[index] === mark).map((index) => index + 1));
      for (const place of look) expect(say).toContain(`**${'COUNT'[Number(place) - 1]}**`);
    }
    expect(last('crack')).toContain('six guesses and three minutes');
    expect([MAX_GUESSES, TIME_LIMIT.crack]).toEqual([6, 180]);
  });

  test('Duel: how many points each word is worth', () => {
    const { lesson } = at('duel', 'That’s 6 points');
    expect(DuelGame.EXACT_POINTS).toBe(2);
    expect(DuelGame.PRESENT_POINTS).toBe(1);
    expect(lesson.room.duel!.scores.get('me')).toBe(6);
    const { lesson: later } = at('duel', 'Only what’s new scores');
    const [mine, theirs] = later.room.duel!.round.guesses;
    // R, E and A weren't in the right place before.
    expect(theirs!.marks).toEqual([2, 2, 2, 2, 0]);
    expect([1, 2, 3].map((index) => mine!.marks[index])).toEqual([0, 1, 1]);
    const { lesson: end } = at('duel', 'worth 10 more');
    expect(end.room.duel!.scores.get('me')).toBe(16);
    expect(end.room.duel!.rounds[0]!.solver).toBe('me');
    expect(end.room.duel!.rounds).toHaveLength(2);
  });

  test('Scramble: longer words and streaks', () => {
    const learner = at('scramble', 'Longer words score more');
    expect(learner.play.word).toBe('');
    expect(learner.play.game.current.answer).toBe('PLANET');
    const { play } = at('scramble', 'Two in a row');
    expect(play.game.streak).toBe(2);
    expect(last('scramble')).toContain('75 seconds');
    expect(TIME_LIMIT.scramble).toBe(75);
  });

  test('Grid: one word goes straight and the other round corners', () => {
    const { play } = new Learner('grid');
    const isStraight = (word: string) => {
      const path: number[] = play.game.trace(word);
      return path.every((square, index) => index === 0 || Math.floor(square / 4) === Math.floor(path[index - 1]! / 4) || square % 4 === path[index - 1]! % 4);
    };
    expect(isStraight('STONE')).toBe(true);
    expect(isStraight('GRAPE')).toBe(false);
    // Every letter is there once, so the line can only mean one thing.
    expect(new Set(play.game.letters).size).toBe(16);
    expect(TIME_LIMIT.grid).toBe(80);
  });

  test('Ladder: where the box is, and what isn’t a word', () => {
    expect(bank.book.contains('NOAT')).toBe(false);
    const boxed = (words: string): string => {
      const { play } = at('ladder', words);
      return `${play.game.word} ${play.game.word[play.selected]} > ${play.game.current.target}`;
    };
    expect(boxed('Turn FISH into DASH')).toBe('FISH F > DASH');
    expect(boxed('DISH is a word')).toBe('DISH I > DASH');
    expect(boxed('BOAT to NEAR')).toBe('BOAT B > NEAR');
    expect(boxed('to make BEAT')).toBe('BOAT O > NEAR');
    expect(boxed('NEAT is a word')).toBe('BEAT B > NEAR');
    expect(boxed('One more step')).toBe('NEAT T > NEAR');
    const { play } = at('ladder', 'Undo takes one back');
    expect(play.game.climbed).toBe(2);
    expect(TIME_LIMIT.ladder).toBe(120);
  });

  test('Fuse: whose turn it is, with which letters, and what a bang costs', () => {
    const letters = (words: string) => {
      const { fuse } = at('fuse', words).lesson.room;
      return `${fuse!.currentPlayer} ${fuse!.letters}`;
    };
    expect(letters('with ST in it')).toBe('me ST');
    expect(letters('your rival’s turn, with CH')).toBe('rival CH');
    expect(letters('your turn, with OU')).toBe('me OU');
    expect(letters('Your rival has GHT')).toBe('rival GHT');
    const { lesson } = at('fuse', 'costs a life');
    const { fuse } = lesson.room;
    expect([fuse!.livesOf('me'), fuse!.livesOf('rival'), fuse!.livesEach]).toEqual([3, 2, 3]);
    expect(FuseGame.SHORTEST_TURN).toBeLessThan(FuseGame.OPENING_TURN);
  });

  test('Fuse: the clock waits for whoever is reading', () => {
    const learner = new Learner('fuse');
    learner.wait(120);
    expect(learner.lesson.index).toBe(0);
    const { left, total } = learner.lesson.room.clockNow;
    expect(left / total).toBeCloseTo(1 - Lesson.READING);
    learner.follow();
    expect(learner.lesson.isOver).toBe(true);
  });

  test('Blitz: how long there is, and that a run is worth more', () => {
    const { play } = at('blitz', 'Don’t guess');
    expect(play.game.correct).toBe(2);
    expect(play.game.score).toBe(220);
    expect(TIME_LIMIT.blitz).toBe(60);
  });

  test('Flock: the trap, the four that are left, and how it ends', () => {
    const { play, lesson } = at('flock', 'needed with');
    const fruit = play.game.groups.find(({ name }: { name: string }) => name === 'Fruit')!;
    expect(play.game.found).toEqual([fruit]);
    expect(fruit.words).not.toContain('ORANGE');
    expect(play.words).toContain('ORANGE');
    expect(lesson.misses).toBe(0);
    const { play: end } = at('flock', 'fall into place by themselves');
    expect(end.game.isSolved).toBe(true);
    expect(end.game.found.at(-1)!.name).toBe('Pets');
    expect(last('flock')).toContain('three minutes, and four misses');
    expect([TIME_LIMIT.flock, FlockGame.CHANCES]).toEqual([180, 4]);
  });

  test('Brawl: one point for everyone you beat, and one more for winning', () => {
    expect(BRAWL).toContain('a point for everyone you beat, and one more for winning');
    expect([1, 2, 3, 4].map((place) => pointsFor(place, 4))).toEqual([4, 2, 1, 0]);
  });
});
