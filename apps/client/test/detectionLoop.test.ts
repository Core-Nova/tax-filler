import { describe, expect, it, vi } from 'vitest';
import { DetectionLoop, type LoopDeps } from '../src/features/capture/hooks/detectionLoop';
import type { FrameVerdict } from '../src/features/capture/model/analyse';
import { StabilityTracker } from '../src/features/capture/model/stability';
import type { Quad } from '../src/features/capture/model/types';

const quad: Quad = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];

/** A loop whose timer is run by hand: `runNext()` fires what was scheduled. */
function harness(
  overrides: Partial<LoopDeps> = {},
  verdict: FrameVerdict = { quad, sharp: true, sharpness: 99 },
) {
  const timers: { run: () => void; ms: number }[] = [];
  const cancelled: unknown[] = [];
  const ready: Quad[] = [];
  const frames: string[] = [];
  const deps: LoopDeps = {
    grab: () => Promise.resolve(new Uint8Array([1])),
    analyse: () => verdict,
    tracker: new StabilityTracker({ frames: 2, tolerance: 0.02 }),
    onFrame: (_v, s) => frames.push(s.hint),
    onReady: (q) => ready.push(q),
    intervalMs: 300,
    schedule: (run, ms) => {
      timers.push({ run, ms });
      return timers.length;
    },
    cancel: (h) => cancelled.push(h),
    ...overrides,
  };
  const loop = new DetectionLoop(deps);
  return { loop, timers, cancelled, ready, frames, runNext: () => runNext(timers) };
}

/** Fires the oldest scheduled round and lets its promises settle. */
async function runNext(timers: { run: () => void }[]): Promise<void> {
  timers.shift()!.run();
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

describe('DetectionLoop', () => {
  it('asks for the picture after enough steady frames and starts a fresh count', async () => {
    const h = harness();
    h.loop.start();
    expect(h.loop.active).toBe(true);
    expect(h.timers[0]!.ms).toBe(0);
    await h.runNext();
    expect(h.frames).toEqual(['hold_steady']);
    expect(h.timers[0]!.ms).toBe(300);
    await h.runNext();
    expect(h.frames).toEqual(['hold_steady', 'capturing']);
    expect(h.ready).toEqual([quad]);
    await h.runNext();
    expect(h.frames.at(-1)).toBe('hold_steady');
    expect(h.ready).toHaveLength(1);
  });

  it('starts only once and stops cleanly', async () => {
    const h = harness();
    h.loop.start();
    h.loop.start();
    expect(h.timers).toHaveLength(1);
    h.loop.stop();
    expect(h.loop.active).toBe(false);
    expect(h.cancelled).toEqual([1]);
    h.loop.stop();
    expect(h.cancelled).toEqual([1]);
    await h.loop.tick();
    expect(h.frames).toEqual([]);
  });

  it('skips a frame the camera did not give or could not give', async () => {
    const none = harness({ grab: () => Promise.resolve(null) });
    none.loop.start();
    await none.runNext();
    expect(none.frames).toEqual([]);
    expect(none.timers).toHaveLength(1);
    const broken = harness({ grab: () => Promise.reject(new Error('x')) });
    broken.loop.start();
    await broken.runNext();
    expect(broken.frames).toEqual([]);
    expect(broken.timers).toHaveLength(1);
  });

  it('drops the frame that arrives after stop', async () => {
    const gate = { finish: (_b: Uint8Array) => {} };
    const h = harness({ grab: () => new Promise((r) => (gate.finish = r)) });
    h.loop.start();
    const pending = h.timers.shift()!;
    pending.run();
    h.loop.stop();
    gate.finish(new Uint8Array([1]));
    await Promise.resolve();
    await Promise.resolve();
    expect(h.frames).toEqual([]);
    expect(h.timers).toHaveLength(0);
  });

  it('stops scheduling when stopped by the frame callback', async () => {
    const holder: { loop?: DetectionLoop } = {};
    const h = harness({ onFrame: () => holder.loop?.stop() });
    holder.loop = h.loop;
    h.loop.start();
    await h.runNext();
    expect(h.timers).toHaveLength(0);
  });

  it('uses the real timer by default', async () => {
    vi.useFakeTimers();
    try {
      const frames: string[] = [];
      const loop = new DetectionLoop({
        grab: () => Promise.resolve(new Uint8Array([1])),
        analyse: () => ({ quad: null, sharp: false, sharpness: 0 }),
        tracker: new StabilityTracker(),
        onFrame: (_v, s) => frames.push(s.hint),
        onReady: () => undefined,
        intervalMs: 50,
      });
      loop.start();
      await vi.advanceTimersByTimeAsync(120);
      loop.stop();
      expect(frames.length).toBeGreaterThanOrEqual(2);
      expect(frames[0]).toBe('searching');
    } finally {
      vi.useRealTimers();
    }
  });
});
