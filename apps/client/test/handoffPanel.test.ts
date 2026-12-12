import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, createPanel, secondsUntil } from '../src/documents/handoffPanelModel';
import { encodeQr } from '../src/documents/qr';

const T0 = Date.parse('2026-12-12T10:00:00Z');
let ids: string[];
let created: number;
let onUploaded: ReturnType<typeof vi.fn>;
let lists: number;

function make(over: { fail?: boolean; ttl?: number } = {}) {
  return createPanel({
    createHandoff: async () => {
      created++;
      if (over.fail) throw Object.assign(new Error('x'), { code: 'rate_limited' });
      return {
        code: `c${created}`,
        link: `https://app.test/documents?handoff=code${created}`,
        expiresAt: new Date(Date.now() + (over.ttl ?? 300) * 1000).toISOString(),
      };
    },
    documentIds: async () => {
      lists++;
      return ids;
    },
    onUploaded,
    pollMs: 3000,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  ids = ['d1'];
  created = 0;
  lists = 0;
  onUploaded = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe('handoff panel model', () => {
  it('formats the time left', () => {
    expect(clock(300)).toBe('5:00');
    expect(clock(61)).toBe('1:01');
    expect(clock(-3)).toBe('0:00');
    expect(secondsUntil('nonsense', T0)).toBe(300);
    expect(secondsUntil(new Date(T0 - 5000).toISOString(), T0)).toBe(0);
  });

  it('counts down from 300 seconds and expires, then stops polling', async () => {
    const p = make();
    await p.start();
    expect(p.getState()).toMatchObject({ status: 'active', secondsLeft: 300 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.getState().secondsLeft).toBe(290);
    await vi.advanceTimersByTimeAsync(290_000);
    expect(p.getState()).toMatchObject({ status: 'expired', secondsLeft: 0 });
    const seen = lists;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(lists).toBe(seen);
  });

  it('reports an upload once a new document shows up, and stops', async () => {
    const p = make();
    await p.start();
    await vi.advanceTimersByTimeAsync(3000);
    expect(onUploaded).not.toHaveBeenCalled();
    ids = ['d1', 'd2'];
    await vi.advanceTimersByTimeAsync(3000);
    expect(p.getState().status).toBe('uploaded');
    expect(onUploaded).toHaveBeenCalledTimes(1);
    const seen = lists;
    await vi.advanceTimersByTimeAsync(9000);
    expect(lists).toBe(seen);
  });

  it('a new code restarts the countdown and the baseline', async () => {
    const p = make();
    await p.start();
    await vi.advanceTimersByTimeAsync(100_000);
    ids = ['d1', 'd2'];
    await p.start();
    expect(p.getState()).toMatchObject({ status: 'active', secondsLeft: 300 });
    expect(p.getState().link).toContain('code2');
    await vi.advanceTimersByTimeAsync(3000);
    expect(onUploaded).not.toHaveBeenCalled();
  });

  it('stops everything when closed', async () => {
    const p = make();
    await p.start();
    p.close();
    const seen = lists;
    ids = ['d1', 'd9'];
    await vi.advanceTimersByTimeAsync(20_000);
    expect(lists).toBe(seen);
    expect(onUploaded).not.toHaveBeenCalled();
    expect(p.getState().status).toBe('idle');
  });

  it('shows the problem code when the code cannot be made', async () => {
    const p = make({ fail: true });
    await p.start();
    expect(p.getState()).toMatchObject({ status: 'error', errorCode: 'rate_limited' });
  });
});

describe('qr encoding', () => {
  it('makes a square of modules with finder patterns', () => {
    const qr = encodeQr('https://app.test/documents?handoff=abcdef');
    expect(qr.rows).toHaveLength(qr.size);
    expect(qr.size).toBeGreaterThanOrEqual(21);
    // top-left finder pattern: a run of 7 dark modules at the start of the first row
    expect(qr.rows[0]!.runs[0]).toEqual([0, 7]);
  });
});
