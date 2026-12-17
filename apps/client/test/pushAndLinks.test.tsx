// @vitest-environment jsdom
import { fireEvent, waitFor } from '@testing-library/react';
import * as dom from '@testing-library/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { NotificationsScreen } from '../src/features/firm/components/NotificationsScreen';
import { NotificationLinkHandler } from '../src/features/links/components/NotificationLinkHandler';
import { redirectSystemPath } from '../src/app/+native-intent';
import { DEVICE_ID_KEY, disablePush, enablePush } from '../src/features/push/pushRegistration';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { createWebPush } from '../src/platform/web/push';
import { renderDom } from './dom';
import { fakeApi, renderFirm } from './firmFixtures';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }));
vi.mock('expo-router', () => ({
  useRouter: () => router,
  useFocusEffect: () => undefined,
}));

beforeEach(() => {
  router.push.mockReset();
  setFlagOverride('notifications.push', true);
});
afterEach(() => setFlagOverride('notifications.push', undefined));

const device = { id: 'dev-1', platform: 'android', registeredAt: 'x', lastSeenAt: 'x' } as const;

const api = (over: object) =>
  fakeApi({
    preferences: async () =>
      ({
        locale: 'bg',
        timeZone: 'Europe/Sofia',
        notifications: [],
        quietHours: { enabled: false },
      }) as never,
    devices: async () => ({ devices: [] }),
    inbox: async () => ({ items: [] }),
    ...over,
  });

const mount = (fake = createFakePlatform()) => {
  renderDom(
    <PlatformProvider adapters={fake}>
      <NotificationLinkHandler ready={true} />
    </PlatformProvider>,
  );
  return fake;
};

describe('push registration', () => {
  it('asks for permission, registers the token and keeps the device id', async () => {
    const fake = createFakePlatform();
    const registerDevice = vi.fn(async () => device);
    const result = await enablePush(fake.push, fake.secureStorage, { registerDevice });
    expect(result).toBe('enabled');
    expect(fake.calls).toContain('push.requestPermission');
    expect(registerDevice).toHaveBeenCalledWith({
      token: 'ExponentPushToken[test]',
      platform: 'android',
    });
    expect(fake.stored.get(DEVICE_ID_KEY)).toBe('dev-1');
  });

  it('registers nothing when permission is refused or push is unavailable', async () => {
    const fake = createFakePlatform();
    const registerDevice = vi.fn(async () => device);
    fake.next.pushPermission = 'denied';
    expect(await enablePush(fake.push, fake.secureStorage, { registerDevice })).toBe('denied');
    expect(await enablePush(createWebPush(), fake.secureStorage, { registerDevice })).toBe(
      'unavailable',
    );
    expect(registerDevice).not.toHaveBeenCalled();
    expect(fake.stored.has(DEVICE_ID_KEY)).toBe(false);
  });

  it('reports a failed registration without keeping an id', async () => {
    const fake = createFakePlatform();
    const registerDevice = vi.fn().mockRejectedValue(new Error('down'));
    expect(await enablePush(fake.push, fake.secureStorage, { registerDevice })).toBe('failed');
    expect(fake.stored.has(DEVICE_ID_KEY)).toBe(false);
  });

  it('removes the registration on sign-out, and drops the id even when the call fails', async () => {
    const fake = createFakePlatform();
    fake.stored.set(DEVICE_ID_KEY, 'dev-1');
    const removeDevice = vi.fn(async () => undefined);
    expect(await disablePush(fake.secureStorage, { removeDevice })).toBe(true);
    expect(removeDevice).toHaveBeenCalledWith('dev-1');
    expect(fake.stored.has(DEVICE_ID_KEY)).toBe(false);

    fake.stored.set(DEVICE_ID_KEY, 'dev-2');
    const failing = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await disablePush(fake.secureStorage, { removeDevice: failing })).toBe(false);
    expect(fake.stored.has(DEVICE_ID_KEY)).toBe(false);
  });

  it('does nothing on sign-out when no device was registered', async () => {
    const fake = createFakePlatform();
    const removeDevice = vi.fn();
    expect(await disablePush(fake.secureStorage, { removeDevice })).toBe(true);
    expect(removeDevice).not.toHaveBeenCalled();
  });
});

describe('push on the notification settings screen', () => {
  it('shows no prompt until the button is tapped, then registers', async () => {
    const fake = createFakePlatform();
    const registerDevice = vi.fn(async () => device);
    renderFirm(<NotificationsScreen />, api({ registerDevice }), undefined, fake);
    await waitFor(() => dom.screen.getByTestId('push-enable'));
    expect(fake.calls).not.toContain('push.requestPermission');
    expect(registerDevice).not.toHaveBeenCalled();
    fireEvent.click(dom.screen.getByTestId('push-enable'));
    await waitFor(() => expect(registerDevice).toHaveBeenCalledTimes(1));
    await waitFor(() => dom.screen.getByTestId('push-result'));
    expect(fake.calls).toContain('push.requestPermission');
  });

  it('says so when the permission is refused', async () => {
    const fake = createFakePlatform();
    fake.next.pushPermission = 'denied';
    const registerDevice = vi.fn(async () => device);
    renderFirm(<NotificationsScreen />, api({ registerDevice }), undefined, fake);
    await waitFor(() => dom.screen.getByTestId('push-enable'));
    fireEvent.click(dom.screen.getByTestId('push-enable'));
    await waitFor(() => dom.screen.getByTestId('push-result'));
    expect(registerDevice).not.toHaveBeenCalled();
  });
});

describe('notification links', () => {
  it('opens the notification that started the app', async () => {
    const fake = createFakePlatform();
    fake.next.initialLink = '/firm/jobs/abc123';
    mount(fake);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/firm/record/jobs/abc123'));
  });

  it('opens a notification tapped while the app runs, and ignores unknown links', async () => {
    const fake = mount();
    await waitFor(() => expect(fake.pushListeners.length).toBe(1));
    fake.pushListeners[0]?.('taxfiller://portal/invoices/inv9');
    expect(router.push).toHaveBeenCalledWith('/portal/invoices/inv9');
    router.push.mockReset();
    fake.pushListeners[0]?.('https://elsewhere.test/steal');
    fake.pushListeners[0]?.('javascript:alert(1)');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('waits for the navigator and stops listening when unmounted', async () => {
    const fake = createFakePlatform();
    const view = renderDom(
      <PlatformProvider adapters={fake}>
        <NotificationLinkHandler ready={false} />
      </PlatformProvider>,
    );
    expect(fake.pushListeners.length).toBe(0);
    view.rerender(
      <PlatformProvider adapters={fake}>
        <NotificationLinkHandler ready={true} />
      </PlatformProvider>,
    );
    view.unmount();
    expect(fake.pushListeners.length).toBe(0);
  });
});

describe('system link redirect (expo-router)', () => {
  it('rewrites known addresses and passes others through', () => {
    expect(redirectSystemPath({ path: 'taxfiller://firm/jobs/j1', initial: true })).toBe(
      '/firm/record/jobs/j1',
    );
    expect(
      redirectSystemPath({
        path: 'taxfiller://accountant/invitations/accept?code=abcdef12',
        initial: false,
      }),
    ).toBe('/accountant/invitations/accept?code=abcdef12');
    expect(redirectSystemPath({ path: '/some/other', initial: false })).toBe('/some/other');
  });
});
