/**
 * The desktop side of the hand-off to the phone (flag `documents.qr_handoff`): the model of the panel that shows the
 * QR code. It asks for a code, counts down to its expiry, and while the panel is open looks at the case's documents
 * every few seconds; a document that was not there before means the phone uploaded. Closing the panel, the code
 * running out and the upload all stop the polling and the countdown. Timers and clock are injected, so the model
 * has no hidden global state.
 */

/** How long a code lives on the server, in seconds (also the fallback when its expiry cannot be read). */
export const HANDOFF_TTL_SECONDS = 300;
export const HANDOFF_POLL_MS = 3000;

export type PanelStatus = 'idle' | 'loading' | 'active' | 'expired' | 'uploaded' | 'error';

export interface PanelState {
  status: PanelStatus;
  /** The link the QR code carries; empty until a code exists. */
  link: string;
  secondsLeft: number;
  /** Problem code of the last failure, for `errorText`. */
  errorCode: string | undefined;
}

export interface PanelDeps {
  createHandoff: () => Promise<{ code: string; expiresAt: string; link: string }>;
  /** Ids of the documents the case has now. */
  documentIds: () => Promise<string[]>;
  /** The phone uploaded something: the screen refreshes its list. */
  onUploaded: () => void;
  now?: () => number;
  pollMs?: number;
}

export interface Panel {
  getState(): PanelState;
  subscribe(listener: () => void): () => void;
  /** Asks for a (new) code and starts the countdown and the polling. */
  start(): Promise<void>;
  /** Stops the timers; the panel stays closed until `start` is called again. */
  close(): void;
}

const IDLE: PanelState = { status: 'idle', link: '', secondsLeft: 0, errorCode: undefined };

/** Whole seconds left until `expiresAt` (ISO time), never below zero; an unreadable time means the full lifetime. */
export function secondsUntil(expiresAt: string, now: number): number {
  const at = Date.parse(expiresAt);
  const ms = Number.isNaN(at) ? now + HANDOFF_TTL_SECONDS * 1000 : at;
  return Math.max(0, Math.ceil((ms - now) / 1000));
}

/** "4:59": minutes and zero-padded seconds. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function createPanel(deps: PanelDeps): Panel {
  return new PanelModel(deps);
}

class PanelModel implements Panel {
  private state: PanelState = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly now: () => number;
  private readonly pollMs: number;
  private expiresAt = '';
  private known = new Set<string>();
  private countdown: ReturnType<typeof setInterval> | undefined;
  private poll: ReturnType<typeof setInterval> | undefined;
  // a code asked for later makes an earlier, slower answer irrelevant
  private generation = 0;

  constructor(private readonly deps: PanelDeps) {
    this.now = deps.now ?? Date.now;
    this.pollMs = deps.pollMs ?? HANDOFF_POLL_MS;
  }

  getState = (): PanelState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private set(next: Partial<PanelState>): void {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((l) => l());
  }

  private stopTimers(): void {
    if (this.countdown !== undefined) clearInterval(this.countdown);
    if (this.poll !== undefined) clearInterval(this.poll);
    this.countdown = undefined;
    this.poll = undefined;
  }

  private tick(): void {
    const left = secondsUntil(this.expiresAt, this.now());
    if (left > 0) {
      this.set({ secondsLeft: left });
      return;
    }
    this.stopTimers();
    this.set({ status: 'expired', secondsLeft: 0 });
  }

  private async look(mine: number): Promise<void> {
    try {
      const ids = await this.deps.documentIds();
      if (mine !== this.generation || this.state.status !== 'active') return;
      if (!ids.some((id) => !this.known.has(id))) return;
      this.stopTimers();
      this.set({ status: 'uploaded' });
      this.deps.onUploaded();
    } catch {
      // a failed look is tried again at the next beat
    }
  }

  async start(): Promise<void> {
    this.stopTimers();
    const mine = ++this.generation;
    this.set({ ...IDLE, status: 'loading' });
    try {
      this.known = new Set(await this.deps.documentIds());
      const made = await this.deps.createHandoff();
      if (mine !== this.generation) return;
      this.expiresAt = made.expiresAt;
      this.set({
        status: 'active',
        link: made.link,
        secondsLeft: secondsUntil(this.expiresAt, this.now()),
      });
      this.countdown = setInterval(() => this.tick(), 1000);
      this.poll = setInterval(() => void this.look(mine), this.pollMs);
    } catch (e) {
      if (mine !== this.generation) return;
      const code = (e as { code?: unknown } | null)?.code;
      this.set({
        ...IDLE,
        status: 'error',
        errorCode: typeof code === 'string' ? code : 'generic',
      });
    }
  }

  close(): void {
    this.generation++;
    this.stopTimers();
    this.set({ ...IDLE });
  }
}
