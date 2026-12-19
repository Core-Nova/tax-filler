import { describe, expect, it } from 'vitest';
import { createNativeHaptics } from '../../src/platform/native/haptics';
import { nativeStubs } from '../stubs/native/modules';

describe('native haptics (expo-haptics)', () => {
  it('maps each impact style and notification kind to the module call', async () => {
    const { haptics } = nativeStubs();
    const h = createNativeHaptics();
    expect(h.available).toBe(true);
    await h.impact('heavy');
    await h.notify('warning');
    await h.selection();
    expect(haptics.impactAsync).toHaveBeenCalledWith('heavy');
    expect(haptics.notificationAsync).toHaveBeenCalledWith('warning');
    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it('swallows a failure: a phone without a haptic engine must not break a screen', async () => {
    const { haptics } = nativeStubs();
    haptics.impactAsync.mockRejectedValue(new Error('no_engine'));
    haptics.notificationAsync.mockRejectedValue(new Error('no_engine'));
    haptics.selectionAsync.mockRejectedValue(new Error('no_engine'));
    const h = createNativeHaptics();
    await expect(h.impact('light')).resolves.toBeUndefined();
    await expect(h.notify('error')).resolves.toBeUndefined();
    await expect(h.selection()).resolves.toBeUndefined();
  });
});
