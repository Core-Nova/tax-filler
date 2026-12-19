import { describe, expect, it, vi } from 'vitest';
import { createNativeLiveEvents } from '../../src/platform/native/liveEvents';

describe('native live events', () => {
  it('is unavailable (the phone polls) and opens nothing', () => {
    const live = createNativeLiveEvents();
    const handlers = { onEvent: vi.fn(), onOpen: vi.fn(), onClosed: vi.fn() };
    const close = live.open('https://api.test/events', handlers);
    expect(live.available).toBe(false);
    expect(() => close()).not.toThrow();
    expect(handlers.onOpen).not.toHaveBeenCalled();
  });
});
