// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { resolveLink } from '../src/features/links/model/deepLink';
import { NotificationLinkHandler } from '../src/features/links/components/NotificationLinkHandler';
import type { NotificationsApi } from '../src/features/notifications/api/notificationsApi';
import { NotificationSettingsView } from '../src/features/notifications/components/NotificationSettingsScreen';
import { audiencesOf, changesOf, gridRows } from '../src/features/notifications/model/grid';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { createWebPush } from '../src/platform/web/push';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({ useRouter: () => router, useLocalSearchParams: () => ({}) }));

const channel = (name: string, enabled: boolean) => ({
  channel: name,
  enabled,
  default: enabled,
  source: 'catalogue',
});

const PREFS = {
  locale: 'bg',
  timeZone: 'Europe/Sofia',
  quietHours: { enabled: false },
  notifications: [
    {
      eventKey: 'document.read',
      audience: 'account',
      label: 'Документ е прочетен',
      locked: false,
      channels: [channel('in_app', true), channel('push', true), channel('email', false)],
    },
    {
      eventKey: 'account.verified',
      audience: 'account',
      label: 'Потвърден профил',
      locked: true,
      channels: [channel('in_app', true)],
    },
    {
      eventKey: 'conversation.mention',
      audience: 'member',
      label: 'Споменаване в коментар',
      locked: false,
      channels: [channel('in_app', true), channel('push', true)],
    },
    {
      eventKey: 'portal.message',
      audience: 'contact',
      label: 'Съобщение от счетоводителя',
      locked: false,
      channels: [channel('email', true)],
    },
  ],
} as never;

const device = { id: 'dev-1', platform: 'android', registeredAt: 'x', lastSeenAt: 'x' } as const;

function fakeApi(over: Partial<NotificationsApi> = {}): NotificationsApi {
  return {
    preferences: async () => PREFS,
    updatePreferences: vi.fn(async () => PREFS),
    controls: async () => {
      throw new ApiError(404, 'not_found');
    },
    setUrgentOnly: vi.fn(async (urgentOnly: boolean) => ({ urgentOnly, mutes: [] })),
    mute: vi.fn(async () => ({ urgentOnly: false, mutes: [] })),
    unmute: vi.fn(async () => undefined),
    devices: async () => ({ devices: [] }),
    registerDevice: vi.fn(async () => device),
    removeDevice: vi.fn(async () => undefined),
    ...over,
  };
}

let workspaces: { kind: string }[];
beforeEach(() => {
  workspaces = [];
  router.push.mockReset();
  vi.stubGlobal('fetch', async (url: string) => {
    const path = new URL(url).pathname;
    const body =
      path === '/api/v1/me'
        ? { id: 'u1', roles: ['TAX_USER'], via: 'cookie', csrfToken: 'c', tier: 'personal' }
        : path === '/api/v1/me/firms'
          ? {
              items: workspaces.map((w, i) => ({
                firmId: `f${i}`,
                name: 'F',
                active: false,
                ...w,
              })),
            }
          : {};
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
});
afterEach(() => setFlagOverride('notifications.push', undefined));

const open = (api: NotificationsApi, fake = createFakePlatform()) => {
  renderDom(
    <PlatformProvider adapters={fake}>
      <NotificationSettingsView api={api} onBack={() => undefined} />
    </PlatformProvider>,
  );
  return fake;
};

describe('the grid of notices (O06)', () => {
  it("lists only the keys of the person's own account, with the channels each key allows", async () => {
    open(fakeApi());
    await waitFor(() => screen.getByTestId('notif-document.read'));
    expect(screen.queryByTestId('notif-conversation.mention')).toBeNull();
    expect(screen.queryByTestId('notif-portal.message')).toBeNull();
    expect(screen.getByTestId('notif-document.read-push')).toBeTruthy();
    expect(screen.getByTestId('notif-document.read-email').textContent).toContain('изкл.');
    expect(screen.queryByTestId('notif-account.verified-push')).toBeNull();
    expect(
      (screen.getByTestId('notif-account.verified-in_app') as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('adds the audiences the person belongs to: a firm member, a portal contact', () => {
    expect(audiencesOf([])).toEqual(['account']);
    expect(audiencesOf([{ kind: 'firm' }, { kind: 'portal' }])).toEqual([
      'account',
      'member',
      'contact',
    ]);
    const rows = gridRows(PREFS, ['account', 'member'], {});
    expect(rows.map((r) => r.eventKey)).toEqual([
      'document.read',
      'account.verified',
      'conversation.mention',
    ]);
  });

  it('shows a firm member the firm keys too', async () => {
    workspaces = [{ kind: 'firm' }];
    open(fakeApi());
    await waitFor(() => screen.getByTestId('notif-conversation.mention'));
    expect(screen.queryByTestId('notif-portal.message')).toBeNull();
  });

  it('saves only the switches that changed', async () => {
    const api = fakeApi();
    open(api);
    await waitFor(() => screen.getByTestId('notif-document.read-push'));
    fireEvent.click(screen.getByTestId('notif-document.read-push'));
    fireEvent.click(screen.getByTestId('notif-document.read-email'));
    fireEvent.click(screen.getByTestId('notif-document.read-email')); // back to what is saved
    expect(screen.getByTestId('notif-document.read-push').textContent).toContain('изкл.');
    fireEvent.click(screen.getByTestId('notif-save'));
    await waitFor(() => expect(api.updatePreferences).toHaveBeenCalledTimes(1));
    expect(api.updatePreferences).toHaveBeenCalledWith({
      settings: [{ eventKey: 'document.read', channel: 'push', enabled: false }],
    });
    await waitFor(() => screen.getByTestId('notif-saved'));
  });

  it('sends nothing when nothing changed, and says so when a save fails', async () => {
    const api = fakeApi({
      updatePreferences: vi.fn().mockRejectedValue(new Error('down')),
    });
    open(api);
    await waitFor(() => screen.getByTestId('notif-save'));
    fireEvent.click(screen.getByTestId('notif-save'));
    expect(api.updatePreferences).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('notif-document.read-in_app'));
    fireEvent.click(screen.getByTestId('notif-save'));
    await waitFor(() => screen.getByTestId('notif-save-error'));
  });

  it('changesOf ignores an unknown key', () => {
    expect(changesOf(PREFS, { 'nope|push': true })).toEqual([]);
  });

  it('offers a retry when the settings cannot be read', async () => {
    let fail = true;
    const api = fakeApi({
      preferences: async () => {
        if (fail) throw new Error('down');
        return PREFS;
      },
    });
    open(api);
    await waitFor(() => screen.getByTestId('notif-load-error'));
    fail = false;
    fireEvent.click(screen.getByTestId('notif-retry'));
    await waitFor(() => screen.getByTestId('notif-grid'));
  });
});

describe('push on this phone', () => {
  it('asks for permission only from the tap, then registers the token', async () => {
    setFlagOverride('notifications.push', true);
    const api = fakeApi();
    const fake = open(api);
    await waitFor(() => screen.getByTestId('push-enable'));
    expect(fake.calls).not.toContain('push.requestPermission');
    fireEvent.click(screen.getByTestId('push-enable'));
    await waitFor(() => expect(api.registerDevice).toHaveBeenCalledTimes(1));
    expect(api.registerDevice).toHaveBeenCalledWith({
      token: 'ExponentPushToken[test]',
      platform: 'android',
    });
    expect(fake.calls).toContain('push.requestPermission');
    await waitFor(() => screen.getByTestId('push-disable'));
    fireEvent.click(screen.getByTestId('push-disable'));
    await waitFor(() => expect(api.removeDevice).toHaveBeenCalledWith('dev-1'));
    await waitFor(() => screen.getByTestId('push-enable'));
  });

  it('registers nothing when the phone refuses', async () => {
    setFlagOverride('notifications.push', true);
    const fake = createFakePlatform();
    fake.next.pushPermission = 'denied';
    const api = fakeApi();
    open(api, fake);
    await waitFor(() => screen.getByTestId('push-enable'));
    fireEvent.click(screen.getByTestId('push-enable'));
    await waitFor(() => screen.getByTestId('push-result'));
    expect(screen.getByTestId('push-result').textContent).toContain('не разреши');
    expect(api.registerDevice).not.toHaveBeenCalled();
  });

  it('draws nothing on the web, nor while the flag is off', async () => {
    setFlagOverride('notifications.push', true);
    const web = createFakePlatform();
    open(fakeApi(), { ...web, push: createWebPush() } as never);
    await waitFor(() => screen.getByTestId('notif-grid'));
    expect(screen.queryByTestId('push-section')).toBeNull();
  });

  it('is off by default', async () => {
    open(fakeApi());
    await waitFor(() => screen.getByTestId('notif-grid'));
    expect(screen.queryByTestId('push-section')).toBeNull();
  });
});

describe("links of the notices to a person's own account", () => {
  const ID = 'doc123';
  it('resolves every path the catalogue gives, in each form', () => {
    expect(resolveLink('/account')).toBe('/account');
    expect(resolveLink('taxfiller://account')).toBe('/account');
    expect(resolveLink('/account/notifications')).toBe('/account/notifications');
    expect(resolveLink(`/documents/${ID}/check`)).toBe(`/documents/${ID}/check`);
    expect(resolveLink(`taxfiller://documents/${ID}/check`)).toBe(`/documents/${ID}/check`);
    expect(resolveLink('/approval')).toBe('/approval');
    expect(resolveLink('/delegations')).toBe('/delegations');
    expect(resolveLink('/accountant/clients')).toBe('/accountant/clients');
  });

  it('refuses what it does not know', () => {
    expect(resolveLink('/account/other')).toBeNull();
    expect(resolveLink('/documents/x/other')).toBeNull();
    expect(resolveLink('/documents/../check')).toBeNull();
    expect(resolveLink('/approval/extra')).toBeNull();
    expect(resolveLink('https://evil.example/account')).toBe('/account'); // only the path counts; the host is ignored
  });

  it("opens the screen of a tapped push whose data has the service's `url`", async () => {
    const fake = createFakePlatform();
    fake.next.initialLink = 'taxfiller://documents/doc123/check';
    renderDom(
      <PlatformProvider adapters={fake}>
        <NotificationLinkHandler ready={true} />
      </PlatformProvider>,
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/documents/doc123/check'));
    fake.pushListeners[0]?.('taxfiller://approval');
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/approval');
    });
  });
});

const DIGEST_PREFS = {
  ...(PREFS as object),
  digest: { available: true, enabled: false },
  notifications: [
    {
      eventKey: 'document.read',
      audience: 'account',
      label: 'Документ е прочетен',
      locked: false,
      channels: [
        channel('in_app', true),
        channel('email', true),
        { channel: 'sms', enabled: false, default: false, source: 'firm' },
        channel('viber', false),
      ],
    },
  ],
} as never;

const MUTE_ID = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

describe('quiet hours, the daily digest, urgent only and mutes (AF20)', () => {
  it('shows SMS and Viber only for a key that allows them, each cell named with its row', async () => {
    open(fakeApi({ preferences: async () => DIGEST_PREFS }));
    await waitFor(() => screen.getByTestId('notif-document.read-sms'));
    expect(screen.getByTestId('notif-document.read-viber')).toBeTruthy();
    expect(screen.getByTestId('notif-document.read-sms').getAttribute('aria-label')).toBe(
      'Документ е прочетен, По СМС: изкл.',
    );
  });

  it('sends quiet hours and the digest hour with the switches, only when changed', async () => {
    const api = fakeApi({ preferences: async () => DIGEST_PREFS });
    open(api);
    await waitFor(() => screen.getByTestId('notif-quiet-toggle'));
    expect(screen.queryByTestId('notif-digest-hour-8')).toBeNull();
    fireEvent.click(screen.getByTestId('notif-quiet-toggle'));
    fireEvent.change(screen.getByTestId('notif-quiet-start'), { target: { value: '25:00' } });
    fireEvent.click(screen.getByTestId('notif-save'));
    await waitFor(() => screen.getByTestId('notif-save-invalid'));
    expect(api.updatePreferences).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('notif-quiet-start'), { target: { value: '22:00' } });
    fireEvent.click(screen.getByTestId('notif-digest-toggle'));
    fireEvent.click(screen.getByTestId('notif-digest-hour-12'));
    fireEvent.click(screen.getByTestId('notif-save'));
    await waitFor(() => expect(api.updatePreferences).toHaveBeenCalledTimes(1));
    expect(api.updatePreferences).toHaveBeenCalledWith({
      quietHours: { enabled: true, start: '22:00', end: '07:00' },
      digest: { enabled: true, hour: 12 },
    });
  });

  it('leaves the digest out while the service says it is not available', async () => {
    open(
      fakeApi({
        preferences: async () =>
          ({ ...(DIGEST_PREFS as object), digest: { available: false, enabled: false } }) as never,
      }),
    );
    await waitFor(() => screen.getByTestId('notif-quiet-toggle'));
    expect(screen.queryByTestId('notif-digest')).toBeNull();
  });

  it('switches urgent only and ends a mute; a person without a firm has neither', async () => {
    const mutes = [{ kind: 'client' as const, sourceId: MUTE_ID, until: '2026-12-30T10:00:00Z' }];
    const api = fakeApi({
      controls: async () => ({ urgentOnly: false, mutes }),
      setUrgentOnly: vi.fn(async (urgentOnly: boolean) => ({ urgentOnly, mutes })),
    });
    open(api);
    await waitFor(() => screen.getByTestId('notif-urgent-only'));
    expect(screen.getByTestId(`notif-mute-${MUTE_ID}`).textContent).toContain('Клиент 1c2d3e4f');
    expect(screen.getByTestId(`notif-mute-${MUTE_ID}`).textContent).toContain('2026-12-30');
    fireEvent.click(screen.getByTestId('notif-urgent-only'));
    await waitFor(() => expect(api.setUrgentOnly).toHaveBeenCalledWith(true));
    await waitFor(() =>
      expect(screen.getByTestId('notif-urgent-only').textContent).toContain('включено'),
    );
    fireEvent.click(screen.getByTestId(`notif-unmute-${MUTE_ID}`));
    await waitFor(() => expect(api.unmute).toHaveBeenCalledWith('client', MUTE_ID));
  });

  it('hides the controls without a firm and offers a retry when they fail', async () => {
    open(fakeApi());
    await waitFor(() => screen.getByTestId('notif-grid'));
    expect(screen.queryByTestId('notif-controls')).toBeNull();
  });

  it('offers a retry when the controls cannot be read', async () => {
    let fail = true;
    const api = fakeApi({
      controls: async () => {
        if (fail) throw new ApiError(502, 'upstream_unavailable');
        return { urgentOnly: false, mutes: [] };
      },
    });
    open(api);
    await waitFor(() => screen.getByTestId('notif-controls-error'));
    fail = false;
    fireEvent.click(screen.getByTestId('notif-controls-retry'));
    await waitFor(() => screen.getByTestId('notif-mutes-empty'));
  });
});
