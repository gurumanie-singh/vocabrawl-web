// Carries messages between browsers through a Firebase Realtime Database.
//
// Everyone in a room has one entry there, with the last thing they said. They write their own, and
// the database tells everyone else within a few hundredths of a second. That takes four kinds of
// request, all of them documented at firebase.google.com/docs/reference/rest/database, so there's no
// need for a library.

import { uptime } from '../match/uptime.ts';
import { type Ticket, newCode } from './code.ts';
import { ask, type Identity, Refused } from './identity.ts';
import { DATABASE } from './servers.ts';
import { type Heard, NoSuchRoom, type Wire } from './wire.ts';

interface Entry {
  says: string;
  /** When, in milliseconds by the database's clock. */
  at: number;
  /** The page it came from has closed. */
  off?: true;
}

const NOW = { '.sv': 'timestamp' };
const DAY = 86_400_000;

const address = (path: string, token: string, extra = ''): string => `${DATABASE}/${path}.json?auth=${token}${extra}`;

/** Writes something. Sent as plain text, which saves asking for permission first each time. */
const write = (method: 'PUT' | 'PATCH' | 'DELETE', path: string, token: string, body?: unknown, extra = '', hurry?: AbortController): Promise<any> =>
  ask(address(path, token, `&x-http-method-override=${method}${extra}`), { method: 'POST', body: JSON.stringify(body), keepalive: method === 'DELETE' }, hurry);

const isDenied = (problem: unknown): boolean => problem instanceof Refused && problem.message === 'Permission denied';

/** Opens a new room. */
export async function openRoom(identity: Identity): Promise<Ticket> {
  const token = await identity.token();
  for (let attempt = 1; ; attempt++) {
    const code = newCode();
    try {
      const openedAt: number = await write('PUT', `opened/${code}`, token, NOW);
      sweep(token, openedAt).catch(() => {});
      return { code, openedAt };
    } catch (problem) {
      // Somebody already has this one.
      if (!isDenied(problem) || attempt === 5) throw problem;
    }
  }
}

/** Clears away rooms from before yesterday. There's no server to do it, so whoever opens a room does. */
async function sweep(token: string, now: number): Promise<void> {
  const old = await ask(address('opened', token, `&orderBy=%22%24value%22&endAt=${now - (now % DAY) - DAY}&limitToFirst=20`));
  const codes = Object.keys(old ?? {});
  if (codes.length === 0) return;
  await write('PATCH', '', token, Object.fromEntries(codes.flatMap((code) => [[`rooms/${code}`, null], [`opened/${code}`, null]])), '&print=silent');
}

/** What everyone in a room said last, or `null` when there's nothing. */
export const lookInside = async (code: string, identity: Identity): Promise<Record<string, Entry> | null> =>
  ask(address(`rooms/${code}`, await identity.token()));

export class FirebaseWire implements Wire {
  /** Without hearing itself for this long, a page tries again. */
  static readonly DEAF_AFTER = 8;

  compose: () => string = () => '';
  onHear: (heard: Heard) => void = () => {};

  private stream: EventSource | undefined;
  private listenedAt = -Infinity;
  private checking: ReturnType<typeof setInterval> | undefined;
  private checkedAt = Infinity;
  /** Gives up on what's being sent, or on waiting to try again. */
  private hurry: () => void = () => {};
  private isHurried = false;
  private readonly others = new Set<string>();
  /** How far the database's clock is ahead of `uptime()`. The quickest message gets closest to it. */
  private ahead = -Infinity;
  /** When this page last heard itself. */
  private echoedAt = -Infinity;
  /** The last things it said, newest first: two that got through, and before them any that may not have. */
  private said: string[] = [];
  private unsure = 0;
  private hasNews = false;
  private speaking: Promise<void> | undefined;
  private isDone = false;
  private hiddenAt: number | null = null;

  constructor(readonly code: string, private readonly identity: Identity) {}

  get id(): string {
    return this.identity.id;
  }

  get deafFor(): number {
    return uptime() - this.echoedAt;
  }

  async enter(): Promise<void> {
    // Before this page says anything, because it may still be able to read what it said last time.
    const { [this.id]: mine, ...others } = (await lookInside(this.code, this.identity)) ?? {};
    try {
      this.hearMyself(await this.say());
    } catch (problem) {
      throw isDenied(problem) ? new NoSuchRoom() : problem;
    }
    for (const [id, entry] of Object.entries(others)) this.pass(id, entry);
    if (mine) this.tell(this.id, mine);
    document.addEventListener('visibilitychange', this.onVisibility);
    addEventListener('online', this.reconnect);
    addEventListener('pageshow', this.reconnect);
    addEventListener('pagehide', this.onClose);
    this.checking = setInterval(() => this.check(), 1000);
    await this.listen();
  }

  // Speaking

  send(): void {
    this.hasNews = true;
    this.speaking ??= this.speak().finally(() => (this.speaking = undefined));
  }

  /** One thing at a time, so nothing can arrive in the wrong order. */
  private async speak(): Promise<void> {
    while (this.hasNews && !this.isDone) {
      this.hasNews = false;
      try {
        await this.say('&print=silent');
      } catch (problem) {
        if (problem instanceof Refused && problem.status === 401 && !isDenied(problem)) this.identity.expire();
        this.hasNews = true;
        if (!this.isHurried) {
          await new Promise<void>((resolve) => {
            this.hurry = resolve;
            setTimeout(resolve, 1000);
          });
        }
        this.isHurried = false;
      }
    }
  }

  private async say(extra = ''): Promise<Entry> {
    const token = await this.identity.token();
    const says = this.composeNext();
    const hurry = new AbortController();
    this.hurry = () => hurry.abort();
    const entry = await write('PUT', this.mine, token, { says, at: NOW }, extra, hurry);
    this.unsure = 0;
    return entry;
  }

  private composeNext(): string {
    const says = this.compose();
    this.said = [says, ...this.said.slice(0, this.unsure + 1)];
    this.unsure += 1;
    return says;
  }

  private get mine(): string {
    return `rooms/${this.code}/${this.id}`;
  }

  // Listening

  private async listen(): Promise<void> {
    this.stream?.close();
    this.listenedAt = uptime();
    const token = await this.identity.token().catch(() => null);
    // If there's no token, the next check tries again.
    if (token === null || this.isDone) return;
    const stream = (this.stream = new EventSource(address(`rooms/${this.code}`, token)));
    stream.addEventListener('put', ({ data }) => stream === this.stream && this.hear(JSON.parse(data)));
    // Tokens only last an hour.
    stream.addEventListener('auth_revoked', () => stream === this.stream && void this.listen());
  }

  /** Once a second. */
  private check(): void {
    const now = uptime();
    const wasAsleep = now - this.checkedAt > 5;
    this.checkedAt = now;
    // Phones don't always say that they've been away.
    if (wasAsleep) return this.reconnect();
    const isBroken = this.deafFor > FirebaseWire.DEAF_AFTER || this.stream?.readyState === EventSource.CLOSED;
    if (isBroken && now - this.listenedAt > 4) void this.listen();
  }

  /** `path` is `/` for the whole room, or `/` and a player's id for one entry. */
  private hear({ path, data }: { path: string; data: unknown }): void {
    if (path !== '/') return this.pass(path.slice(1), data as Entry | null);
    const entries = Object.entries((data ?? {}) as Record<string, Entry>);
    // Whoever left while this page wasn't listening.
    for (const id of [...this.others].filter((id) => !entries.some(([other]) => other === id))) this.pass(id, null);
    for (const [id, entry] of entries) this.pass(id, entry);
  }

  private pass(id: string, entry: Entry | null): void {
    if (id === this.id) {
      // Cleared away by the others, after a long silence.
      if (entry === null) this.send();
      else if (this.said.includes(entry.says)) this.hearMyself(entry);
      else this.tell(id, entry);
    } else if (entry !== null) {
      this.others.add(id);
      this.tell(id, entry);
    } else if (this.others.delete(id)) {
      this.onHear({ from: id, says: null, age: 0, hasClosed: false });
    }
  }

  private tell(from: string, { says, at, off }: Entry): void {
    this.onHear({ from, says, age: Math.max(0, uptime() + this.ahead - at / 1000), hasClosed: off === true });
  }

  private hearMyself({ at }: Entry): void {
    const ahead = at / 1000 - uptime();
    // The same entry again, after reconnecting, says nothing about now.
    if (ahead + FirebaseWire.DEAF_AFTER < this.ahead) return;
    this.ahead = Math.max(this.ahead, ahead);
    this.echoedAt = uptime();
  }

  // Coming and going

  /** Phones cut connections while they show something else, without saying so. */
  private readonly onVisibility = (): void => {
    if (document.hidden) {
      this.hiddenAt = Date.now();
    } else {
      if (Date.now() - (this.hiddenAt ?? Infinity) > 5000) this.reconnect();
      this.hiddenAt = null;
    }
  };

  /** Whatever was on its way may be lost, and would only hold up what comes next. */
  private readonly reconnect = (): void => {
    this.isHurried = this.speaking !== undefined;
    this.hurry();
    this.send();
    // Browsers have several ways to say the same thing.
    if (uptime() - this.listenedAt > 1) void this.listen();
  };

  /** The page is closing. There's no time to wait for an answer, but the browser still delivers this. */
  private readonly onClose = (): void => {
    const says = this.composeNext();
    navigator.sendBeacon(address(this.mine, this.identity.latestToken, '&x-http-method-override=PUT&print=silent'), JSON.stringify({ says, at: NOW, off: true }));
  };

  leave(goodbye: boolean): void {
    if (this.isDone) return;
    this.isDone = true;
    this.stream?.close();
    clearInterval(this.checking);
    document.removeEventListener('visibilitychange', this.onVisibility);
    removeEventListener('online', this.reconnect);
    removeEventListener('pageshow', this.reconnect);
    removeEventListener('pagehide', this.onClose);
    const go = goodbye ? () => write('DELETE', this.mine, this.identity.latestToken, undefined, '&print=silent').catch(() => {}) : this.onClose;
    // After whatever is still being said.
    void (this.speaking ?? Promise.resolve()).then(go);
  }
}
