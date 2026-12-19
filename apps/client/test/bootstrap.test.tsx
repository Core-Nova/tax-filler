// @vitest-environment jsdom
// The entry gates read the one bootstrap answer (GQ06): signing in is one call, the gates and the flags ask nothing more.
import { cleanup, render, screen as dom, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirmEntry } from '../src/features/firm/components/FirmEntry';
import { flagValue, setRemoteFlags } from '../src/features/flags/model/flagStore';
import { PortalEntry } from '../src/features/portal/components/PortalEntry';
import { Providers, useAuth } from '../src/providers';
import { me as firmMe } from './firmFixtures';

vi.mock('expo-router', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) =>
    createElement('div', { 'data-testid': 'redirect', 'data-href': href }),
}));

const PERSON = '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4e';
const person = { id: PERSON, roles: ['TAX_USER'], tier: 'personal', via: 'cookie', csrfToken: 'c' };
const taxpayer = {
  me: { status: 'ok', value: person },
  flags: { status: 'ok', value: { flags: { 'documents.qr_handoff': true }, revision: 4 } },
  firm: { status: 'none' },
  portal: { status: 'none' },
};

let calls: string[] = [];
type Routes = Record<string, { status: number; body?: unknown }>;

/** Answers by path; everything else is a 401 (as the BFF answers a person who is not signed in). */
function serve(routes: Routes) {
  calls = [];
  vi.stubGlobal('fetch', (url: string) => {
    const path = new URL(url).pathname;
    calls.push(path);
    const r = routes[path] ?? { status: 401, body: {} };
    return Promise.resolve(new Response(JSON.stringify(r.body ?? {}), { status: r.status }));
  });
}

const Taxpayer = () => createElement('div', { 'data-testid': 'taxpayer' });
function SignedInOnly({ children }: { children: ReactNode }) {
  return useAuth().state.status === 'signedIn' ? <>{children}</> : null;
}
function Status() {
  return createElement('div', { 'data-testid': useAuth().state.status });
}
/** Renders `children` once the person is signed in, as the home screen does (the gates sit behind the session). */
function renderSignedIn(children: ReactNode) {
  return render(
    <Providers>
      <SignedInOnly>{children}</SignedInOnly>
    </Providers>,
  );
}
const renderStatus = () =>
  render(
    <Providers>
      <Status />
    </Providers>,
  );
const redirectTarget = () => dom.getByTestId('redirect').getAttribute('data-href');
const asked = (path: string) => calls.filter((c) => c === path).length;

beforeEach(() => setRemoteFlags({}));
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('entry through the bootstrap answer', () => {
  it('a taxpayer: one bootstrap call opens both gates and sets the flags, nothing else is asked', async () => {
    serve({ '/api/v1/bootstrap': { status: 200, body: taxpayer } });
    renderSignedIn(
      <FirmEntry>
        <PortalEntry>
          <Taxpayer />
        </PortalEntry>
      </FirmEntry>,
    );
    await waitFor(() => dom.getByTestId('taxpayer'));
    expect(flagValue('documents.qr_handoff')).toBe(true);
    expect(calls.filter((c) => !c.includes('jurisdictions') && !c.includes('/ui'))).toEqual([
      '/api/v1/bootstrap',
    ]);
  });

  it('a firm member is sent to the firm tabs without GET /api/firm/v1/me', async () => {
    const firm = { status: 'ok', value: firmMe() };
    serve({ '/api/v1/bootstrap': { status: 200, body: { ...taxpayer, firm } } });
    renderSignedIn(
      <FirmEntry>
        <Taxpayer />
      </FirmEntry>,
    );
    await waitFor(() => {
      expect(redirectTarget()).toBe('/firm');
    });
    expect(asked('/api/firm/v1/me')).toBe(0);
    expect(asked('/api/v1/me')).toBe(0);
  });

  it('a portal contact is sent to the portal tabs without GET /api/portal/v1/home', async () => {
    const portal = { status: 'ok', value: { contactId: PERSON } };
    serve({ '/api/v1/bootstrap': { status: 200, body: { ...taxpayer, portal } } });
    renderSignedIn(
      <FirmEntry>
        <PortalEntry>
          <Taxpayer />
        </PortalEntry>
      </FirmEntry>,
    );
    await waitFor(() => {
      expect(redirectTarget()).toBe('/portal');
    });
    expect(asked('/api/portal/v1/home')).toBe(0);
    expect(asked('/api/firm/v1/me')).toBe(0);
  });
});

describe('entry through the bootstrap answer: fallbacks', () => {
  it('a part that is unavailable falls back to its own endpoint; the others are still used', async () => {
    const body = {
      ...taxpayer,
      firm: { status: 'unavailable', code: 'upstream_timeout' },
      flags: { status: 'unavailable', code: 'upstream_error' },
    };
    serve({
      '/api/v1/bootstrap': { status: 200, body },
      '/api/firm/v1/me': { status: 200, body: firmMe() },
      '/api/v1/flags': {
        status: 200,
        body: { flags: { 'documents.qr_handoff': true }, revision: 1 },
      },
    });
    renderSignedIn(
      <FirmEntry>
        <Taxpayer />
      </FirmEntry>,
    );
    await waitFor(() => {
      expect(redirectTarget()).toBe('/firm');
    });
    expect(asked('/api/firm/v1/me')).toBe(1);
    expect(asked('/api/v1/me')).toBe(0);
    await waitFor(() => {
      expect(flagValue('documents.qr_handoff')).toBe(true);
    });
    expect(asked('/api/v1/flags')).toBe(1);
  });

  it('a BFF without the bootstrap route (404) still signs the person in through /api/v1/me', async () => {
    serve({
      '/api/v1/bootstrap': { status: 404, body: { code: 'not_found' } },
      '/api/v1/me': { status: 200, body: person },
      '/api/v1/flags': { status: 200, body: { flags: {}, revision: 1 } },
    });
    renderStatus();
    await waitFor(() => dom.getByTestId('signedIn'));
    expect(asked('/api/v1/me')).toBe(1);
  });

  it('nobody signed in (401) is signed out and reads the public flags', async () => {
    serve({ '/api/v1/flags': { status: 200, body: { flags: {}, revision: 1 } } });
    renderStatus();
    await waitFor(() => dom.getByTestId('signedOut'));
    await waitFor(() => {
      expect(asked('/api/v1/flags')).toBe(1);
    });
  });

  it('counts the requests before the home content: 2 with the bootstrap answer, 5 without it', async () => {
    const tree = (
      <FirmEntry>
        <PortalEntry>
          <Taxpayer />
        </PortalEntry>
      </FirmEntry>
    );
    const flags = { status: 200, body: { flags: {}, revision: 1 } };
    const refused = { status: 404, body: { code: 'not_found' } };
    serve({ '/api/v1/bootstrap': { status: 200, body: taxpayer } });
    renderSignedIn(tree);
    await waitFor(() => dom.getByTestId('taxpayer'));
    await waitFor(() => {
      expect(asked('/api/v1/jurisdictions')).toBe(1);
    });
    const withBootstrap = calls.length;
    cleanup();
    // the same person through the separate endpoints (what Home did before): me, flags, firm me, portal home
    serve({
      '/api/v1/bootstrap': refused,
      '/api/v1/me': { status: 200, body: person },
      '/api/v1/flags': flags,
      '/api/firm/v1/me': refused,
      '/api/portal/v1/home': refused,
    });
    renderSignedIn(tree);
    await waitFor(() => dom.getByTestId('taxpayer'));
    await waitFor(() => {
      expect(asked('/api/v1/jurisdictions')).toBe(1);
    });
    // the answers of a taxpayer's gates, without the failed bootstrap probe of this fallback
    const without = calls.filter((c) => c !== '/api/v1/bootstrap').length;
    expect(withBootstrap).toBe(2); // bootstrap + the default jurisdiction
    expect(without).toBe(5); // me, flags, jurisdictions, firm me, portal home
  });
});
