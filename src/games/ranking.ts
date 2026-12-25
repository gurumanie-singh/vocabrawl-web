import { type Progress, progress } from './game.ts';

/** Where one player finished in a round. */
export interface Standing {
  id: string;
  /** 1 is first. Equal results share a place. */
  place: number;
  progress: Progress;
  /** Match points earned for this place. */
  points: number;
}

/** Everyone's result, best first. The highest score wins, and equal scores tie. */
export function standings(players: readonly string[], results: ReadonlyMap<string, Progress>): Standing[] {
  const sorted = players
    .map((id) => ({ id, progress: results.get(id) ?? progress() }))
    .sort((a, b) => b.progress.score - a.progress.score || (a.id < b.id ? -1 : 1));
  return sorted.map((entry) => {
    const place = 1 + sorted.filter((other) => other.progress.score > entry.progress.score).length;
    return { ...entry, place, points: pointsFor(place, players.length) };
  });
}

/** One point for each player beaten, plus one for winning. */
export const pointsFor = (place: number, count: number): number =>
  Math.max(0, count - place) + (place === 1 && count > 1 ? 1 : 0);
