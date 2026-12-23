// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { Appearance, Platform } from 'react-native';
import { AccountView } from '../src/features/account/components/AccountView';
import { CookieConsent } from '../src/features/cookieConsent/components/CookieConsent';
import { LegalFooter } from '../src/features/legal/components/LegalFooter';
import { CookieSettingsSection } from '../src/features/cookieConsent/components/CookieSettingsSection';
import {
  CONSENT_POLICY_VERSION,
  CONSENT_PURPOSES,
  CONSENT_STORAGE_KEY,
  type ConsentRecord,
  allows,
  applicablePurposes,
  buildRecord,
  parseConsent,
} from '../src/features/cookieConsent/model/consent';
import { isAllowed, resetConsent } from '../src/features/cookieConsent/model/consentStore';
import { setFlagOverride } from '../src/features/flags/useFlag';
import { createMemoryStore } from '../src/platform/keyValueStore';
import { messages } from '../src/i18n/messages';
import { renderDom } from './dom';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock('expo-router', () => ({
  useNavigation: () => router,
  useRouter: () => router,
  useLocalSearchParams: () => ({}),
}));

const NOW = new Date('2026-12-18T10:00:00.000Z');
const clock = () => NOW;
const bg = messages.bg;

/** A memory store that remembers every call, so a test can say "nothing was read or written". */
function spyStore(initial?: string) {
  const inner = createMemoryStore();
  const calls: string[] = [];
  if (initial !== undefined) void inner.set(CONSENT_STORAGE_KEY, initial);
  return {
    calls,
    store: {
      get: (k: string) => (calls.push('get'), inner.get(k)),
      set: (k: string, v: string) => (calls.push('set'), inner.set(k, v)),
      remove: (k: string) => (calls.push('remove'), inner.remove(k)),
    },
    stored: async () => parseConsent(await inner.get(CONSENT_STORAGE_KEY)),
  };
}

const record = (over: Partial<ConsentRecord> = {}): string =>
  JSON.stringify({
    version: CONSENT_POLICY_VERSION,
    decidedAt: '2026-12-01T08:00:00.000Z',
    purposes: { analytics: true },
    ...over,
  });

async function mount(initial?: string, ui?: (s: ReturnType<typeof spyStore>) => ReactElement) {
  const s = spyStore(initial);
  renderDom(
    ui ? (
      ui(s)
    ) : (
      <>
        <CookieConsent store={s.store} clock={clock} />
        <LegalFooter />
      </>
    ),
  );
  return s;
}

const click = (id: string) => act(async () => void fireEvent.click(screen.getByTestId(id)));

beforeEach(() => {
  resetConsent();
  setFlagOverride('cookies.consent_banner', true);
});
afterEach(() => {
  cleanup();
  setFlagOverride('cookies.consent_banner', undefined);
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  resetConsent();
});

describe('flag off', () => {
  it('renders nothing, reads and stores nothing, and allows nothing', async () => {
    setFlagOverride('cookies.consent_banner', false);
    const s = await mount(record());
    await act(async () => undefined);
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(screen.queryByTestId('cookie-footer-link')).toBeNull();
    expect(screen.queryByTestId('cookie-section')).toBeNull();
    expect(s.calls).toEqual([]);
    expect(isAllowed('analytics')).toBe(false);
  });
});

describe('first visit', () => {
  it('shows Accept and Decline with the same variant, a quieter Settings, and nothing pre-ticked', async () => {
    await mount();
    await screen.findByTestId('cookie-banner');
    const accept = screen.getByTestId('cookie-accept');
    const decline = screen.getByTestId('cookie-decline');
    expect(accept.textContent).toBe('Приеми');
    expect(decline.textContent).toBe('Откажи');
    expect(accept.getAttribute('data-variant')).toBe(decline.getAttribute('data-variant'));
    expect(screen.getByTestId('cookie-open-settings').getAttribute('data-variant')).toBe(
      'tertiary',
    );
    expect(screen.getByTestId('cookie-banner').getAttribute('role')).toBe('region');
    await click('cookie-open-settings');
    expect(screen.getByTestId('cookie-necessary').textContent).toContain(
      bg['cookies.necessary.state'],
    );
    expect(screen.getByTestId('cookie-necessary').querySelector('[role=switch]')).toBeNull();
    for (const purpose of CONSENT_PURPOSES) {
      expect(screen.getByTestId(`cookie-purpose-${purpose}`).getAttribute('aria-checked')).toBe(
        'false',
      );
    }
  });

  it('links to the cookie notice page', async () => {
    await mount();
    await screen.findByTestId('cookie-banner');
    await click('cookie-notice-link');
    expect(router.push).toHaveBeenCalledWith('/legal/cookies');
  });

  it('Accept stores the record with the clock time and hides the banner', async () => {
    const s = await mount();
    await screen.findByTestId('cookie-banner');
    await click('cookie-accept');
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(await s.stored()).toEqual({
      version: CONSENT_POLICY_VERSION,
      decidedAt: NOW.toISOString(),
      purposes: { analytics: true },
    });
    expect(isAllowed('analytics')).toBe(true);
  });

  it('Decline is one press and stores a refusal', async () => {
    const s = await mount();
    await screen.findByTestId('cookie-banner');
    await click('cookie-decline');
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect((await s.stored())?.purposes).toEqual({ analytics: false });
    expect(isAllowed('analytics')).toBe(false);
  });

  it('saves the per-purpose choice from the settings, and Back returns to the banner', async () => {
    const s = await mount();
    await screen.findByTestId('cookie-banner');
    await click('cookie-open-settings');
    await click('cookie-back');
    expect(screen.getByTestId('cookie-banner')).toBeTruthy();
    await click('cookie-open-settings');
    await click('cookie-purpose-analytics');
    expect(screen.getByTestId('cookie-purpose-analytics').getAttribute('aria-checked')).toBe(
      'true',
    );
    await click('cookie-save');
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(await s.stored()).toMatchObject({
      decidedAt: NOW.toISOString(),
      purposes: { analytics: true },
    });
  });
});

describe('a stored decision', () => {
  it('shows no banner', async () => {
    const s = await mount(record());
    await waitFor(() => expect(s.calls).toContain('get'));
    await act(async () => undefined);
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(isAllowed('analytics')).toBe(true);
  });

  it('asks again when the policy version changed, and allows nothing meanwhile', async () => {
    await mount(record({ version: CONSENT_POLICY_VERSION - 1 }));
    await screen.findByTestId('cookie-banner');
    expect(isAllowed('analytics')).toBe(false);
  });

  it('ignores a damaged record', async () => {
    await mount('{"version":"x"');
    await screen.findByTestId('cookie-banner');
  });

  it('the footer link reopens the settings with the stored choice, and withdrawal is stored', async () => {
    const s = await mount(record());
    await act(async () => undefined);
    await click('cookie-footer-link');
    expect(screen.getByTestId('cookie-purpose-analytics').getAttribute('aria-checked')).toBe(
      'true',
    );
    await click('cookie-purpose-analytics');
    await click('cookie-save');
    expect((await s.stored())?.purposes).toEqual({ analytics: false });
    expect(isAllowed('analytics')).toBe(false);
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(document.activeElement?.id).toBe('cookie-settings-link');
  });

  it('the Account row reopens the settings', async () => {
    await mount(record(), (s) => (
      <>
        <CookieConsent store={s.store} clock={clock} />
        <AccountView {...accountProps} />
      </>
    ));
    await act(async () => undefined);
    await click('cookie-account-open');
    expect(screen.getByTestId('cookie-settings')).toBeTruthy();
  });
});

describe('phones', () => {
  it('have no cookies: nothing is shown, no link, nothing is read', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    Object.assign(Appearance, { setColorScheme: () => undefined }); // the theme provider calls it on phones
    const s = await mount(undefined, (x) => (
      <>
        <CookieConsent store={x.store} clock={clock} />
        <LegalFooter />
        <CookieSettingsSection />
      </>
    ));
    await act(async () => undefined);
    expect(screen.queryByTestId('cookie-consent')).toBeNull();
    expect(screen.queryByTestId('cookie-footer-link')).toBeNull();
    expect(screen.queryByTestId('cookie-section')).toBeNull();
    expect(s.calls).toEqual([]);
    expect(applicablePurposes(false)).toEqual([]);
  });
});

describe('the consent model', () => {
  const current = buildRecord({ analytics: true }, clock);
  it('isAllowed truth table: no record, refusal, grant, old version, damaged', () => {
    expect(allows(null, 'analytics')).toBe(false);
    expect(allows(buildRecord({ analytics: false }, clock), 'analytics')).toBe(false);
    expect(allows(current, 'analytics')).toBe(true);
    expect(allows({ ...current, version: CONSENT_POLICY_VERSION + 1 }, 'analytics')).toBe(false);
    expect(allows(parseConsent('nonsense'), 'analytics')).toBe(false);
    expect(isAllowed('analytics')).toBe(false); // nothing stored in the app state
  });

  it('parses a record, treats a missing purpose as no, and drops unknown ones', () => {
    expect(parseConsent(JSON.stringify(current))).toEqual(current);
    expect(parseConsent(record({ purposes: {} as never }))?.purposes).toEqual({ analytics: false });
    expect(
      parseConsent(record({ purposes: { analytics: 'yes' } as never }))?.purposes.analytics,
    ).toBe(false);
    expect(parseConsent(record({ decidedAt: 'not a date' }))).toBeNull();
    expect(parseConsent(null)).toBeNull();
    expect(Object.keys(current).sort()).toEqual(['decidedAt', 'purposes', 'version']); // no identifier
  });

  it('has Bulgarian and English text for every purpose', () => {
    for (const purpose of CONSENT_PURPOSES) {
      for (const lang of ['bg', 'en'] as const) {
        expect(messages[lang]).toHaveProperty(`cookies.purpose.${purpose}.title`);
        expect(messages[lang]).toHaveProperty(`cookies.purpose.${purpose}.body`);
      }
    }
  });
});

const accountProps = {
  sessions: {
    state: { status: 'ready', rows: [] },
    busy: null,
    error: undefined,
    onSignOut: () => undefined,
    onSignOutAll: () => undefined,
    onRetry: () => undefined,
  },
  signIn: { state: { status: 'hidden' } },
  notice: { value: undefined, onDismiss: () => undefined },
  data: { state: { status: 'idle' }, onStart: () => undefined },
  consents: { state: { status: 'hidden' } },
  deletion: { step: 'closed', password: '', onOpen: () => undefined },
  onHome: () => undefined,
  onDataAccess: () => undefined,
} as unknown as Parameters<typeof AccountView>[0];
