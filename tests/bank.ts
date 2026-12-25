import { readFileSync } from 'node:fs';
import { WordBank } from '../src/words/bank.ts';

/** The real word lists. */
export const bank = new WordBank((name) => readFileSync(new URL(`../src/words/${name}.txt`, import.meta.url)));
