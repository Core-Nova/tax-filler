import { ApiError } from '../../../api/client';
import type { AnswerValue, InterviewResponse } from '../../../interview/types';
import type { KeyValueStore } from './keyValueStore';

/** What is kept for an answer that could not be saved yet: nothing more than this. */
export interface PendingAnswer {
  userId: string;
  caseId: string;
  key: string;
  value: AnswerValue;
  /** The case version the person saw when answering (If-Match). */
  version: number;
}

export type SendAnswer = (item: PendingAnswer) => Promise<InterviewResponse>;

export interface FlushResult {
  /** The server's response to the last answer that went through, with the key it was for. */
  last?: { key: string; response: InterviewResponse };
  /** Answers still waiting (the connection dropped again). */
  stillQueued: number;
  /** Set when the case changed elsewhere: the queued answers of that case were dropped. */
  conflictCaseId?: string;
  /** Problem code of an answer the server refused (it was dropped). */
  rejectedCode?: string;
}

export const PENDING_STORAGE_KEY = 'taxfiller.pendingAnswers.v1';

/** A failure that says nothing about the answer: no connection, a timeout, or a gateway hiccup. */
export function isRetryable(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  return (
    e.status === 0 || e.status === 408 || e.status === 502 || e.status === 503 || e.status === 504
  );
}

function isPending(x: unknown): x is PendingAnswer {
  const p = x as Partial<PendingAnswer> | null;
  return (
    typeof p === 'object' &&
    p !== null &&
    typeof p.userId === 'string' &&
    typeof p.caseId === 'string' &&
    typeof p.key === 'string' &&
    typeof p.version === 'number' &&
    p.value !== undefined &&
    p.value !== null
  );
}

/**
 * Answers that could not reach the server, kept in order on the device until they do. The values
 * are tax data: they stay in this store, are never logged, and are removed once saved.
 */
export class AnswerQueue {
  private running: Promise<FlushResult> | undefined;
  private writes: Promise<void> = Promise.resolve();

  constructor(private readonly store: KeyValueStore) {}

  async all(): Promise<PendingAnswer[]> {
    try {
      const raw = await this.store.get(PENDING_STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(isPending) : [];
    } catch {
      return []; // unreadable store: start empty rather than block the interview
    }
  }

  async pendingFor(userId: string, caseId: string): Promise<PendingAnswer[]> {
    return (await this.all()).filter((p) => p.userId === userId && p.caseId === caseId);
  }

  /** Adds an answer at the end; a newer answer to the same question replaces the older one. */
  enqueue(item: PendingAnswer): Promise<void> {
    return this.update((items) => [
      ...items.filter((p) => !(p.caseId === item.caseId && p.key === item.key)),
      item,
    ]);
  }

  /** Removes the queued answer to one question (it was just saved directly). */
  async discard(caseId: string, key: string): Promise<void> {
    await this.update((items) => items.filter((p) => !(p.caseId === caseId && p.key === key)));
  }

  /** Forgets everything (sign-out on a shared device). */
  async clear(): Promise<void> {
    await this.update(() => []);
  }

  /** Sends the queued answers in order. Concurrent calls share one run. */
  flush(send: SendAnswer, userId: string): Promise<FlushResult> {
    this.running ??= this.run(send, userId).finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private update(change: (items: PendingAnswer[]) => PendingAnswer[]): Promise<void> {
    this.writes = this.writes.then(async () => {
      const next = change(await this.all());
      try {
        if (next.length === 0) await this.store.remove(PENDING_STORAGE_KEY);
        else await this.store.set(PENDING_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // storage full or blocked: the answer stays on screen; nothing else to do
      }
    });
    return this.writes;
  }

  private drop(item: PendingAnswer, wholeCase: boolean): Promise<void> {
    return this.update((items) =>
      items.filter((p) => !(p.caseId === item.caseId && (wholeCase || p.key === item.key))),
    );
  }

  private async run(send: SendAnswer, userId: string): Promise<FlushResult> {
    await this.writes;
    const result: FlushResult = { stillQueued: 0 };
    // each answer of this run is based on the case version the previous one produced
    const versions = new Map<string, number>();
    for (const item of (await this.all()).filter((p) => p.userId === userId)) {
      const version = versions.get(item.caseId) ?? item.version;
      try {
        const response = await send({ ...item, version });
        versions.set(item.caseId, response.case.version);
        result.last = { key: item.key, response };
        await this.drop(item, false);
      } catch (e) {
        if (isRetryable(e)) break;
        const conflict = e instanceof ApiError && e.status === 409;
        await this.drop(item, conflict);
        if (conflict) result.conflictCaseId = item.caseId;
        else result.rejectedCode = e instanceof ApiError ? e.code : 'generic';
        if (conflict) break;
      }
    }
    result.stillQueued = (await this.all()).filter((p) => p.userId === userId).length;
    return result;
  }
}
