// Everything the games draw their words from. The lists are the ones the iPhone app uses.
//
// Puzzles are prepared and checked ahead of time. A seed only chooses between them.

import { WordBook } from './book.ts';

/** Two words to join by changing one letter at a time. */
export interface LadderPuzzle {
  /** One shortest route, start and end included. */
  route: string[];
  start: string;
  target: string;
  /** Fewest steps using everyday words. */
  par: number;
}

/** Letters that must appear in the typed word, with example words for bots. */
export interface FuseChunk {
  /** 1 is easy, 3 is hard. */
  tier: number;
  letters: string;
  examples: string[];
}

/** A word and what it means, for Blitz. */
export interface Meaning {
  /** 1 is everyday, 3 is a stretch. */
  level: number;
  /** "n", "v" or "a". Wrong answers always share it, so grammar gives nothing away. */
  kind: string;
  word: string;
  definition: string;
  /** Words that mean nearly the same share a group and never appear together. */
  group: string;
}

/** Four words that belong together in Flock, and what they have in common. */
export interface Group {
  name: string;
  words: string[];
}

/** Stands for exactly these lists, so players can tell whether theirs are the same. `tests/same-as-app.test.ts` works it out. */
export const FINGERPRINT = '3f8yajjvfqod5';

export const LISTS = ['dictionary', 'answers', 'scramble', 'ladders', 'grids', 'fuse', 'meanings', 'flocks'] as const;
export type ListName = (typeof LISTS)[number];

function grouped<T>(items: readonly T[], by: (item: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const key = by(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export class WordBank {
  readonly book: WordBook;
  /** Everyday words that can be the hidden word, grouped by length. */
  private readonly hidden: Map<number, string[]>;
  /** Everyday words to unscramble, grouped by length. */
  readonly scramble: Map<number, string[]>;
  readonly ladders: Map<number, LadderPuzzle[]>;
  readonly grids: string[];
  readonly fuse: Map<number, FuseChunk[]>;
  readonly meanings: Meaning[];
  /** Boards for Flock: four groups each, from easy to hard. */
  readonly flocks: Group[][];

  constructor(read: (name: ListName) => Uint8Array) {
    const lines = (name: ListName): string[] =>
      new TextDecoder().decode(read(name)).split('\n').filter((line) => line !== '' && !line.startsWith('#'));

    this.book = new WordBook(read('dictionary'));
    this.hidden = grouped(lines('answers'), (word) => word.length);
    this.scramble = grouped(lines('scramble'), (word) => word.length);
    this.ladders = grouped(lines('ladders').map(ladder), (puzzle) => puzzle.par);
    this.grids = lines('grids');
    this.fuse = grouped(lines('fuse').map(chunk), (part) => part.tier);
    this.meanings = lines('meanings').map(meaning);
    this.flocks = lines('flocks').map((line) => line.split('|').map(group));
  }

  /** The words that can be the hidden one, with this many letters. */
  answers(letters: number): readonly string[] {
    return this.hidden.get(letters) ?? [];
  }
}

function ladder(line: string): LadderPuzzle {
  const route = line.split('>');
  return { route, start: route[0]!, target: route.at(-1)!, par: route.length - 1 };
}

function chunk(line: string): FuseChunk {
  const [tier, letters, ...examples] = line.split(' ');
  return { tier: Number(tier), letters: letters!, examples };
}

function group(text: string): Group {
  const [name, words] = text.split('=');
  return { name: name!, words: words!.split(',') };
}

function meaning(line: string): Meaning {
  const [level, kind, word, definition, group = ''] = line.split('|').map((part) => part.trim());
  return { level: Number(level), kind: kind!, word: word!, definition: definition!, group };
}
