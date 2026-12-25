import { record, update, withRound } from '../store/record.ts';
import type { Choice } from '../text.ts';
import { loadBank } from '../words/load.ts';
import { FirebaseWire, lookInside, openRoom } from './firebase.ts';
import { Identity } from './identity.ts';
import { decode, type Snapshot } from './messages.ts';
import { OnlineRoom, type OnlineOptions } from './room.ts';
import { NoSuchRoom } from './wire.ts';

/** Opens a new room to play this in, and goes in. */
export async function open(choice: Choice): Promise<OnlineRoom> {
  const [identity] = await Promise.all([Identity.get(), loadBank()]);
  return enter(await openRoom(identity), identity, { opening: choice });
}

/** Goes into a friend's room, or back into this player's own. `ending` says why if that isn't possible. */
export async function join(code: string): Promise<OnlineRoom> {
  const [identity] = await Promise.all([Identity.get(), loadBank()]);
  return enter(code, identity);
}

async function enter(code: string, identity: Identity, options: Pick<OnlineOptions, 'opening'> = {}): Promise<OnlineRoom> {
  const { name, mark } = record();
  const room = new OnlineRoom({
    wire: new FirebaseWire(code, identity), name: name || 'Player', mark, bank: await loadBank(), ...options,
    onFinish: (round) => update(withRound(record(), round.game, round.standings, room.me, room.seats)),
  });
  remember(code);
  return room.enter();
}

/** What a friend's link leads to. */
export interface Invitation {
  choice: Choice;
  /** Whoever runs the room. */
  host: string;
  /** The names of everyone who's there. */
  present: string[];
  isPlaying: boolean;
}

/** Looks inside a room without going in. Fails with `NoSuchRoom` if there's nothing there. */
export async function look(code: string): Promise<Invitation> {
  const entries = (await lookInside(code, await Identity.get())) ?? {};
  const isThere = (id: string) => entries[id] !== undefined && !entries[id].off && Date.now() - entries[id].at < 90_000;
  let latest: Snapshot | undefined;
  for (const [id, { says }] of Object.entries(entries)) {
    const message = decode(says, id);
    if (typeof message === 'object' && message.snapshot && message.snapshot.term > (latest?.term ?? 0)) latest = message.snapshot;
  }
  if (!latest) throw new NoSuchRoom();
  const { seats, setup, phase, host } = latest;
  return {
    choice: setup.isMix ? 'brawl' : setup.games[0]!,
    host: seats.find(({ card }) => card.id === host.id)?.card.name ?? 'A friend',
    present: seats.filter(({ card }) => isThere(card.id)).map(({ card }) => card.name),
    isPlaying: phase !== 'gathering',
  };
}

// Which room this tab is in, so a reload goes straight back.
const KEY = 'vocabrawl.room';

function remember(code: string | null): void {
  try {
    if (code) sessionStorage.setItem(KEY, code);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Then a reload asks again.
  }
}

export const forgetRoom = (): void => remember(null);

export function isBackIn(code: string): boolean {
  try {
    return sessionStorage.getItem(KEY) === code;
  } catch {
    return false;
  }
}
