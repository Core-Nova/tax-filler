import type { LiveEvents } from '../../../platform';
import { type LiveEvent, RESYNC, backoffMs } from '../model/live';

export type Schedule = (run: () => void, ms: number) => ReturnType<typeof setTimeout>;

/**
 * One live stream with its reopening: when the platform gave up on the stream it is opened again after a pause, and
 * the listener gets a resync once it is open (events in between may be lost). `close` ends it for good.
 */
export class LiveConnection {
  private stop: (() => void) | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private attempt = 0;
  private lost = false;
  private ended = false;

  constructor(
    private readonly source: LiveEvents,
    private readonly url: string,
    private readonly emit: (event: LiveEvent) => void,
    private readonly schedule: Schedule,
  ) {}

  open(): void {
    this.stop = this.source.open(this.url, {
      onEvent: (event) => this.emit(event),
      onOpen: () => this.opened(),
      onClosed: () => this.closedByPlatform(),
    });
  }

  close(): void {
    this.ended = true;
    if (this.timer) clearTimeout(this.timer);
    this.stop?.();
  }

  private opened(): void {
    this.attempt = 0;
    if (this.lost) this.emit(RESYNC);
    this.lost = false;
  }

  private closedByPlatform(): void {
    this.stop?.();
    if (this.ended) return;
    this.lost = true;
    this.timer = this.schedule(() => this.open(), backoffMs(this.attempt));
    this.attempt += 1;
  }
}
