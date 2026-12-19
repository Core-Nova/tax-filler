import { buildEvent } from './event';
import type { ClientErrorEvent, ErrorKind, EventSettings } from './event';
import { isExpectedError } from './expected';
import type { ClientScrubber } from './scrubber';

/** Sends one finished event; resolves false (never rejects, never throws) when it could not be delivered. */
export interface ErrorEventSender {
  send(event: ClientErrorEvent): Promise<boolean>;
}

/** What the app does with an unexpected error. `report` never throws and never waits for the network. */
export interface ClientErrorReporter {
  report(error: unknown, kind: ErrorKind): void;
}

export const NO_ERROR_REPORTER: ClientErrorReporter = { report: () => undefined };

export interface ReporterDeps {
  sender: ErrorEventSender;
  scrubber: ClientScrubber;
  /** The person's consent for diagnostics, asked at every report (never remembered). */
  allowed: () => boolean;
  /** The route template of the screen in front. */
  route: () => string | undefined;
  now: () => number;
  /** A random event id (32 hex characters). */
  newId: () => string;
  /** Events allowed per minute; the rest are dropped. */
  maxPerMinute?: number;
}

export const DEFAULT_MAX_PER_MINUTE = 10;
const WINDOW_MS = 60_000;

/**
 * Expected-error filter, consent, once-per-error dedupe, rate cap, event, scrub (drop on failure), send (drop on
 * failure). Nothing is retried, so a failing endpoint cannot make the app loop.
 */
export class ScrubbingClientReporter implements ClientErrorReporter {
  private windowStart = 0;
  private sentInWindow = 0;
  private readonly seen = new WeakSet<object>();

  constructor(
    private readonly settings: EventSettings,
    private readonly deps: ReporterDeps,
  ) {}

  report(error: unknown, kind: ErrorKind): void {
    try {
      if (isExpectedError(error) || !this.deps.allowed() || this.alreadyReported(error)) return;
      if (!this.withinRate()) return;
      const event = this.scrubbed(error, kind);
      if (!event) return;
      void this.deps.sender.send(event).catch(() => undefined);
    } catch {
      // reporting must never change what the person sees
    }
  }

  /** The same error object reaches the boundary and the global handler: report it once. */
  private alreadyReported(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    if (this.seen.has(error)) return true;
    this.seen.add(error);
    return false;
  }

  private withinRate(): boolean {
    const now = this.deps.now();
    if (now - this.windowStart >= WINDOW_MS) {
      this.windowStart = now;
      this.sentInWindow = 0;
    }
    this.sentInWindow += 1;
    return this.sentInWindow <= (this.deps.maxPerMinute ?? DEFAULT_MAX_PER_MINUTE);
  }

  private scrubbed(error: unknown, kind: ErrorKind): ClientErrorEvent | null {
    const { scrubber } = this.deps;
    const raw = buildEvent(error, { kind, route: this.deps.route() }, this.settings, {
      nowMs: this.deps.now(),
      eventId: this.deps.newId(),
    });
    const event: ClientErrorEvent = {
      ...raw,
      tags: Object.fromEntries(Object.entries(raw.tags).map(([k, v]) => [k, scrubber.text(v)])),
      exception: {
        values: raw.exception.values.map((x) => ({
          ...x,
          value: scrubber.text(x.value),
        })),
      },
    };
    return scrubber.leaks(JSON.stringify(event)) ? null : event;
  }
}
