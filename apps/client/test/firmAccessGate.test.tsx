// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/client';
import { FirmShell } from '../src/features/firm/components/FirmShell';
import { useFirmAccess } from '../src/features/firm/hooks/useFirmAccess';
import { PlatformProvider } from '../src/platform';
import { createFakePlatform } from '../src/platform/testing';
import { renderDom } from './dom';
import { fakeApi, me } from './firmFixtures';

const router = vi.hoisted(() => ({
  redirects: [] as string[],
  api: undefined as ReturnType<typeof fakeApi> | undefined,
}));
vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    router.redirects.push(href);
    return null;
  },
  Tabs: Object.assign(() => null, { Screen: () => null }),
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), navigate: vi.fn() }),
  usePathname: () => '/firm/settings',
  useGlobalSearchParams: () => ({}),
  useLocalSearchParams: () => ({}),
}));
vi.mock('../src/features/firm/hooks/FirmProvider', async (orig) => ({
  ...(await orig<object>()),
  useHttpFirmApi: () => router.api,
}));

const refused = (status: number) => new ApiError(status, 'x');

function Probe({ api }: { api: ReturnType<typeof fakeApi> }) {
  const access = useFirmAccess(api);
  return createElement('span', { 'data-testid': 'status' }, access.status);
}

function renderShell() {
  return renderDom(
    <PlatformProvider adapters={createFakePlatform()}>
      <FirmShell />
    </PlatformProvider>,
  );
}

async function settle() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000);
  });
}

describe('firm access gate: a deep link is not lost to a transient answer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    router.redirects = [];
  });
  afterEach(() => vi.useRealTimers());

  it.each([401, 408, 425, 429])(
    '%i first, then member: no redirect to the taxpayer app',
    async (status) => {
      const meCall = vi.fn().mockRejectedValueOnce(refused(status)).mockResolvedValue(me());
      router.api = fakeApi({ me: meCall });
      renderShell();
      expect(screen.queryByTestId('firm-retry')).toBeNull();
      await settle();
      expect(meCall).toHaveBeenCalledTimes(2);
      expect(router.redirects).toEqual([]);
    },
  );

  it('a 401 that stays shows "try again" and never redirects', async () => {
    router.api = fakeApi({ me: vi.fn().mockRejectedValue(refused(401)) });
    renderShell();
    await settle();
    expect(screen.getByTestId('firm-retry')).toBeTruthy();
    expect(router.redirects).toEqual([]);
  });

  it.each([403, 404])('%i means no firm access: goes to the taxpayer app', async (status) => {
    router.api = fakeApi({ me: vi.fn().mockRejectedValue(refused(status)) });
    renderShell();
    await settle();
    expect(router.redirects).toEqual(['/']);
  });

  it('is loading before the first answer, not none', () => {
    const api = fakeApi({ me: () => new Promise(() => undefined) });
    renderDom(createElement(Probe, { api }));
    expect(screen.getByTestId('status').textContent).toBe('loading');
  });
});
