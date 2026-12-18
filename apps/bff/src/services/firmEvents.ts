import {
  compareSeq,
  firmEventsOf,
  FIRM_EVENT_SUBJECTS,
  type FirmEvent,
  type FirmEventBus,
} from '../models/firmEvents.js';
import type { EventAccess, Listener } from './eventAccess.js';

/** One open event stream. */
export interface Subscriber extends Listener {
  /** Writes one SSE frame. */
  send(frame: string): void;
  /** Ends the stream (member deactivated). */
  end(): void;
}

interface Entry {
  sub: Subscriber;
  /** Deliveries to one stream run in order: an access check may wait on practice-service. */
  chain: Promise<void>;
}

export interface FirmEventHubOptions {
  /** Events kept per firm for `Last-Event-ID` (200). */
  bufferSize: number;
  /** How long they are kept (5 minutes). */
  bufferMs: number;
  now?: () => number;
  /** The subjects read from the bus (default: every firm event subject). */
  subjects?: string[];
  /** The stream events of one message (default: the record event and, for chat, `chat.changed`). */
  eventsOf?: (subject: string, payload: unknown, receivedAt: number) => FirmEvent[];
}

/** The SSE frame of an event: its `id` and `{type, id}`, nothing else. */
export function frameOf(event: FirmEvent): string {
  return `id: ${event.seq}\ndata: ${JSON.stringify({ type: event.type, id: event.id })}\n\n`;
}

/**
 * Routes firm events to the open streams: only to members of the event's firm and, for a record of a client group,
 * only to members who may see that client (EventAccess). Keeps the last events of each firm so a stream that
 * reconnects with `Last-Event-ID` gets what it missed (still checked against access).
 */
export class FirmEventHub {
  private readonly streams = new Map<string, Set<Entry>>();
  private readonly recent = new Map<string, { event: FirmEvent; at: number }[]>();
  private readonly now: () => number;

  constructor(
    private readonly access: EventAccess,
    private readonly options: FirmEventHubOptions,
  ) {
    this.now = options.now ?? Date.now;
  }

  /** Starts reading the firm event streams of the bus. */
  async listen(bus: FirmEventBus): Promise<void> {
    const eventsOf = this.options.eventsOf ?? firmEventsOf;
    await bus.subscribe(this.options.subjects ?? FIRM_EVENT_SUBJECTS, (subject, payload) => {
      for (const event of eventsOf(subject, payload, this.now())) this.publish(event);
    });
  }

  publish(event: FirmEvent): void {
    if (event.accessChanged && event.clientId) this.access.forget(event.clientId);
    this.remember(event);
    for (const entry of this.streams.get(event.firmId) ?? []) {
      if (event.deactivatedMember && event.deactivatedMember === entry.sub.memberId) {
        entry.sub.end();
        continue;
      }
      this.deliver(entry, event);
    }
  }

  /** Opens a stream: replays what it missed after `lastEventId`, then sends live events. Returns the unsubscribe. */
  subscribe(sub: Subscriber, lastEventId?: string): () => void {
    const entry: Entry = { sub, chain: Promise.resolve() };
    if (lastEventId) {
      for (const { event } of this.recentOf(sub.firmId)) {
        if (compareSeq(event.seq, lastEventId) > 0) this.deliver(entry, event);
      }
    }
    const set = this.streams.get(sub.firmId) ?? new Set<Entry>();
    set.add(entry);
    this.streams.set(sub.firmId, set);
    return () => {
      set.delete(entry);
      if (set.size === 0) this.streams.delete(sub.firmId);
    };
  }

  /** Open streams (all firms). */
  get size(): number {
    let n = 0;
    for (const set of this.streams.values()) n += set.size;
    return n;
  }

  private deliver(entry: Entry, event: FirmEvent): void {
    entry.chain = entry.chain.then(async () => {
      if (event.clientId && !(await this.access.maySee(entry.sub, event.clientId))) return;
      entry.sub.send(frameOf(event));
    });
  }

  private recentOf(firmId: string) {
    const cutoff = this.now() - this.options.bufferMs;
    const kept = (this.recent.get(firmId) ?? []).filter((r) => r.at >= cutoff);
    this.recent.set(firmId, kept);
    return kept;
  }

  private remember(event: FirmEvent): void {
    const list = this.recentOf(event.firmId);
    list.push({ event, at: this.now() });
    if (list.length > this.options.bufferSize)
      list.splice(0, list.length - this.options.bufferSize);
  }
}
