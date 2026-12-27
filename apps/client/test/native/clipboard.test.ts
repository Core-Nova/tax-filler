import { describe, expect, it, vi } from 'vitest';
import { createNativeClipboard } from '../../src/platform/native/clipboard';

describe('native clipboard (the one React Native ships)', () => {
  it('puts the text on the clipboard', async () => {
    const setString = vi.fn();
    expect(await createNativeClipboard({ setString }).copy('246.00')).toBe(true);
    expect(setString).toHaveBeenCalledWith('246.00');
  });

  it('answers false, never throws, when the phone refuses', async () => {
    const setString = vi.fn(() => {
      throw new Error('no module');
    });
    expect(await createNativeClipboard({ setString }).copy('x')).toBe(false);
  });
});
