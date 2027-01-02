// What the puzzles are made of.

import { describe, expect, test } from 'vitest';
import { FlockGame } from '../src/games/flock.ts';
import { WORD_LENGTHS } from '../src/games/game.ts';
import { bank } from './bank.ts';

test.each(WORD_LENGTHS)('hidden words of %i letters', (letters) => {
  const words = bank.answers(letters);
  expect(words.length).toBeGreaterThan(1200);
  expect(new Set(words).size).toBe(words.length);
  for (const word of words) {
    expect(word).toMatch(new RegExp(`^[A-Z]{${letters}}$`));
    expect(bank.book.contains(word), word).toBe(true);
  }
});

describe('the boards for Flock', () => {
  test('have four groups of four different words, short enough for a phone', () => {
    expect(bank.flocks.length).toBeGreaterThanOrEqual(600);
    for (const groups of bank.flocks) {
      const words = groups.flatMap((group) => group.words), line = words.join(' ');
      expect(groups, line).toHaveLength(FlockGame.SIZE);
      expect(new Set(groups.map(({ name }) => name)).size, line).toBe(FlockGame.SIZE);
      expect(new Set(words).size, line).toBe(FlockGame.SIZE * FlockGame.SIZE);
      for (const group of groups) {
        expect(group.words, line).toHaveLength(FlockGame.SIZE);
        expect(group.name).toMatch(/^[A-Z_][A-Za-z_’',? -]{1,38}$/);
      }
      for (const word of words) expect(word).toMatch(/^[A-Z]{2,9}$/);
    }
    expect(new Set(bank.flocks.map((groups) => groups.flatMap(({ words }) => words).sort().join())).size).toBe(bank.flocks.length);
  });

  test('nothing on them gives a group away', () => {
    for (const groups of bank.flocks) {
      const names = groups.map(({ name }) => name.toUpperCase().split(/[^A-Z]+/));
      for (const word of groups.flatMap(({ words }) => words)) expect(names.some((name) => name.includes(word)), `${word}: ${names.join(' / ')}`).toBe(false);
    }
  });
});
