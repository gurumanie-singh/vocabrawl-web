// What happens when someone types, taps and drags.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Game } from '../src/games/game.ts';
import { GridGame } from '../src/games/grid.ts';
import { LadderGame } from '../src/games/ladder.ts';
import { withBots } from '../src/match/players.ts';
import { Room } from '../src/match/room.ts';
import { BlitzPlay } from '../src/play/blitz.ts';
import { CrackPlay } from '../src/play/crack.ts';
import { GridPlay } from '../src/play/grid.ts';
import { LadderPlay } from '../src/play/ladder.ts';
import { ScramblePlay } from '../src/play/scramble.ts';
import { TurnPlay } from '../src/play/turn.ts';
import { bank } from './bank.ts';

let now = 0;
beforeEach(() => {
  now = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

/** Lets time pass for the room and for the board's own small pauses. */
function pass(room: Room, seconds: number): void {
  for (let step = 0; step < Math.round(seconds * 10); step++) {
    now += 0.1;
    vi.advanceTimersByTime(100);
    room.tick();
  }
}

function start(game: Game, bots = 1): Room {
  const room = new Room({ style: 'solo', seats: withBots(0, bots, 0.1, () => 0.4), games: [game], bank, clock: () => now, makeSeed: () => 77 }).start();
  pass(room, Room.COUNTDOWN + 0.1);
  return room;
}

const type = (play: { type(letter: string): void }, word: string) => [...word].forEach((letter) => play.type(letter));

test('nothing can be played before the countdown is over', () => {
  const room = new Room({ style: 'solo', seats: withBots(0, 1, 0.1), games: ['crack'], bank, clock: () => now, makeSeed: () => 77 }).start();
  const play = new CrackPlay(room, room.round);
  type(play, 'STARE');
  expect(play.typed).toBe('');
});

test('Crack: refusals, then the answer', () => {
  const room = start('crack');
  const play = new CrackPlay(room, room.round);
  type(play, 'STA');
  play.enter();
  expect(play.notice).toMatchObject({ text: 'Five letters needed', tone: 'bad' });
  type(play, 'REXYZ');
  expect(play.typed).toBe('STARE');
  play.enter();
  expect(play.game.guesses).toHaveLength(1);
  // The keyboard waits until the tiles have turned over.
  expect(play.letterMarks.size).toBe(0);
  pass(room, 1);
  expect(play.letterMarks.size).toBe(5);
  type(play, 'STARE');
  play.enter();
  expect(play.notice!.text).toBe('Already tried');
  [...'STARE'].forEach(() => play.delete());
  type(play, 'QQQQQ');
  play.enter();
  expect(play.notice!.text).toBe('Not in the word list');
  expect(play.refusals).toBe(3);
  [...'QQQQQ'].forEach(() => play.delete());
  type(play, play.game.answer);
  play.enter();
  expect(play.isFinished).toBe(true);
  expect(room.progressOf('you')).toMatchObject({ isSolved: true, isFinished: true, steps: 2 });
  pass(room, 2);
  expect(room.phase).toBe('scores');
});

test('Scramble: letters go into place, and wrong words go back', () => {
  const room = start('scramble');
  const play = new ScramblePlay(room, room.round);
  const { answer, letters } = play.game.current!;
  play.tap(0);
  play.tap(1);
  play.tap(0);
  expect(play.placed).toEqual([1]);
  play.clear();
  expect(play.placed).toEqual([]);
  // The letters as dealt never spell a word.
  letters.forEach((_, index) => play.tap(index));
  expect(play.refusals).toBe(1);
  expect(play.canPlay).toBe(false);
  pass(room, 0.5);
  expect(play.placed).toEqual([]);
  type(play, answer);
  expect(play.game.index).toBe(1);
  expect(room.progressOf('you').score).toBeGreaterThan(0);
  // The word is whole while it leaves.
  expect(play.last.placed.map((tile) => letters[tile]).join('')).toBe(answer);
  expect(play.placed).toEqual([]);
  const before = [...play.rack];
  play.mix();
  expect([...play.rack].sort()).toEqual([...before].sort());
  play.tap(1);
  play.skip();
  expect(play.game.index).toBe(2);
  expect(play.last.placed).toEqual([1]);
  expect(play.notice!.text).toMatch(/^It was [A-Z]+$/);
});

test('Grid: a quick swipe reaches every square on the way', () => {
  const room = start('grid');
  const play = new GridPlay(room, room.round);
  const side = 400;
  const at = (square: number) => ({ x: (square % 4) * 100 + 50, y: Math.floor(square / 4) * 100 + 50 });
  const word = play.game.everydayWords[0]!;
  const path = play.game.trace(word)!;
  // Only the corners are reported, as happens in a fast swipe.
  play.press(at(path[0]!), side);
  for (const square of path.slice(1)) play.drag(at(square), side);
  expect(play.word).toBe(word);
  play.lift();
  expect(play.game.found).toEqual([word]);
  expect(play.path).toEqual([]);

  // Straight along a row in one go.
  play.press(at(0), side);
  play.drag(at(3), side);
  expect(play.path).toEqual([0, 1, 2, 3]);
  // Sliding back takes letters off again.
  play.drag(at(1), side);
  expect(play.path).toEqual([0, 1]);
  play.cancel();
  expect(play.path).toEqual([]);

  // Typed instead.
  type(play, word);
  expect(play.word).toBe(word);
  play.submit();
  expect(play.notice!.text).toBe(`${word} already found`);
});

test('Grid: corners belong to nobody', () => {
  expect(GridPlay.squareAt({ x: 100, y: 100 }, 400)).toBeNull();
  expect(GridPlay.squareAt({ x: 50, y: 50 }, 400)).toBe(0);
  expect(GridPlay.squareAt({ x: 399, y: 350 }, 400)).toBeNull();
  expect(GridPlay.squareAt({ x: 395, y: 350 }, 400)).toBe(GridGame.SIDE ** 2 - 1);
  expect(GridPlay.squareAt({ x: -5, y: 50 }, 400)).toBeNull();
  expect(GridPlay.squareAt({ x: 50, y: 401 }, 400)).toBeNull();
});

test('Ladder: up, back down, and on to the next', () => {
  const room = start('ladder');
  const play = new LadderPlay(room, room.round);
  const { route, par } = play.game.current!;
  for (const [index, word] of route.slice(1).entries()) {
    const at = [...word].findIndex((letter, i) => letter !== route[index]![i]);
    play.select(at);
    play.type('QXZ'.includes(word[at]!) ? 'J' : 'Q');
    play.select(at);
    play.type(word[at]!);
    if (index === 0 && par > 1) {
      expect(play.game.word).toBe(word);
      play.undo();
      expect(play.game.word).toBe(route[0]);
      play.select(at);
      play.type(word[at]!);
    }
  }
  expect(play.game.index).toBe(1);
  expect(room.progressOf('you')).toMatchObject({ steps: 1 });
  // It shows how it ended while it leaves.
  expect(play.lastChain).toEqual(route);
  expect(play.game.chain).toHaveLength(1);
  play.select(9);
  expect(play.selected).toBeLessThan(LadderGame.LETTERS);
  play.skip();
  expect(play.game.index).toBe(2);
  expect(play.lastChain).toHaveLength(1);
  expect(play.notice!.text).toContain('›');
});

test('Blitz: one answer at a time', () => {
  const room = start('blitz');
  const play = new BlitzPlay(room, room.round);
  const first = play.question!;
  play.choose((first.correct + 1) % 4);
  play.choose(first.correct);
  expect(play.game.progress(0).score).toBe(0);
  expect(play.question).toBe(first);
  pass(room, 2);
  expect(play.question).not.toBe(first);
  play.choose(play.question!.correct);
  expect(room.progressOf('you')).toMatchObject({ steps: 1 });
});

test('Fuse: only on your turn, only with the letters', () => {
  const room = start('fuse');
  const play = new TurnPlay(room, room.round);
  for (let step = 0; step < 600 && !(room.isMyTurn && room.elapsed >= room.fuse!.turnStartsAt); step++) pass(room, 0.1);
  play.tick();
  const { letters } = room.fuse!;
  type(play, 'ZZ');
  play.enter();
  expect(play.notice!.tone).toBe('bad');
  expect(play.typed).toBe('ZZ');
  play.delete();
  play.delete();
  const word = [...bank.fuse.values()].flat().find((chunk) => chunk.letters === letters)!.examples[0]!;
  type(play, word);
  play.enter();
  expect(play.typed).toBe('');
  expect(room.fuse!.history.at(-1)).toMatchObject({ player: 'you', word });
});

test('nothing counts after the end', () => {
  const room = start('scramble');
  const play = new ScramblePlay(room, room.round);
  for (let step = 0; step < 900 && room.phase === 'playing'; step++) {
    pass(room, 0.1);
    play.tick();
  }
  expect(room.phase).toBe('scores');
  expect(play.isFinished).toBe(true);
  type(play, play.game.current!.answer);
  expect(play.placed).toEqual([]);
});
