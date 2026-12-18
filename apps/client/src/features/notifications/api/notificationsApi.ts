import type {
  AccountNotificationControls,
  AccountNotificationDevice,
  AccountNotificationDevices,
  AccountNotificationPreferences,
  AccountNotificationPreferencesUpdate,
} from '@taxfiller/api-types';
import type { Api } from '../../../api/client';
import { newIdempotencyKey } from '../../../api/retryPolicy';

const BASE = '/api/v1/notifications';

/** What the notification settings screen and the push registration need from the BFF (any signed-in person, no firm). */
export interface NotificationsApi {
  preferences(): Promise<AccountNotificationPreferences>;
  updatePreferences(
    body: AccountNotificationPreferencesUpdate,
  ): Promise<AccountNotificationPreferences>;
  /** "Urgent only" and mutes in the active firm; 404 for a person with no firm. */
  controls(): Promise<AccountNotificationControls>;
  setUrgentOnly(enabled: boolean): Promise<AccountNotificationControls>;
  /** Mutes a client group or a conversation by id (ids only; `until` ISO, optional). */
  mute(body: {
    kind: 'client' | 'thread';
    sourceId: string;
    until?: string;
  }): Promise<AccountNotificationControls>;
  unmute(kind: 'client' | 'thread', sourceId: string): Promise<void>;
  devices(): Promise<AccountNotificationDevices>;
  /** Registers this phone's Expo push token; the answer carries the device id kept for sign-out. */
  registerDevice(body: {
    token: string;
    platform: 'ios' | 'android' | 'web';
  }): Promise<AccountNotificationDevice>;
  removeDevice(id: string): Promise<void>;
}

export class HttpNotificationsApi implements NotificationsApi {
  constructor(
    private readonly api: Api,
    private readonly language: () => string,
  ) {}

  preferences() {
    return this.api.request<AccountNotificationPreferences>(
      'GET',
      `${BASE}/preferences`,
      undefined,
      { language: this.language() },
    );
  }

  updatePreferences(body: AccountNotificationPreferencesUpdate) {
    return this.api.request<AccountNotificationPreferences>('PUT', `${BASE}/preferences`, body, {
      language: this.language(),
    });
  }

  controls() {
    return this.api.request<AccountNotificationControls>('GET', `${BASE}/controls`, undefined, {
      language: this.language(),
    });
  }

  setUrgentOnly(enabled: boolean) {
    return this.api.request<AccountNotificationControls>(
      'PUT',
      `${BASE}/controls/urgent-only`,
      { enabled },
      { language: this.language() },
    );
  }

  mute(body: { kind: 'client' | 'thread'; sourceId: string; until?: string }) {
    return this.api.request<AccountNotificationControls>('PUT', `${BASE}/controls/mutes`, body, {
      language: this.language(),
    });
  }

  unmute(kind: 'client' | 'thread', sourceId: string) {
    return this.api.request<void>(
      'DELETE',
      `${BASE}/controls/mutes/${kind}/${encodeURIComponent(sourceId)}`,
      undefined,
      { language: this.language() },
    );
  }

  devices() {
    return this.api.request<AccountNotificationDevices>('GET', `${BASE}/devices`, undefined, {
      language: this.language(),
    });
  }

  registerDevice(body: { token: string; platform: 'ios' | 'android' | 'web' }) {
    return this.api.request<AccountNotificationDevice>('POST', `${BASE}/devices`, body, {
      idempotencyKey: newIdempotencyKey(),
      language: this.language(),
    });
  }

  removeDevice(id: string) {
    return this.api.request<void>(
      'DELETE',
      `${BASE}/devices/${encodeURIComponent(id)}`,
      undefined,
      { language: this.language() },
    );
  }
}
