import type { RecordUpstream } from '../clients/records.js';

/** Who listens on an event stream: the member, their firm and the token their stream was opened with. */
export interface Listener {
  memberId: string;
  firmId: string;
  token: string;
  /** A portal contact's client groups (their active portal accesses), fixed when the stream opened (AF15). */
  clientIds?: readonly string[];
}

/** Decides whether a listener may learn that a record of a client group changed. */
export interface EventAccess {
  maySee(listener: Listener, clientId: string): Promise<boolean>;
  /** Who may see this client changed (`practice.client.access_changed.v1`): ask again. */
  forget(clientId: string): void;
}

interface Answer {
  ok: boolean;
  until: number;
}

export interface ClientAccessOptions {
  timeoutMs: number;
  /** How long an answer is kept per member and client (60 s). */
  ttlMs: number;
  now?: () => number;
  /** Answers kept at most; beyond it the cache starts over. */
  maxEntries?: number;
}

/**
 * Asks practice-service, which owns client access (team, restricted clients): `GET /v1/clients/{id}` with the member's
 * own token. A 2xx means the member may see the client; anything else, a timeout included, means no (fail closed: a
 * missed event only costs a refresh, a leaked one tells a record exists). Answers are cached per member and client for
 * `ttlMs` and dropped when the client's access changes.
 */
export class ClientAccessCheck implements EventAccess {
  private readonly answers = new Map<string, Answer>();
  private readonly now: () => number;

  constructor(
    private readonly upstream: RecordUpstream,
    private readonly options: ClientAccessOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  async maySee(listener: Listener, clientId: string): Promise<boolean> {
    const key = `${listener.memberId}:${clientId}`;
    const cached = this.answers.get(key);
    if (cached && cached.until > this.now()) return cached.ok;
    let ok: boolean;
    try {
      const res = await this.upstream.call('practice', listener.token, {
        method: 'GET',
        path: `/v1/clients/${encodeURIComponent(clientId)}`,
        headers: {},
        timeoutMs: this.options.timeoutMs,
      });
      ok = res.status >= 200 && res.status < 300;
      if (res.status >= 500 || res.status === 401) return false;
    } catch {
      return false;
    }
    if (this.answers.size >= (this.options.maxEntries ?? 10_000)) this.answers.clear();
    this.answers.set(key, { ok, until: this.now() + this.options.ttlMs });
    return ok;
  }

  forget(clientId: string): void {
    for (const key of this.answers.keys())
      if (key.endsWith(`:${clientId}`)) this.answers.delete(key);
  }
}

/**
 * AF15: a portal contact learns of a chat change only for a client group they have an active portal access to (as the
 * portal gate read it when the stream opened); an event of no client group reaches no contact.
 */
export class PortalChatAccess implements EventAccess {
  maySee(listener: Listener, clientId: string): Promise<boolean> {
    return Promise.resolve(listener.clientIds?.includes(clientId) ?? false);
  }

  forget(): void {
    // nothing kept: the client groups come with the stream
  }
}
