import { Platform } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativePush } from '../../src/platform/native/push';
import { nativeStubs } from '../stubs/native/modules';

afterEach(() => {
  Platform.OS = 'android';
});

function tapped(data: Record<string, unknown>) {
  return { notification: { request: { content: { data } } } };
}

describe('native push (expo-notifications)', () => {
  it('is available and names the phone system', () => {
    expect(createNativePush()).toMatchObject({ available: true, platform: 'android' });
    Platform.OS = 'ios';
    expect(createNativePush().platform).toBe('ios');
  });

  it('maps the system answer: granted, anything else is denied', async () => {
    const { notifications } = nativeStubs();
    expect(await createNativePush().requestPermission()).toBe('granted');
    notifications.requestPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await createNativePush().requestPermission()).toBe('denied');
    notifications.requestPermissionsAsync.mockResolvedValue({ status: 'undetermined' });
    expect(await createNativePush().requestPermission()).toBe('denied');
  });

  it('reports unavailable when the permission call fails', async () => {
    nativeStubs().notifications.requestPermissionsAsync.mockRejectedValue(new Error('no_module'));
    expect(await createNativePush().requestPermission()).toBe('unavailable');
  });

  it('registers the token of the EAS project once permission is granted', async () => {
    const { notifications } = nativeStubs();
    expect(await createNativePush().getToken()).toBe('ExponentPushToken[t]');
    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project-1' });
  });

  it('asks for the token without a project id in a local run', async () => {
    const { notifications, constants } = nativeStubs();
    constants.default = { expoConfig: {} };
    await createNativePush().getToken();
    expect(notifications.getExpoPushTokenAsync).toHaveBeenCalledWith(undefined);
  });

  it('never prompts and gives no token without permission', async () => {
    const { notifications } = nativeStubs();
    notifications.getPermissionsAsync.mockResolvedValue({ status: 'denied' });
    expect(await createNativePush().getToken()).toBeNull();
    expect(notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('gives null when the token cannot be fetched (no network, no project)', async () => {
    nativeStubs().notifications.getExpoPushTokenAsync.mockRejectedValue(new Error('offline'));
    expect(await createNativePush().getToken()).toBeNull();
  });

  it('reads the link of the notification that started the app: `url`, or the older `link`', async () => {
    const { notifications } = nativeStubs();
    notifications.getLastNotificationResponseAsync.mockResolvedValue(
      tapped({ url: 'taxfiller://documents' }),
    );
    expect(await createNativePush().initialLink()).toBe('taxfiller://documents');
    notifications.getLastNotificationResponseAsync.mockResolvedValue(tapped({ link: '/home' }));
    expect(await createNativePush().initialLink()).toBe('/home');
  });

  it('gives null for a start without a notification, an empty link or a link that is no text', async () => {
    const { notifications } = nativeStubs();
    expect(await createNativePush().initialLink()).toBeNull();
    notifications.getLastNotificationResponseAsync.mockResolvedValue(tapped({ url: '' }));
    expect(await createNativePush().initialLink()).toBeNull();
    notifications.getLastNotificationResponseAsync.mockResolvedValue(tapped({ url: 42 }));
    expect(await createNativePush().initialLink()).toBeNull();
    notifications.getLastNotificationResponseAsync.mockRejectedValue(new Error('x'));
    expect(await createNativePush().initialLink()).toBeNull();
  });

  it('hands each tapped link to the listener and stops when asked', () => {
    const { notifications } = nativeStubs();
    const remove = vi.fn();
    const listeners: ((r: unknown) => void)[] = [];
    notifications.addNotificationResponseReceivedListener.mockImplementation((l) => {
      listeners.push(l);
      return { remove };
    });
    const links: string[] = [];
    const stop = createNativePush().onOpen((link) => links.push(link));
    listeners[0]?.(tapped({ url: 'taxfiller://inbox' }));
    listeners[0]?.(tapped({}));
    listeners[0]?.(tapped({ link: '/account' }));
    expect(links).toEqual(['taxfiller://inbox', '/account']);
    stop();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('returns a stop function that does nothing when the module cannot listen', () => {
    nativeStubs().notifications.addNotificationResponseReceivedListener.mockImplementation(() => {
      throw new Error('no_module');
    });
    const stop = createNativePush().onOpen(() => undefined);
    expect(() => stop()).not.toThrow();
  });
});
