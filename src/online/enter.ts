import type { WordLength } from '../games/game.ts';
import { record, update, withRound } from '../store/record.ts';
import type { Choice } from '../text.ts';
import { loadBank } from '../words/load.ts';
import { isExpired, type Ticket } from './code.ts';
import { FirebaseWire, lookInside, openRoom } from './firebase.ts';
import { Identity } from './identity.ts';
import { decode, type Snapshot } from './messages.ts';
import { OnlineRoom, type OnlineOptions } from './room.ts';
import { Expired, NoSuchRoom } from './wire.ts';

/** Opens a new room to play this in, and goes in. */
export async function open(choice: Choice, letters: WordLength): Promise<OnlineRoom> {
  const [identity] = await Promise.all([Identity.get(), loadBank()]);
  return enter(await openRoom(identity), identity, { opening: choice, letters });
}

/** Goes into a friend's room, or back into this player's own. `ending` says why if that isn't possible. */
export async function join(ticket: Ticket): Promise<OnlineRoom> {
  const [identity] = await Promise.all([Identity.get(), loadBank()]);
  return enter(ticket, identity);
}

async function enter({ code, openedAt }: Ticket, identity: Identity, options: Pick<OnlineOptions, 'opening' | 'letters'> = {}): Promise<OnlineRoom> {
  const { name, mark } = record();
  const room = new OnlineRoom({
    wire: new FirebaseWire(code, identity), openedAt, name: name || 'Player', mark, bank: await loadBank(), ...options,
    onFinish: (round) => update(withRound(record(), round.game, round.standings, room.me, room.seats)),
  });
  remember(code);
  return room.enter();
}

/** What a friend's link leads to. */
export interface Invitation {
  choice: Choice;
  letters: WordLength;
  /** Whoever runs the room. */
  host: string;
  /** The names of everyone who's there. */
  present: string[];
  isPlaying: boolean;
}

/** Looks inside a room without going in. Fails with `NoSuchRoom` if there's nothing there, and with `Expired` if it's too old. */
export async function look({ code, openedAt }: Ticket): Promise<Invitation> {
  if (openedAt !== null && isExpired(openedAt)) throw new Expired();
  const entries = (await lookInside(code, await Identity.get())) ?? {};
  const isThere = (id: string) => entries[id] !== undefined && !entries[id].off && Date.now() - entries[id].at < 90_000;
  let latest: Snapshot | undefined;
  for (const [id, { says }] of Object.entries(entries)) {
    const message = decode(says, id);
    if (typeof message === 'object' && message.snapshot && message.snapshot.term > (latest?.term ?? 0)) latest = message.snapshot;
  }
  if (!latest) throw new NoSuchRoom();
  if (latest.openedAt !== undefined && isExpired(latest.openedAt)) throw new Expired();
  const { seats, setup, phase, host } = latest;
  return {
    choice: setup.isMix ? 'brawl' : setup.games[0]!,
    letters: setup.letters,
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
