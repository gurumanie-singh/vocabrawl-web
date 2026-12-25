import { type Progress, progress } from './game.ts';

/** Where one player finished in a round. */
export interface Standing {
  id: string;
  /** 1 is first. Equal results share a place. */
  place: number;
  progress: Progress;
  /** Match points earned for this place. */
  points: number;
  /** They dropped out before the end. */
  left: boolean;
}

/** Everyone's result, best first. The highest score wins, and equal scores tie. Anyone who left comes last. */
export function standings(players: readonly string[], results: ReadonlyMap<string, Progress>, left: ReadonlySet<string> = new Set()): Standing[] {
  const sorted = players
    .map((id) => {
      const mine = results.get(id) ?? progress();
      return { id, progress: mine, left: left.has(id), rank: left.has(id) ? -1 : mine.score };
    })
    .sort((a, b) => b.rank - a.rank || (a.id < b.id ? -1 : 1));
  return sorted.map(({ rank, ...entry }) => {
    const place = 1 + sorted.filter((other) => other.rank > rank).length;
    return { ...entry, place, points: entry.left ? 0 : pointsFor(place, players.length) };
  });
}

/** One point for each player beaten, plus one for winning. */
export const pointsFor = (place: number, count: number): number =>
  Math.max(0, count - place) + (place === 1 && count > 1 ? 1 : 0);
