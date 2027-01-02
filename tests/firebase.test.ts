// The real connection, in front of a stand-in for the browser and the database.

import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { uptime } from '../src/match/uptime.ts';
import { FirebaseWire, openRoom } from '../src/online/firebase.ts';
import { Identity } from '../src/online/identity.ts';
import { DATABASE, RENEW, SIGN_UP } from '../src/online/servers.ts';
import { type Heard, NoSuchRoom } from '../src/online/wire.ts';

interface Entry {
  says: string;
  at: number;
  off?: true;
}

const CODE = 'BCDFGH';

class Stream {
  static readonly CLOSED = 2;
  readyState = 1;
  private readonly handlers = new Map<string, (event: { data: string }) => void>();

  constructor(readonly address: string) {
    if (database.isDown) this.readyState = Stream.CLOSED;
    else database.streams.add(this);
    void Promise.resolve().then(() => this.say('put', { path: '/', data: Object.keys(database.room).length > 0 ? structuredClone(database.room) : null }));
  }

  addEventListener(kind: string, handler: (event: { data: string }) => void): void {
    this.handlers.set(kind, handler);
  }

  say(kind: string, data: unknown): void {
    if (database.streams.has(this)) this.handlers.get(kind)?.({ data: JSON.stringify(data) });
  }

  close(): void {
    this.readyState = Stream.CLOSED;
    database.streams.delete(this);
  }
}

class Database {
  isDown = false;
  /** Nothing that's sent arrives, but reading works. */
  isDeaf = false;
  /** Nothing is answered, and nothing fails either. */
  isStuck = false;
  hasRoom = true;
  room: Record<string, Entry> = {};
  readonly streams = new Set<Stream>();
  readonly renewed: string[] = [];
  /** When each token runs out. */
  private readonly tokens = new Map<string, number>();
  private people = 0;

  /** Everyone loses their connection. */
  cut(): void {
    this.isDown = true;
    for (const stream of this.streams) stream.readyState = Stream.CLOSED;
    this.streams.clear();
  }

  write(id: string, entry: Entry | null): void {
    if (entry) this.room[id] = entry;
    else delete this.room[id];
    for (const stream of this.streams) stream.say('put', { path: `/${id}`, data: entry });
  }

  private mint(): { token: string; seconds: string } {
    const token = `token${this.tokens.size + 1}`;
    this.tokens.set(token, Date.now() + 3_600_000);
    return { token, seconds: '3600' };
  }

  readonly fetch = async (address: string, { method = 'GET', body, signal }: RequestInit = {}): Promise<Response> => {
    if (this.isStuck) await new Promise((_, fail) => signal?.addEventListener('abort', () => fail(new DOMException('', 'AbortError'))));
    if (this.isDown || (this.isDeaf && method !== 'GET')) throw new TypeError('Failed to fetch');
    const answer = (status: number, data: unknown) => new Response(status === 204 ? null : JSON.stringify(data), { status });
    if (address === SIGN_UP) {
      const { token, seconds } = this.mint();
      const id = `person${++this.people}`;
      return answer(200, { localId: id, idToken: token, refreshToken: `keeps ${id}`, expiresIn: seconds });
    }
    if (address === RENEW) {
      this.renewed.push(new URLSearchParams(String(body)).get('refresh_token')!);
      const { token, seconds } = this.mint();
      return answer(200, { id_token: token, refresh_token: this.renewed.at(-1), expires_in: seconds });
    }
    const url = new URL(address);
    expect(url.origin).toBe(DATABASE);
    if ((this.tokens.get(url.searchParams.get('auth')!) ?? 0) < Date.now()) return answer(401, { error: 'Auth token is expired' });
    const [kind, code, id] = url.pathname.slice(1).replace('.json', '').split('/');
    const override = url.searchParams.get('x-http-method-override');
    if (method === 'GET') return answer(200, kind === 'rooms' && Object.keys(this.room).length > 0 ? this.room : null);
    if (kind === 'opened') return answer(200, Date.now());
    if (kind !== 'rooms' || !this.hasRoom) return answer(401, { error: 'Permission denied' });
    expect(code).toBe(CODE);
    const entry = override === 'DELETE' ? null : { ...JSON.parse(String(body)), at: Date.now() };
    this.write(id!, entry);
    return url.searchParams.get('print') === 'silent' ? answer(204, null) : answer(200, entry);
  };
}

let database: Database;
let page: EventTarget;
let beacons: { address: string; entry: any }[];

beforeEach(() => {
  vi.useFakeTimers();
  database = new Database();
  page = new EventTarget();
  beacons = [];
  const kept = new Map<string, string>();
  vi.stubGlobal('fetch', database.fetch);
  vi.stubGlobal('EventSource', Stream);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
  vi.stubGlobal('removeEventListener', page.removeEventListener.bind(page));
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  vi.stubGlobal('navigator', { sendBeacon: (address: string, body: string) => beacons.push({ address, entry: JSON.parse(body) }) });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A page in the room that says something new every time it speaks, every two and a half seconds. */
async function someone(): Promise<{ wire: FirebaseWire; heard: Heard[]; stop: () => void }> {
  const wire = new FirebaseWire(CODE, await Identity.get());
  const heard: Heard[] = [];
  let count = 0;
  wire.compose = () => `${wire.id} says ${++count}`;
  wire.onHear = (each) => void heard.push(each);
  await wire.enter();
  const beat = setInterval(() => wire.send(), 2500);
  return { wire, heard, stop: () => clearInterval(beat) };
}

const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

test('everyone hears everyone else, and not themselves', async () => {
  const { wire, heard } = await someone();
  await pass(10);
  expect(heard).toEqual([]);
  expect(wire.deafFor).toBeLessThan(3);
  database.write('friend', { says: 'hello', at: Date.now() - 400 });
  expect(heard).toEqual([{ from: 'friend', says: 'hello', age: expect.closeTo(0.4), hasClosed: false }]);
  database.write('friend', null);
  expect(heard.at(-1)).toEqual({ from: 'friend', says: null, age: 0, hasClosed: false });
  wire.leave(true);
  await pass(1);
  expect(database.room).toEqual({});
  expect(database.streams.size).toBe(0);
});

test.each([3, 7, 12, 30])('after %i seconds without a connection, it still knows its own words', async (seconds) => {
  const { wire, heard } = await someone();
  database.write('friend', { says: 'hello', at: Date.now() });
  await pass(6);
  database.cut();
  await pass(seconds);
  expect(wire.deafFor).toBeGreaterThan(seconds);
  // It can be a while before it's heard again, and until then its last words are from before.
  database.isDeaf = true;
  database.isDown = false;
  await pass(6);
  database.isDeaf = false;
  await pass(4);
  expect(heard.filter(({ from }) => from === wire.id)).toEqual([]);
  expect(wire.deafFor).toBeLessThan(3);
  expect(database.streams.size).toBe(1);
  // It says what's new now, and nothing from while it was cut off.
  expect(database.room[wire.id]!.at).toBeGreaterThan(Date.now() - 3000);
  wire.leave(true);
});

test('after a locked screen, what was on its way then doesn’t hold anything up', async () => {
  const { wire, heard } = await someone();
  await pass(3);
  database.isStuck = true;
  await pass(3);
  // The phone sleeps. Its steady clock stands still, and nobody tells the page.
  const before = uptime();
  vi.setSystemTime(Date.now() + 20_000);
  expect(uptime() - before).toBeCloseTo(20, 1);
  expect(wire.deafFor).toBeGreaterThan(20);
  database.isStuck = false;
  await pass(1.2);
  expect(wire.deafFor).toBeLessThan(1);
  expect(database.streams.size).toBe(1);
  expect(heard).toEqual([]);
  wire.leave(true);
});

test('hears about it when somebody left while it was cut off', async () => {
  const { wire, heard } = await someone();
  database.write('friend', { says: 'hello', at: Date.now() });
  database.cut();
  await pass(5);
  delete database.room['friend'];
  database.isDown = false;
  await pass(6);
  expect(heard.at(-1)).toEqual({ from: 'friend', says: null, age: 0, hasClosed: false });
  wire.leave(true);
});

test('notices the same player in another tab', async () => {
  const { wire, heard } = await someone();
  database.write(wire.id, { says: 'something else', at: Date.now() });
  expect(heard).toEqual([{ from: wire.id, says: 'something else', age: expect.closeTo(0), hasClosed: false }]);
  wire.leave(false);
});

test('passes are renewed before they run out, and when they’re refused', async () => {
  const { wire, heard } = await someone();
  await pass(3 * 3600);
  expect(database.renewed.length).toBeGreaterThanOrEqual(3);
  expect(database.renewed.length).toBeLessThan(6);
  expect(wire.deafFor).toBeLessThan(3);
  expect(heard).toEqual([]);
  for (const stream of database.streams) stream.say('auth_revoked', 'credential is no longer valid');
  await pass(1);
  expect(database.streams.size).toBe(1);
  wire.leave(true);
});

test('closing the page leaves a last word, and coming back carries on', async () => {
  const { wire, heard } = await someone();
  page.dispatchEvent(new Event('pagehide'));
  expect(beacons).toHaveLength(1);
  expect(beacons[0]!.address).toContain(`${DATABASE}/rooms/${CODE}/${wire.id}.json`);
  expect(beacons[0]!.entry).toMatchObject({ off: true, says: expect.stringContaining('says') });
  database.write(wire.id, { ...beacons[0]!.entry, at: Date.now() });
  page.dispatchEvent(new Event('pageshow'));
  await pass(3);
  expect(heard).toEqual([]);
  expect(database.room[wire.id]).not.toHaveProperty('off');
  wire.leave(true);
});

test('a reload is the same player, and hears what it said before', async () => {
  const before = await someone();
  before.stop();
  before.wire.leave(false);
  await pass(0.1);
  database.write(before.wire.id, { ...beacons[0]!.entry, at: Date.now() });
  const after = await someone();
  expect(after.wire.id).toBe(before.wire.id);
  expect(after.heard).toEqual([{ from: before.wire.id, says: beacons[0]!.entry.says, age: expect.closeTo(0), hasClosed: true }]);
  after.wire.leave(true);
});

test('no such room, or no connection', async () => {
  database.hasRoom = false;
  await expect(someone()).rejects.toBeInstanceOf(NoSuchRoom);
  database.isDown = true;
  await expect(someone()).rejects.toThrow('Failed to fetch');
});

test('opens a room with a code that can be read out', async () => {
  const { code, openedAt } = await openRoom(await Identity.get());
  expect(code).toMatch(/^[BCDFGHJKLMNPQRTVWXZ]{6}$/);
  expect(Math.abs(openedAt! - Date.now())).toBeLessThan(60_000);
});
