import { describe, expect, it } from 'vitest';
import { createNativeSecureStorage } from '../../src/platform/native/secureStorage';
import { nativeStubs } from '../stubs/native/modules';

describe('native secure storage (expo-secure-store)', () => {
  it('says it keeps values across restarts', () => {
    const storage = createNativeSecureStorage();
    expect(storage.available).toBe(true);
    expect(storage.persistent).toBe(true);
  });

  it('reads, writes and deletes through the keystore with the same key', async () => {
    const { secureStore } = nativeStubs();
    secureStore.getItemAsync.mockResolvedValueOnce('refresh-1');
    const storage = createNativeSecureStorage();
    expect(await storage.getItem('refresh')).toBe('refresh-1');
    await storage.setItem('refresh', 'refresh-2');
    await storage.removeItem('refresh');
    expect(secureStore.getItemAsync).toHaveBeenCalledWith('refresh');
    expect(secureStore.setItemAsync).toHaveBeenCalledWith('refresh', 'refresh-2');
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('refresh');
  });

  it('answers null for a key that was never written', async () => {
    expect(await createNativeSecureStorage().getItem('missing')).toBeNull();
  });

  it('passes a keystore failure on to the caller: a token that could not be saved must not look saved', async () => {
    const { secureStore } = nativeStubs();
    secureStore.setItemAsync.mockRejectedValueOnce(new Error('keystore_locked'));
    secureStore.getItemAsync.mockRejectedValueOnce(new Error('keystore_locked'));
    const storage = createNativeSecureStorage();
    await expect(storage.setItem('refresh', 'x')).rejects.toThrow('keystore_locked');
    await expect(storage.getItem('refresh')).rejects.toThrow('keystore_locked');
  });

  it('keeps each test apart: nothing is left from the test before', () => {
    expect(nativeStubs().secureStore.setItemAsync).not.toHaveBeenCalled();
  });
});
