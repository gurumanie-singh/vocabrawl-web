// The words of the game, in one place. They match the iPhone app's.

import type { BotLevel } from './bots/skill.ts';
import { type Game, GAMES, isTurnBased, type Progress } from './games/game.ts';

/** What the player picked on the home page: one game, or three at random. */
export type Choice = Game | 'brawl';
export const CHOICES: readonly Choice[] = ['brawl', ...GAMES];

export const TITLE: Record<Choice, string> = {
  brawl: 'Brawl', crack: 'Crack', duel: 'Duel', scramble: 'Scramble', grid: 'Grid', ladder: 'Ladder', fuse: 'Fuse', blitz: 'Blitz',
};

/** The whole game in a breath. */
export const RULE: Record<Choice, string> = {
  brawl: 'Three games, one winner',
  crack: 'Find the hidden word in six guesses',
  duel: 'One hidden word, turn by turn',
  scramble: 'Unjumble as many words as you can',
  grid: 'Slide through touching letters to make words',
  ladder: 'Get to the last word, one letter at a time',
  fuse: 'Use the letters in a word before the fuse burns out',
  blitz: 'Pick the word that fits the meaning',
};

const SCORING: Record<Game, string> = {
  crack: 'Fewer guesses and a faster time both score.',
  duel: 'New letters score, and solving it scores 10.',
  scramble: 'Longer words are worth more. Streaks add a bonus.',
  grid: 'Longer words are worth far more.',
  ladder: 'Climb it in as few steps as possible for a bonus.',
  fuse: 'Run out of time and you lose a life. Last one standing wins.',
  blitz: 'Keep a streak going for bigger points.',
};

/** The rule and how points are won, shown before playing. */
export const detail = (choice: Choice): string => (choice === 'brawl'
  ? 'Three games picked at random. Win rounds to earn points, and the most points takes it.'
  : `${RULE[choice]}. ${SCORING[choice]}`);

/** Fewest bots that make a game of it. Races can also be played alone. */
export const fewestBots = (choice: Choice): number => (choice === 'brawl' || isTurnBased(choice) ? 1 : 0);

export const LEVEL: Record<BotLevel, { title: string; detail: string }> = {
  adaptive: { title: 'Matched', detail: 'They get better as you do.' },
  easy: { title: 'Easy', detail: 'Slow, and they miss things.' },
  normal: { title: 'Normal', detail: 'Steady players.' },
  hard: { title: 'Hard', detail: 'Fast and sharp.' },
};

export const number = (value: number): string => value.toLocaleString('en-US');

/** Minutes and seconds, such as 1:07. */
export const clock = (seconds: number): string => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/** One line describing a result. */
export function summary(game: Game, { steps, isSolved, time }: Progress): string {
  const count = (one: string, many = `${one}s`) => `${steps} ${steps === 1 ? one : many}`;
  switch (game) {
    case 'crack': return isSolved ? `${count('guess', 'guesses')} in ${clock(time)}` : 'Didn’t find it';
    case 'duel': return steps === 0 ? 'No words solved' : `Solved ${count('word')}`;
    case 'scramble':
    case 'grid': return count('word');
    case 'ladder': return count('ladder');
    case 'fuse': return `Played ${count('word')}`;
    case 'blitz': return `${steps} right`;
  }
}

/** The number beside a result. Fuse is won by surviving, not by points. */
export const result = (game: Game, { score, isSolved }: Progress): string => (game === 'fuse' ? (isSolved ? 'Alive' : 'Out') : number(score));

/** DIVE becomes Dive. */
export const capitalized = (word: string): string => word.slice(0, 1) + word.slice(1).toLowerCase();
