import type { Push } from '../types';

/** The browser gets live updates over the event stream; Expo push is a phone feature, so nothing here does anything. */
export function createWebPush(): Push {
  return {
    available: false,
    platform: 'web',
    requestPermission: () => Promise.resolve('unavailable'),
    getToken: () => Promise.resolve(null),
    initialLink: () => Promise.resolve(null),
    onOpen: () => () => undefined,
  };
}
