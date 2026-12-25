import answers from './answers.txt?url';
import { LISTS, type ListName, WordBank } from './bank.ts';
import dictionary from './dictionary.txt?url';
import fuse from './fuse.txt?url';
import grids from './grids.txt?url';
import ladders from './ladders.txt?url';
import meanings from './meanings.txt?url';
import scramble from './scramble.txt?url';

const FILES: Record<ListName, string> = { answers, dictionary, fuse, grids, ladders, meanings, scramble };

let bank: Promise<WordBank> | undefined;

/** Fetches the word lists, once. After a failure, the next call tries again. */
export function loadBank(): Promise<WordBank> {
  return (bank ??= fetchAll().catch((problem: unknown) => {
    bank = undefined;
    throw problem;
  }));
}

async function fetchAll(): Promise<WordBank> {
  const lists = new Map(await Promise.all(LISTS.map(async (name) => {
    const answer = await fetch(FILES[name]);
    if (!answer.ok) throw new Error(`The word list "${name}" didn't load (${answer.status})`);
    return [name, new Uint8Array(await answer.arrayBuffer())] as const;
  })));
  return new WordBank((name) => lists.get(name)!);
}
