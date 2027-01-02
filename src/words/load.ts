import answers from './answers.txt?url';
import { LISTS, type ListName, WordBank } from './bank.ts';
import dictionary from './dictionary.txt?url';
import flocks from './flocks.txt?url';
import fuse from './fuse.txt?url';
import grids from './grids.txt?url';
import ladders from './ladders.txt?url';
import meanings from './meanings.txt?url';
import scramble from './scramble.txt?url';

const FILES: Record<ListName, string> = { answers, dictionary, flocks, fuse, grids, ladders, meanings, scramble };

/** The lists this page needs are gone, because the site has changed since it was opened. A reload puts that right. */
export class OutOfDate extends Error {}

/** Loads the page again, unless that was only just done and didn't help. */
export function reload(): boolean {
  const [visit] = performance.getEntriesByType('navigation');
  if (visit instanceof PerformanceNavigationTiming && visit.type === 'reload' && performance.now() < 20_000) return false;
  location.reload();
  return true;
}

/** How long a list may go without a single byte arriving. On a phone, a connection can die without saying so. */
const PATIENCE = 8000;
const ATTEMPTS = 3;

let bank: Promise<WordBank> | undefined;

/** Fetches the word lists, once. After a failure, the next call tries again. */
export function loadBank(): Promise<WordBank> {
  return (bank ??= fetchAll().catch((problem: unknown) => {
    bank = undefined;
    throw problem;
  }));
}

async function fetchAll(): Promise<WordBank> {
  const lists = new Map(await Promise.all(LISTS.map(async (name) => [name, await fetchList(name)] as const)));
  return new WordBank((name) => lists.get(name)!);
}

async function fetchList(name: ListName): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await download(FILES[name]);
    } catch (problem) {
      if (problem instanceof OutOfDate || attempt === ATTEMPTS) throw problem;
    }
  }
}

async function download(address: string): Promise<Uint8Array> {
  const stop = new AbortController();
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(waiting);
    waiting = setTimeout(() => stop.abort(), PATIENCE);
  };
  wait();
  try {
    const answer = await fetch(address, { signal: stop.signal });
    if (answer.status === 404) throw new OutOfDate();
    if (!answer.ok) throw new Error(`${address} didn't load (${answer.status})`);
    const parts: BlobPart[] = [];
    for (const reader = answer.body!.getReader(); ;) {
      const { done, value } = await reader.read();
      if (done) return new Uint8Array(await new Blob(parts).arrayBuffer());
      parts.push(value);
      wait();
    }
  } finally {
    clearTimeout(waiting);
  }
}
