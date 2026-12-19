import type { Push, SecureStorage } from '../../platform';

/** The device id the notification service gave this phone; kept in the keystore so sign-out can remove it. */
export const DEVICE_ID_KEY = 'push.deviceId';

export type EnableResult = 'enabled' | 'denied' | 'unavailable' | 'failed';

/** What registering needs of an api: the firm and the account notification apis both fit. */
type Registrar = {
  registerDevice(body: {
    token: string;
    platform: 'ios' | 'android' | 'web';
  }): Promise<{ id: string }>;
};
type Remover = { removeDevice(id: string): Promise<void> };

/**
 * Turns push on for this phone. Run it from a tap only: it is what shows the system permission
 * prompt. The token goes to notification-service through the BFF; the returned id is remembered.
 */
export async function enablePush(
  push: Push,
  storage: SecureStorage,
  api: Registrar,
): Promise<EnableResult> {
  if (!push.available) return 'unavailable';
  const permission = await push.requestPermission();
  if (permission === 'unavailable') return 'unavailable';
  if (permission !== 'granted') return 'denied';
  const token = await push.getToken();
  if (!token) return 'unavailable';
  try {
    const device = await api.registerDevice({ token, platform: push.platform });
    await storage.setItem(DEVICE_ID_KEY, device.id);
    return 'enabled';
  } catch {
    return 'failed';
  }
}

/** The id of this phone's registration, or null when it is not registered. */
export function registeredDeviceId(storage: SecureStorage): Promise<string | null> {
  return storage.getItem(DEVICE_ID_KEY);
}

/**
 * Removes this phone's registration (sign-out, or the person turning push off). A failure to reach
 * the server never blocks signing out: the id is dropped locally either way and the service
 * expires a token that Expo reports as dead.
 */
export async function disablePush(storage: SecureStorage, api: Remover): Promise<boolean> {
  const id = await storage.getItem(DEVICE_ID_KEY);
  if (!id) return true;
  let removed = true;
  try {
    await api.removeDevice(id);
  } catch {
    removed = false;
  }
  await storage.removeItem(DEVICE_ID_KEY);
  return removed;
}
