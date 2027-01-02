// The words of the game, in one place. They match the iPhone app's.

import type { BotLevel } from './bots/skill.ts';
import { type Game, GAMES, isTurnBased, MAX_PLAYERS, type Progress, USUAL_LENGTH, type WordLength } from './games/game.ts';
import type { Ending } from './online/room.ts';

/** What the player picked on the home page: one game, or three at random. */
export type Choice = Game | 'brawl';
export const CHOICES: readonly Choice[] = ['brawl', ...GAMES];

export const TITLE: Record<Choice, string> = {
  brawl: 'Brawl', crack: 'Crack', duel: 'Duel', scramble: 'Scramble', grid: 'Grid', ladder: 'Ladder', fuse: 'Fuse', blitz: 'Blitz', flock: 'Flock',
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
  flock: 'Sort sixteen words into four groups',
};

const SCORING: Record<Game, string> = {
  crack: 'Fewer guesses and a faster time both score.',
  duel: 'New letters score, and solving it scores 10.',
  scramble: 'Longer words are worth more. Streaks add a bonus.',
  grid: 'Longer words are worth far more.',
  ladder: 'Climb it in as few steps as possible for a bonus.',
  fuse: 'Run out of time and you lose a life. Last one standing wins.',
  blitz: 'Keep a streak going for bigger points.',
  flock: 'The sooner you find a group, the more it scores. Four misses and you’re out.',
};

const COUNT: Record<WordLength, string> = { 4: 'four', 5: 'five', 6: 'six' };
export const lettersNeeded = (letters: WordLength): string => `${capitalized(COUNT[letters])} letters needed`;

/** The rule, and how long the hidden word is if that's unusual. */
export function rule(choice: Choice, letters: WordLength): string {
  if (letters !== USUAL_LENGTH && choice === 'crack') return `Find the ${COUNT[letters]}-letter word in six guesses`;
  if (letters !== USUAL_LENGTH && choice === 'duel') return `One ${COUNT[letters]}-letter word, turn by turn`;
  return RULE[choice];
}

/** The rule and how points are won, shown before playing. */
export const detail = (choice: Choice, letters: WordLength = USUAL_LENGTH): string => (choice === 'brawl'
  ? 'Three games picked at random. Win rounds to earn points, and the most points takes it.'
  : `${rule(choice, letters)}. ${SCORING[choice]}`);

/** Fewest bots that make a game of it. Races can also be played alone. */
export const fewestBots = (choice: Choice): number => (choice === 'brawl' || isTurnBased(choice) ? 1 : 0);

export const LEVEL: Record<BotLevel, { title: string; detail: string }> = {
  adaptive: { title: 'Matched', detail: 'They keep up with you, game by game.' },
  easy: { title: 'Easy', detail: 'They take their time.' },
  normal: { title: 'Normal', detail: 'Like playing a friend.' },
  hard: { title: 'Hard', detail: 'Quick and sharp, but not perfect.' },
};

/** Why someone isn't in an online room, and what to do about it. */
export const ENDING: Record<Exclude<Ending, 'everyoneLeft'>, { title: string; text: string }> = {
  roomFull: { title: 'That room is full', text: `Rooms hold ${MAX_PLAYERS} players.` },
  differentVersion: { title: 'Different versions', text: 'One of you has an older copy of the game. Reload the page to get the newest.' },
  noSuchRoom: { title: 'No room there', text: 'Check the code, or ask for a new link.' },
  expired: { title: 'This link has expired', text: 'Links and codes work for 24 hours. Ask your friend for a new one, or pick a game and send them yours.' },
  connectionLost: { title: 'No connection', text: 'Check your Wi-Fi or signal and try again.' },
  openElsewhere: { title: 'Open in another tab', text: 'You’re in this room there. You can carry on here instead.' },
};

/** What the last one in a room is told, and which of the others were there. */
export const deserted = (names: readonly string[], wasPlaying: boolean): { title: string; text: string } => ({
  title: `${names.length === 1 ? names[0] : 'Everyone'} ${LEFT}`,
  text: !wasPlaying ? 'You’re the only one left in the room.'
    : names.length > 1 ? `${listed(names)} have gone, so the match is over.` : 'You’re the only one left, so the match is over.',
});

/** What somebody who has finished is waiting for. */
export const waitingFor = (names: readonly string[]): string => `Waiting for ${names.length > 2 ? 'the others' : listed(names)}`;

/** Somebody would like a rematch. */
export const asking = (names: readonly string[]): string => `${listed(names)} ${names.length === 1 ? 'wants' : 'want'} to play again`;

/** What anyone who isn't there any more has done. */
export const LEFT = 'left';

/** Ann, Ben and Cy. */
export const listed = (names: readonly string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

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
    case 'flock': return isSolved ? `All four in ${clock(time)}` : count('group');
  }
}

/** The number beside a result. Fuse is won by surviving, not by points. */
export const result = (game: Game, { score, isSolved }: Progress): string => (game === 'fuse' ? (isSolved ? 'Alive' : 'Out') : number(score));

/** DIVE becomes Dive. */
export const capitalized = (word: string): string => word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase();
