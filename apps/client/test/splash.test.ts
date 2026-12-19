import { beforeEach, describe, expect, it, vi } from 'vitest';

const { prevent, hide } = vi.hoisted(() => ({ prevent: vi.fn(), hide: vi.fn() }));
vi.mock('expo-splash-screen', () => ({ preventAutoHideAsync: prevent, hideAsync: hide }));

import { holdSplash, releaseSplash } from '../src/startup/splash';

describe('splash (R09)', () => {
  beforeEach(() => {
    prevent.mockReset();
    hide.mockReset();
  });

  it('holds the native splash and releases it', () => {
    prevent.mockResolvedValue(true);
    hide.mockResolvedValue(true);
    holdSplash();
    releaseSplash();
    expect(prevent).toHaveBeenCalledTimes(1);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  it('swallows a rejection, so the app still starts', async () => {
    prevent.mockRejectedValue(new Error('no native splash'));
    hide.mockRejectedValue(new Error('already hidden'));
    expect(() => {
      holdSplash();
      releaseSplash();
    }).not.toThrow();
    await Promise.resolve();
  });
});
