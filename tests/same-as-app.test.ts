// `app.json` was written by the iPhone app's own code. The website has to deal the same puzzles from
// the same numbers, and its bots have to play the same way.

import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { botBeats, decideDuel, decideFuse } from '../src/bots/run.ts';
import { BlitzGame } from '../src/games/blitz.ts';
import { CrackGame } from '../src/games/crack.ts';
import { DuelGame } from '../src/games/duel.ts';
import { FlockGame } from '../src/games/flock.ts';
import { FuseGame } from '../src/games/fuse.ts';
import { type Game, marksFor, type WordLength } from '../src/games/game.ts';
import { GridGame } from '../src/games/grid.ts';
import { LadderGame } from '../src/games/ladder.ts';
import { fingerprint, SeededRandom } from '../src/games/random.ts';
import { ScrambleGame } from '../src/games/scramble.ts';
import type { TurnGame } from '../src/games/turns.ts';
import { brawl } from '../src/match/room.ts';
import { FINGERPRINT, type ListName, LISTS } from '../src/words/bank.ts';
import { bank } from './bank.ts';

const app = JSON.parse(readFileSync(new URL('app.json', import.meta.url), 'utf8'));
const hex = ([high, low]: [number, number]) => ((BigInt(high) << 32n) | BigInt(low)).toString(16);

test('fingerprints', () => {
  for (const [text, expected] of Object.entries(app.fingerprints)) expect(hex(fingerprint(text))).toBe(expected);
});

test('the word lists are the ones that players compare', () => {
  // As in the app's `WordBank` and `WordBook`.
  const bytes = (name: ListName) => readFileSync(new URL(`../src/words/${name}.txt`, import.meta.url));
  const hash = (data: Uint8Array) => data.reduce((sum, byte) => BigInt.asUintN(64, (sum ^ BigInt(byte)) * 0x100000001b3n), 0xcbf29ce484222325n);
  const mixed = LISTS.filter((name) => name !== 'dictionary').reduce((sum, name) => BigInt.asUintN(64, sum * 31n) ^ hash(bytes(name)), 0n);
  const dictionary = bytes('dictionary');
  expect((mixed ^ hash(dictionary.filter((_, index) => index % 61 === 0)) ^ BigInt(dictionary.length)).toString(36)).toBe(FINGERPRINT);
  expect(app.fingerprint).toBe(FINGERPRINT);
});

test('tile colours', () => {
  for (const [pair, expected] of Object.entries(app.marks)) {
    const [guess, answer] = pair.split(' ') as [string, string];
    expect(marksFor(guess, answer).join('')).toBe(expected);
  }
});

test('the dictionary', () => {
  expect(bank.book.count).toBe(app.count);
  for (const [word, expected] of Object.entries(app.words)) expect(bank.book.contains(word), word).toBe(expected);
});

describe.each(app.seeds as any[])('dealt from $seed', (expected) => {
  const seed: number = expected.seed;

  test('random numbers', () => {
    const random = new SeededRandom(seed, 'test');
    expect([2, 3, 10, 243, 1956, 119_269, 1_000_000, 2_000_000_000].map((bound) => random.int(bound))).toEqual(expected.ints);
    expect(expected.units.map(() => random.unit())).toEqual(expected.units);
    expect(random.humanDelay(10)).toBeCloseTo(expected.delay, 9);
    expect(new SeededRandom(seed, 'turn.order').shuffled(['a', 'b', 'c', 'd']).join('')).toBe(expected.order);
  });

  test('puzzles', () => {
    expect(brawl(seed)).toEqual(expected.mix);
    expect(CrackGame.deal(seed, bank).answer).toBe(expected.crack);
    expect(ScrambleGame.deal(seed, bank).puzzles.map((puzzle) => `${puzzle.answer} ${puzzle.letters.join('')}`)).toEqual(expected.scramble);
    expect(LadderGame.deal(seed, bank).puzzles.map((puzzle) => puzzle.route.join('>'))).toEqual(expected.ladder);
    expect(BlitzGame.deal(seed, bank).questions.map((q) => `${q.definition}|${q.options.join(',')}|${q.correct}`)).toEqual(expected.blitz);
    for (const letters of [4, 6] as const) {
      const words = [CrackGame.deal(seed, bank, letters).answer, ...DuelGame.deal(seed, ['a', 'b'], bank, letters).rounds.map((round) => round.answer)];
      expect(words).toEqual(expected.letters[letters]);
    }
    const flock = FlockGame.deal(seed, bank);
    expect([flock.groups.map((group) => group.name).join('|'), flock.words.join(' ')]).toEqual(expected.flock);
    const grid = GridGame.deal(seed, bank);
    expect(grid.letters.join('')).toBe(expected.grid);
    expect(grid.everydayWords.slice(0, 4)).toEqual(expected.gridWords);
    for (const players of [['a', 'b'], ['a', 'b', 'c', 'd']]) {
      expect(DuelGame.deal(seed, players, bank).rounds.map((round) => round.answer)).toEqual(expected.duel[players.length]);
      const fuse = FuseGame.deal(seed, players, bank);
      expect(fuse['chunks'].map((chunk) => chunk.letters)).toEqual(expected.fuse[players.length]);
    }
  });

  test('races played by bots', () => {
    for (const [key, beats] of Object.entries<any[]>(expected.races)) {
      const [game, name, letters] = key.split('.') as [Game, string, string?];
      const skill = { Amp: 0.12, Percy: 0.5, Pilcrow: 0.9 }[name]!;
      const mine = botBeats(game, seed, name, skill, bank, Number(letters ?? 5) as WordLength);
      expect(mine.map(({ progress: p }) => ({ s: p.score, n: p.steps, m: p.marks, ok: p.isFinished })), key)
        .toEqual(beats.map(({ s, n, m, ok }) => ({ s, n, m, ok })));
      mine.forEach((beat, index) => expect(beat.time).toBeCloseTo(beats[index].t, 5));
    }
  });

  test('turns played by bots', () => {
    const table = [['a', 'Amp', 0.12], ['b', 'Percy', 0.5], ['c', 'Pilcrow', 0.9]] as const;
    const players = table.map(([id]) => id);
    const play = (game: TurnGame, moves: any[], decide: (name: string, skill: number, index: number) => { delay: number; word: string | null }) => {
      moves.forEach((move, index) => {
        const [id, name, skill] = table.find(([id]) => id === game.currentPlayer)!;
        const { delay, word } = decide(name, skill, index);
        const time = game.turnStartsAt + delay;
        expect({ p: id, w: word ?? undefined }).toEqual({ p: move.p, w: move.w });
        expect(time).toBeCloseTo(move.t, 5);
        game.apply({ kind: word === null ? 'timeout' : 'word', player: id, word: word ?? '', time });
      });
      expect(game.isOver).toBe(true);
      return Object.fromEntries(players.map((id) => [id, game.progress(id).score]));
    };
    const duel = DuelGame.deal(seed, players, bank);
    expect(play(duel, expected.duelMoves, (name, skill, index) => decideDuel(duel, seed, name, index, skill, bank))).toEqual(expected.duelScores);
    const fuse = FuseGame.deal(seed, players, bank);
    expect(play(fuse, expected.fuseMoves, (name, skill, index) => decideFuse(fuse, seed, name, index, skill))).toEqual(expected.fuseScores);
  });
});
