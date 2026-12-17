/**
 * The live detection loop: ask the camera for a small preview frame, judge it, feed the stability
 * tracker, and say so when the page has been steady and sharp long enough. One frame at a time
 * (the next is asked for only after the last was judged), so a slow phone just checks less often.
 * No React: the screen starts and stops it. The timer is injectable so tests run it without waiting.
 */
import type { FrameVerdict } from '../model/analyse';
import type { StabilityState, StabilityTracker } from '../model/stability';
import type { Quad } from '../model/types';

export interface LoopDeps {
  /** One preview frame as JPEG bytes; null when the camera gave none. */
  grab(): Promise<Uint8Array | null>;
  analyse(bytes: Uint8Array): FrameVerdict;
  tracker: StabilityTracker;
  /** After every judged frame. */
  onFrame(verdict: FrameVerdict, state: StabilityState): void;
  /** The page has been steady and sharp: take the picture with this quad. */
  onReady(quad: Quad): void;
  /** Pause between two frames. */
  intervalMs: number;
  schedule?: (run: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

export class DetectionLoop {
  private running = false;
  private handle: unknown = null;

  constructor(private readonly deps: LoopDeps) {}

  get active(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.deps.tracker.reset();
    this.next(0);
  }

  stop(): void {
    this.running = false;
    if (this.handle !== null) (this.deps.cancel ?? clearTimeout)(this.handle as never);
    this.handle = null;
  }

  private next(ms: number): void {
    const schedule = this.deps.schedule ?? ((run, wait) => setTimeout(run, wait));
    this.handle = schedule(() => void this.tick(), ms);
  }

  /** One round: grab, judge, report. */
  async tick(): Promise<void> {
    if (!this.running) return;
    const bytes = await this.deps.grab().catch(() => null);
    if (!this.running) return;
    if (bytes) this.judge(bytes);
    if (this.running) this.next(this.deps.intervalMs);
  }

  private judge(bytes: Uint8Array): void {
    const verdict = this.deps.analyse(bytes);
    const state = this.deps.tracker.push(verdict.quad, verdict.sharp);
    this.deps.onFrame(verdict, state);
    if (state.ready && verdict.quad) {
      this.deps.tracker.reset();
      this.deps.onReady(verdict.quad);
    }
  }
}
