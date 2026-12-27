import { describe, expect, it, vi } from 'vitest';
import { createWebClipboard } from '../src/platform/web/clipboard';

describe('web clipboard', () => {
  it('writes the text', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const clipboard = createWebClipboard({ clipboard: { writeText } });
    expect(clipboard.available).toBe(true);
    expect(await clipboard.copy('246.00')).toBe(true);
    expect(writeText).toHaveBeenCalledWith('246.00');
  });

  it('answers false when the browser refuses', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    expect(await createWebClipboard({ clipboard: { writeText } }).copy('x')).toBe(false);
  });

  it('is not available where the browser has none, as on plain http', async () => {
    const clipboard = createWebClipboard({});
    expect(clipboard.available).toBe(false);
    expect(await clipboard.copy('x')).toBe(false);
  });
});
