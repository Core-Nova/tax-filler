// @vitest-environment jsdom
import { fireEvent, screen as dom, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { PortalMoreScreen } from '../src/features/portal/components/PortalMoreScreen';
import { DEVICE_ID_KEY } from '../src/features/push/pushRegistration';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { createWebPush } from '../src/platform/web/push';
import { renderDom } from './dom';

/** AF15: a portal client turns on push on the phone from the portal's More page; the token goes to the BFF. */
vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
}));

const sent: { url: string; method: string; body: string }[] = [];

beforeEach(() => {
  sent.length = 0;
  setFlagOverride('notifications.push', true);
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const body = typeof init.body === 'string' ? init.body : '';
    sent.push({ url, method: init.method ?? 'GET', body });
    if (url.endsWith('/api/v1/notifications/devices') && init.method === 'POST') {
      const device = { id: 'dev-9', platform: 'android', registeredAt: 'x', lastSeenAt: 'x' };
      return Promise.resolve(
        new Response(JSON.stringify(device), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
      );
    }
    return Promise.resolve(new Response('{}', { status: 401 }));
  });
});
afterEach(() => {
  setFlagOverride('notifications.push', undefined);
  vi.unstubAllGlobals();
});

const mount = (fake = createFakePlatform()) => {
  renderDom(
    <PlatformProvider adapters={fake}>
      <PortalMoreScreen />
    </PlatformProvider>,
  );
  return fake;
};

describe('push on the portal More page', () => {
  it('asks for permission only on the tap and registers this phone', async () => {
    const fake = mount();
    await waitFor(() => dom.getByTestId('push-enable'));
    expect(fake.calls).not.toContain('push.requestPermission');
    fireEvent.click(dom.getByTestId('push-enable'));
    await waitFor(() => {
      expect(fake.stored.get(DEVICE_ID_KEY)).toBe('dev-9');
    });
    const registration = sent.find((r) => r.method === 'POST' && r.url.endsWith('/devices'));
    expect(JSON.parse(registration?.body ?? '{}')).toEqual({
      token: 'ExponentPushToken[test]',
      platform: 'android',
    });
  });

  it('draws nothing where there is no push (the web) or while the flag is off', () => {
    const web = { ...createFakePlatform(), push: createWebPush() };
    mount(web);
    expect(dom.queryByTestId('push-section')).toBeNull();
    setFlagOverride('notifications.push', false);
    mount();
    expect(dom.queryByTestId('push-section')).toBeNull();
  });
});
