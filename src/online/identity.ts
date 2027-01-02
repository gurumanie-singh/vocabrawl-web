import { RENEW, SIGN_UP } from './servers.ts';

/** The answer was no. */
export class Refused extends Error {
  constructor(readonly status: number, reason: unknown) {
    super(String(reason));
  }
}

/** Asks one of the servers something. Fails with `Refused` if it answers, but not with what was asked for. */
export async function ask(address: string, init?: RequestInit, hurry = new AbortController()): Promise<any> {
  const patience = setTimeout(() => hurry.abort(), 8000);
  try {
    const answer = await fetch(address, { ...init, signal: hurry.signal });
    const body = answer.status === 204 ? null : await answer.json();
    if (!answer.ok) throw new Refused(answer.status, body?.error?.message ?? body?.error);
    return body;
  } finally {
    clearTimeout(patience);
  }
}

interface Pass {
  id: string;
  token: string;
  refresh: string;
  /** When the token runs out. */
  until: number;
}

const KEY = 'vocabrawl.pass';

/** Who this page is to everyone else: an anonymous id that says nothing about them. */
export class Identity {
  private renewing: Promise<unknown> | undefined;

  private constructor(private pass: Pass) {
    this.keep(pass);
  }

  /** The same as before if this tab was reloaded, and otherwise a new one. */
  static async get(): Promise<Identity> {
    const kept = Identity.kept();
    if (kept) {
      const identity = new Identity(kept);
      try {
        await identity.token();
        return identity;
      } catch (problem) {
        // Too old to be renewed.
        if (!(problem instanceof Refused)) throw problem;
      }
    }
    const { localId, idToken, refreshToken, expiresIn } = await ask(SIGN_UP, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
    });
    return new Identity({ id: localId, token: idToken, refresh: refreshToken, until: Date.now() + expiresIn * 1000 });
  }

  get id(): string {
    return this.pass.id;
  }

  /** The token as it is, for when there's no time to wait for a new one. */
  get latestToken(): string {
    return this.pass.token;
  }

  /** A token that's good for at least another minute. They last an hour. */
  async token(): Promise<string> {
    if (this.pass.until < Date.now() + 60_000) await (this.renewing ??= this.renew().finally(() => (this.renewing = undefined)));
    return this.pass.token;
  }

  private async renew(): Promise<void> {
    const { id_token, refresh_token, expires_in } = await ask(RENEW, {
      method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: this.pass.refresh }),
    });
    this.keep({ id: this.pass.id, token: id_token, refresh: refresh_token, until: Date.now() + expires_in * 1000 });
  }

  /** Another one is needed, whatever the clock says. */
  expire(): void {
    this.pass.until = 0;
  }

  /** Lasts as long as the tab does, so another tab is another player. */
  private keep(pass: Pass): void {
    this.pass = pass;
    try {
      sessionStorage.setItem(KEY, JSON.stringify(pass));
    } catch {
      // Then a reload makes this someone new.
    }
  }

  private static kept(): Pass | null {
    try {
      const pass = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
      return typeof pass?.refresh === 'string' && typeof pass.id === 'string' ? pass : null;
    } catch {
      return null;
    }
  }
}
