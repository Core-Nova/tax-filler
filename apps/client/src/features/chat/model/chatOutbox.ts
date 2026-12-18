import { ApiError } from '../../../api/client';
import { isRetryable } from '../../questionnaire/model/answerQueue';
import type { KeyValueStore } from '../../questionnaire/model/keyValueStore';

/**
 * One chat message written but not yet accepted by the server (AF15). `key` is its idempotency key, kept from the first
 * try, so a retry after a lost answer never makes a second message. `failed` holds the problem code once the server
 * refused it (shown with "Retry" and "Remove"); without it the message waits for the connection.
 */
export interface QueuedMessage {
  localId: string;
  key: string;
  userId: string;
  /** Which chat: `portal:<client>` or `firm:<client>`. */
  scope: string;
  body: string;
  createdAt: string;
  failed?: string;
}

/** Sends one queued message (the server answers with the message it made). */
export type SendQueued = (item: QueuedMessage) => Promise<void>;

export interface OutboxFlush {
  sent: number;
  /** Messages of the chat still waiting or refused. */
  left: number;
}

export const OUTBOX_STORAGE_KEY = 'taxfiller.chatOutbox.v1';

function isQueued(x: unknown): x is QueuedMessage {
  const q = x as Partial<QueuedMessage> | null;
  return (
    typeof q === 'object' &&
    q !== null &&
    typeof q.localId === 'string' &&
    typeof q.key === 'string' &&
    typeof q.userId === 'string' &&
    typeof q.scope === 'string' &&
    typeof q.body === 'string' &&
    typeof q.createdAt === 'string'
  );
}

/** The message without its refusal. */
function cleared(item: QueuedMessage): QueuedMessage {
  const copy = { ...item };
  delete copy.failed;
  return copy;
}

/**
 * The chat's offline queue (AF15 on the MB06 store): messages are kept on the device in the order they were written
 * and sent in that order when the connection is there. A message the server refuses stays, marked, until the person
 * retries or removes it. Message text is personal data: it stays in this store (memory only on the web, the keystore on
 * a phone), is never logged and is removed once sent or on sign-out.
 */
export class ChatOutbox {
  private writes: Promise<void> = Promise.resolve();
  private readonly running = new Map<string, Promise<OutboxFlush>>();

  constructor(private readonly store: KeyValueStore) {}

  async all(): Promise<QueuedMessage[]> {
    try {
      const raw = await this.store.get(OUTBOX_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isQueued) : [];
    } catch {
      return []; // unreadable store: start empty rather than block the chat
    }
  }

  async of(userId: string, scope: string): Promise<QueuedMessage[]> {
    await this.writes;
    return (await this.all()).filter((q) => q.userId === userId && q.scope === scope);
  }

  add(item: QueuedMessage): Promise<void> {
    return this.update((items) => [...items, item]);
  }

  remove(localId: string): Promise<void> {
    return this.update((items) => items.filter((q) => q.localId !== localId));
  }

  /** Clears the refusal: the message is sent again on the next flush. */
  retry(localId: string): Promise<void> {
    return this.update((items) => items.map((q) => (q.localId === localId ? cleared(q) : q)));
  }

  /** Forgets everything (sign-out on a shared device). */
  clear(): Promise<void> {
    return this.update(() => []);
  }

  /** Sends the waiting messages of one chat in order. Concurrent calls for the same chat share one run. */
  flush(send: SendQueued, userId: string, scope: string): Promise<OutboxFlush> {
    const id = `${userId}|${scope}`;
    const current = this.running.get(id);
    if (current) return current;
    const run = this.run(send, userId, scope).finally(() => this.running.delete(id));
    this.running.set(id, run);
    return run;
  }

  private update(change: (items: QueuedMessage[]) => QueuedMessage[]): Promise<void> {
    this.writes = this.writes.then(async () => {
      const next = change(await this.all());
      try {
        if (next.length === 0) await this.store.remove(OUTBOX_STORAGE_KEY);
        else await this.store.set(OUTBOX_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // storage full or blocked: the message stays on screen as not sent
      }
    });
    return this.writes;
  }

  private async run(send: SendQueued, userId: string, scope: string): Promise<OutboxFlush> {
    let sent = 0;
    for (const item of (await this.of(userId, scope)).filter((q) => !q.failed)) {
      const outcome = await this.sendOne(send, item);
      if (outcome === 'offline') break;
      if (outcome === 'sent') sent += 1;
    }
    return { sent, left: (await this.of(userId, scope)).length };
  }

  private async sendOne(
    send: SendQueued,
    item: QueuedMessage,
  ): Promise<'sent' | 'offline' | 'refused'> {
    try {
      await send(item);
      await this.remove(item.localId);
      return 'sent';
    } catch (e) {
      if (isRetryable(e)) return 'offline';
      const code = e instanceof ApiError ? e.code : 'generic';
      await this.update((items) =>
        items.map((q) => (q.localId === item.localId ? { ...q, failed: code } : q)),
      );
      return 'refused';
    }
  }
}
