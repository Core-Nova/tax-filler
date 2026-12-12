import { Platform } from 'react-native';
import type { Push, PushPermission } from '../types';

interface Content {
  data?: { link?: unknown };
}
interface Response {
  notification: { request: { content: Content } };
}
interface NotificationsModule {
  getPermissionsAsync(): Promise<{ status: string }>;
  requestPermissionsAsync(): Promise<{ status: string }>;
  getExpoPushTokenAsync(): Promise<{ data: string }>;
  getLastNotificationResponseAsync(): Promise<Response | null>;
  addNotificationResponseReceivedListener(listener: (r: Response) => void): { remove(): void };
}

// Loaded on first use. expo-notifications is not installed yet (it needs the network); until it is,
// every call lands in `quietly` and the adapter reports "unavailable", so the app still starts.
function notifications(): NotificationsModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as NotificationsModule;
}

async function quietly<T>(run: () => Promise<T>, otherwise: T): Promise<T> {
  try {
    return await run();
  } catch {
    return otherwise;
  }
}

function linkOf(response: Response | null): string | null {
  const link = response?.notification.request.content.data?.link;
  return typeof link === 'string' && link.length > 0 ? link : null;
}

const toPermission = (status: string): PushPermission =>
  status === 'granted' ? 'granted' : 'denied';

/** Expo push through expo-notifications. */
export function createNativePush(): Push {
  return {
    available: true,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    requestPermission: () =>
      quietly<PushPermission>(
        async () => toPermission((await notifications().requestPermissionsAsync()).status),
        'unavailable',
      ),
    getToken: () =>
      quietly(async () => {
        const mod = notifications();
        if ((await mod.getPermissionsAsync()).status !== 'granted') return null;
        return (await mod.getExpoPushTokenAsync()).data;
      }, null),
    initialLink: () =>
      quietly(async () => linkOf(await notifications().getLastNotificationResponseAsync()), null),
    onOpen: (listener) => {
      try {
        const sub = notifications().addNotificationResponseReceivedListener((r) => {
          const link = linkOf(r);
          if (link) listener(link);
        });
        return () => sub.remove();
      } catch {
        return () => undefined;
      }
    },
  };
}
