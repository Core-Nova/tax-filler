import { Platform } from 'react-native';
import type { Push, PushPermission } from '../types';

interface Content {
  /** notification-service sends `url` (a `taxfiller://` deep link); `link` is the older name. */
  data?: { url?: unknown; link?: unknown };
}
interface Response {
  notification: { request: { content: Content } };
}
interface NotificationsModule {
  getPermissionsAsync(): Promise<{ status: string }>;
  requestPermissionsAsync(): Promise<{ status: string }>;
  getExpoPushTokenAsync(options?: { projectId?: string }): Promise<{ data: string }>;
  getLastNotificationResponseAsync(): Promise<Response | null>;
  addNotificationResponseReceivedListener(listener: (r: Response) => void): { remove(): void };
}

// Loaded on first use, so a build without the native module (a web bundle, a test) still starts: every call lands in
// `quietly` and the adapter reports "unavailable".
function notifications(): NotificationsModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as NotificationsModule;
}

/** The EAS project the Expo push token belongs to (`extra.eas.projectId` in the app config); none in a local run. */
function easProjectId(): string | undefined {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const constants = require('expo-constants').default as {
    expoConfig?: { extra?: { eas?: { projectId?: unknown } } };
  };
  const id = constants.expoConfig?.extra?.eas?.projectId;
  return typeof id === 'string' && id.length > 0 ? id : undefined;
}

async function quietly<T>(run: () => Promise<T>, otherwise: T): Promise<T> {
  try {
    return await run();
  } catch {
    return otherwise;
  }
}

function linkOf(response: Response | null): string | null {
  const data = response?.notification.request.content.data;
  const link = data?.url ?? data?.link;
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
        const projectId = easProjectId();
        return (await mod.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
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
