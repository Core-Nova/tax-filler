import type { Api } from '../../api/client';
import { createDefaultAdapters } from '../../platform/defaultAdapters';
import { HttpNotificationsApi } from '../notifications/api/notificationsApi';
import { disablePush } from './pushRegistration';

/**
 * Called by sign-out while the session is still valid: removes this phone from the notification
 * devices so a signed-out phone gets no notices. Never throws; the web has nothing stored.
 */
export async function unregisterThisDevice(api: Api): Promise<void> {
  try {
    await disablePush(
      createDefaultAdapters().secureStorage,
      new HttpNotificationsApi(api, () => 'en'),
    );
  } catch {
    // signing out matters more than the registration; the id may remain and the service expires dead tokens
  }
}
