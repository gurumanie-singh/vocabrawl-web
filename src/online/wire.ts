/** The last thing somebody in the room said. */
export interface Heard {
  /** Who. It can also be this page itself, from before it was reloaded. */
  from: string;
  /** What, or `null` when they've taken it back, because they've left. */
  says: string | null;
  /** How many seconds ago. */
  age: number;
  /** Their page has closed since. They may be back in a moment, if it was only reloaded. */
  hasClosed: boolean;
}

/**
 * Carries what players say to everyone else in the room. It knows nothing about games, so the real
 * thing and the tests' pretend network can both be plugged into the same room.
 */
export interface Wire {
  /** This player, as everyone else knows them. */
  readonly id: string;
  /** What gets others into the same room. */
  readonly code: string;
  /** For how many seconds this page hasn't heard itself. It keeps going up while nothing gets through. */
  readonly deafFor: number;
  /** What to say. Asked for at the very last moment, so it's never out of date. */
  compose: () => string;
  onHear: (heard: Heard) => void;
  /** Goes into the room. Fails with `NoSuchRoom` if there isn't one. */
  enter(): Promise<void>;
  /** Says something as soon as possible. It takes the place of what was said before. */
  send(): void;
  /** Hangs up. With `goodbye`, what was said is taken back. Otherwise it's left for whoever comes in next. */
  leave(goodbye: boolean): void;
}

export class NoSuchRoom extends Error {}

/** There was a room, but it was opened too long ago. */
export class Expired extends Error {}
