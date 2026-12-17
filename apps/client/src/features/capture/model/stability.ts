/**
 * Decides when to take the picture by itself: the page has been found and has not moved for N
 * frames in a row, and each of those frames was sharp enough. Any frame without a page, with a page
 * that moved, or blurred starts the count again. After a shot the caller resets the tracker so the
 * next page needs a fresh run. Pure: the screen feeds it one result per preview frame.
 */
import type { Point, Quad } from './types';

export interface StabilityOptions {
  /** Frames in a row the page must stay put. */
  frames: number;
  /** Largest move of any corner between two frames, as a share of the picture. */
  tolerance: number;
}

export const DEFAULT_STABILITY: StabilityOptions = { frames: 6, tolerance: 0.02 };

/** What the overlay tells the person. */
export type CaptureHint = 'searching' | 'hold_steady' | 'too_blurry' | 'capturing';

export interface StabilityState {
  stableFrames: number;
  ready: boolean;
  hint: CaptureHint;
}

/** The largest distance any corner moved. */
export function maxCornerShift(a: Quad, b: Quad): number {
  let largest = 0;
  for (let i = 0; i < 4; i++) {
    const p = a[i] as Point;
    const q = b[i] as Point;
    largest = Math.max(largest, Math.hypot(p.x - q.x, p.y - q.y));
  }
  return largest;
}

export class StabilityTracker {
  private previous: Quad | null = null;
  private stable = 0;

  constructor(private readonly options: StabilityOptions = DEFAULT_STABILITY) {}

  reset(): void {
    this.previous = null;
    this.stable = 0;
  }

  /** One frame: the page found in it (or null), and whether the frame was sharp. */
  push(quad: Quad | null, sharp: boolean): StabilityState {
    if (!quad) {
      this.reset();
      return { stableFrames: 0, ready: false, hint: 'searching' };
    }
    const still =
      this.previous !== null && maxCornerShift(this.previous, quad) <= this.options.tolerance;
    this.previous = quad;
    if (!sharp) {
      this.stable = 0;
      return { stableFrames: 0, ready: false, hint: 'too_blurry' };
    }
    this.stable = still ? this.stable + 1 : 1;
    const ready = this.stable >= this.options.frames;
    return { stableFrames: this.stable, ready, hint: ready ? 'capturing' : 'hold_steady' };
  }
}
